-- Presenze retroattive e cambio turno nominativo condiviso da SMP e SMP Studio.
begin;
create or replace function public.smp_mobile_presenza_salva(
 p_studio uuid,p_actor uuid,p_target uuid,p_data date,p_codice text,p_atteso text
) returns text language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; t public.tbutenti%rowtype;
 r public.tbpresenze_dipendenti%rowtype; n integer;
 oggi date := (now() at time zone 'Europe/Rome')::date;
begin
 perform pg_advisory_xact_lock(hashtextextended('smpmobile:'||p_studio::text,0));
 select * into a from public.tbutenti where id=p_actor and studio_id=p_studio and attivo=true;
 select * into t from public.tbutenti where id=p_target and studio_id=p_studio and attivo=true;
 if a.id is null or t.id is null or (p_actor<>p_target and coalesce(a.amministratore_sistema_generale,false)=false) then raise exception 'Modifica non autorizzata'; end if;
 if p_data is null or p_data < date '2026-04-01' or p_data > oggi+7 then raise exception 'Data fuori dal periodo gestito (fino ai prossimi sette giorni)'; end if;
 if extract(isodow from p_data)>5 or exists(select 1 from public.tbfestivita where data_festivita=p_data and tipo in ('nazionale','locale','aziendale')) then raise exception 'Giorno non lavorativo'; end if;
 if p_codice not in ('Pp','Ps','N') or (p_codice='N' and t.tipo_rapporto='Dipendente') then raise exception 'Codice non consentito: per ferie e permessi usa la procedura Payroll'; end if;
 if t.tipo_rapporto='Dipendente' and not exists(select 1 from public.tbdipendenti d where d.utente_id=t.id and d.studio_id=p_studio and d.attivo=true and (d.data_assunzione is null or d.data_assunzione<=p_data) and (d.data_cessazione is null or d.data_cessazione>=p_data)) then raise exception 'Rapporto di lavoro non attivo nel giorno selezionato'; end if;
 select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=p_target and data_presenza=p_data for update;
 if coalesce(r.generata_da_richiesta_ferie_permessi,false) or r.richiesta_ferie_permessi_id is not null then raise exception 'Presenza protetta da richiesta approvata'; end if;
 if coalesce(r.codice_presenza,'')<>coalesce(p_atteso,'') then raise exception 'Presenza cambiata: aggiorna la schermata'; end if;
 if coalesce(r.codice_presenza,'') not in ('','Pp','Ps','N') then raise exception 'Codice Payroll protetto: gestiscilo nel modulo personale'; end if;
 insert into public.tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza,inserito_da,updated_at)
 values(p_studio,p_target,p_data,p_codice,p_actor,now())
 on conflict(utente_id,data_presenza) do update set codice_presenza=excluded.codice_presenza,inserito_da=excluded.inserito_da,updated_at=now()
 where tbpresenze_dipendenti.studio_id=p_studio and not coalesce(tbpresenze_dipendenti.generata_da_richiesta_ferie_permessi,false)
 and tbpresenze_dipendenti.richiesta_ferie_permessi_id is null and coalesce(tbpresenze_dipendenti.codice_presenza,'')=coalesce(p_atteso,'');
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Presenza non salvata: aggiorna la schermata'; end if;
 select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=p_target and data_presenza=p_data;
 if r.codice_presenza is distinct from p_codice then raise exception 'Il valore non risulta registrato'; end if;
 return r.codice_presenza;
end $$;

-- Un turno può provenire da una dichiarazione o da un planning non ancora confermato.
-- Le assenze protette, le date fuori rapporto e i planning ambigui non sono scambiabili.
create or replace function public.smp_turno_scambiabile(p_studio uuid,p_uid uuid,p_day date)
returns text language plpgsql security invoker set search_path=public as $$
declare r public.tbpresenze_dipendenti%rowtype; code text; plans int; office int;
begin
 if not exists(select 1 from public.tbdipendenti d where d.studio_id=p_studio and d.utente_id=p_uid and d.attivo=true and (d.data_assunzione is null or d.data_assunzione<=p_day) and (d.data_cessazione is null or d.data_cessazione>=p_day)) then return null; end if;
 if extract(isodow from p_day)>5 or exists(select 1 from public.tbfestivita where data_festivita=p_day and tipo in ('nazionale','locale','aziendale')) then return null; end if;
 if exists(select 1 from public.tbpresenze_smart_gruppi g join public.tbpresenze_smart_gruppi_utenti m on m.gruppo_id=g.id where g.studio_id=p_studio and g.attivo=true and m.attivo=true and m.utente_id=p_uid and not coalesce(g.scelta_libera,false) and g.giorno_fisso=extract(isodow from p_day)) then return null; end if;
 select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=p_uid and data_presenza=p_day for update;
 if coalesce(r.generata_da_richiesta_ferie_permessi,false) or r.richiesta_ferie_permessi_id is not null then return null; end if;
 if nullif(r.codice_presenza,'') is not null then
   if r.codice_presenza in ('Pp','Ps') then return r.codice_presenza; end if;
   return null;
 end if;
 -- Lock the underlying plan before computing its status.
 perform 1 from public.tbpresenze_smart_calendario where studio_id=p_studio and utente_id=p_uid and data=p_day and festivo=false for update;
 select count(*),count(*) filter(where presenza=true) into plans,office from public.tbpresenze_smart_calendario where studio_id=p_studio and utente_id=p_uid and data=p_day and festivo=false;
 if plans>0 and office=plans then return 'Pp'; end if;
 if plans>0 and office=0 then return 'Ps'; end if;
 return null;
end $$;

create or replace function public.smp_mobile_cambio(
 p_studio uuid,p_actor uuid,p_azione text,p_id uuid,p_collega uuid,p_giorno date,p_altro date
) returns public.tbmobile_cambi_presenza language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; b public.tbutenti%rowtype; c public.tbmobile_cambi_presenza%rowtype;
 oggi date := (now() at time zone 'Europe/Rome')::date;
 x record; candidate date; row_code text; n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('smpmobile:'||p_studio::text,0));
 select * into a from public.tbutenti where id=p_actor and studio_id=p_studio and attivo=true;
 if a.id is null then raise exception 'Utente non autorizzato'; end if;
 if p_azione='richiedi' then
   c.studio_id:=p_studio;c.richiedente_id:=p_actor;c.sostituto_id:=p_collega;c.data_richiedente:=p_giorno;c.data_sostituto:=p_altro;
 elsif p_azione in ('accetta','rifiuta','annulla') then
   select * into c from public.tbmobile_cambi_presenza where id=p_id and studio_id=p_studio and stato='aperta' for update;
   if c.id is null then raise exception 'Richiesta già gestita o non disponibile'; end if;
   if (p_azione='annulla' and c.richiedente_id<>p_actor) or (p_azione<>'annulla' and c.sostituto_id<>p_actor) then raise exception 'Azione non autorizzata'; end if;
   if p_azione<>'accetta' then
     update public.tbmobile_cambi_presenza set stato=case when p_azione='rifiuta' then 'rifiutata' else 'annullata' end,updated_at=now() where id=c.id returning * into c;
     return c;
   end if;
 else raise exception 'Azione non valida'; end if;
 select * into a from public.tbutenti where id=c.richiedente_id and studio_id=p_studio and attivo=true;
 select * into b from public.tbutenti where id=c.sostituto_id and studio_id=p_studio and attivo=true;
 if a.id is null or b.id is null or a.id=b.id or a.tipo_rapporto is distinct from 'Dipendente' or b.tipo_rapporto is distinct from 'Dipendente' or nullif(btrim(a.settore),'') is null or a.settore is distinct from b.settore then raise exception 'Cambio consentito solo tra dipendenti attivi dello stesso settore'; end if;
 if c.data_richiedente is null or c.data_richiedente<=oggi then raise exception 'Scegli una giornata lavorativa futura'; end if;
 if public.smp_turno_scambiabile(p_studio,a.id,c.data_richiedente) is distinct from 'Pp' or public.smp_turno_scambiabile(p_studio,b.id,c.data_richiedente) is distinct from 'Ps' then raise exception 'Il richiedente deve essere in ufficio e il sostituto in smart working nel giorno scelto (esclusi festivi, giorni fissi e assenze)'; end if;
 -- A richiesta di un solo giorno, proponi il primo turno reciproco disponibile
 -- nella medesima settimana, senza obbligare a conoscere in anticipo il planning.
 if p_azione='richiedi' and c.data_sostituto is null then
   for candidate in select (date_trunc('week',c.data_richiedente::timestamp)::date+i) from generate_series(0,4) as g(i) loop
     if candidate>oggi and candidate<>c.data_richiedente
       and public.smp_turno_scambiabile(p_studio,a.id,candidate)='Ps'
       and public.smp_turno_scambiabile(p_studio,b.id,candidate)='Pp'
       and not exists(select 1 from public.tbmobile_cambi_presenza s where s.studio_id=p_studio and s.stato='aperta' and (s.richiedente_id in(a.id,b.id) or s.sostituto_id in(a.id,b.id)) and (s.data_richiedente=candidate or s.data_sostituto=candidate))
     then c.data_sostituto:=candidate; exit; end if;
   end loop;
   if c.data_sostituto is null then raise exception 'Nessun turno reciproco disponibile con questo collega nella stessa settimana'; end if;
 end if;
 if c.data_sostituto is null or c.data_sostituto<=oggi or c.data_richiedente=c.data_sostituto or date_trunc('week',c.data_richiedente::timestamp)<>date_trunc('week',c.data_sostituto::timestamp) then raise exception 'Scegli due giornate future della stessa settimana'; end if;
 if exists(select 1 from public.tbmobile_cambi_presenza s where s.studio_id=p_studio and s.stato='aperta' and s.id is distinct from c.id and (s.richiedente_id in(a.id,b.id) or s.sostituto_id in(a.id,b.id)) and (s.data_richiedente in(c.data_richiedente,c.data_sostituto) or s.data_sostituto in(c.data_richiedente,c.data_sostituto))) then raise exception 'È già presente una richiesta per uno dei turni'; end if;
 for x in select * from (values (a.id,c.data_richiedente,'Pp','Ps'),(b.id,c.data_richiedente,'Ps','Pp'),(a.id,c.data_sostituto,'Ps','Pp'),(b.id,c.data_sostituto,'Pp','Ps')) as v(uid,day,old_code,new_code)
 loop
   if public.smp_turno_scambiabile(p_studio,x.uid,x.day) is distinct from x.old_code then raise exception 'I turni non sono più complementari o sono protetti'; end if;
   if p_azione='accetta' then
     -- Il planning futuro resta planning: non dichiariamo una presenza al posto del dipendente.
     update public.tbpresenze_dipendenti set codice_presenza=x.new_code,inserito_da=p_actor,updated_at=now() where studio_id=p_studio and utente_id=x.uid and data_presenza=x.day and codice_presenza=x.old_code and not coalesce(generata_da_richiesta_ferie_permessi,false) and richiesta_ferie_permessi_id is null;
     update public.tbpresenze_smart_calendario set presenza=(x.new_code='Pp'),generato_auto=false,nota='Cambio presenze nominativo SMP' where studio_id=p_studio and utente_id=x.uid and data=x.day and festivo=false;
     if public.smp_turno_scambiabile(p_studio,x.uid,x.day) is distinct from x.new_code then raise exception 'Turno non registrato: cambio annullato'; end if;
   end if;
 end loop;
 if p_azione='richiedi' then
   insert into public.tbmobile_cambi_presenza(studio_id,richiedente_id,sostituto_id,data_richiedente,data_sostituto) values(p_studio,a.id,b.id,c.data_richiedente,c.data_sostituto) returning * into c;
 else
   update public.tbmobile_cambi_presenza set stato='accettata',updated_at=now() where id=c.id returning * into c;
 end if;
 return c;
end $$;

-- Salvataggio atomico Payroll con verifica effettiva, inclusi record legacy vuoti.
create or replace function public.smp_payroll_presenze_salva(p_studio uuid,p_actor uuid,p_changes jsonb)
returns integer language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; t public.tbutenti%rowtype; r public.tbpresenze_dipendenti%rowtype;
 x record; n int; count_saved int:=0; oggi date:=(now() at time zone 'Europe/Rome')::date;
begin
 perform pg_advisory_xact_lock(hashtextextended('smpmobile:'||p_studio::text,0));
 select * into a from public.tbutenti where id=p_actor and studio_id=p_studio and attivo=true;
 if a.id is null then raise exception 'Utente non autorizzato'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)>1000 then raise exception 'Modifiche non valide'; end if;
 for x in select * from jsonb_to_recordset(p_changes) as v(target uuid,day date,before text,after text) loop
   select * into t from public.tbutenti where id=x.target and studio_id=p_studio and attivo=true;
   if t.id is null or (a.id<>t.id and not coalesce(a.amministratore_sistema_generale,false)) or t.tipo_rapporto is distinct from 'Dipendente' then raise exception 'Modifica non autorizzata'; end if;
   if x.day is null or x.day<date '2026-04-01' or x.day>oggi+7 or x.before is null or x.after is null then raise exception 'Data o codice non valido'; end if;
   if not exists(select 1 from public.tbdipendenti d where d.studio_id=p_studio and d.utente_id=t.id and d.attivo=true and (d.data_assunzione is null or d.data_assunzione<=x.day) and (d.data_cessazione is null or d.data_cessazione>=x.day)) then raise exception 'Rapporto non attivo nel giorno selezionato'; end if;
   if (extract(isodow from x.day)>5 or exists(select 1 from public.tbfestivita where data_festivita=x.day and tipo in ('nazionale','locale','aziendale'))) and x.after<>'N' then raise exception 'Giorno non lavorativo'; end if;
   if x.after not in ('','Pp','Ps','F','M','N','AL1','AL2') and not (x.after ~ '^P(F)?([1-7]([.,](25|5|50|75))?|0[.,](25|5|50|75)|8)([.]104)?$') and not exists(select 1 from public.tbpresenze_codici where codice=x.after and attivo=true and tipo is distinct from 'extra' and codice<>'P') then raise exception 'Codice presenza non valido'; end if;
   select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=x.target and data_presenza=x.day for update;
   if coalesce(r.generata_da_richiesta_ferie_permessi,false) or r.richiesta_ferie_permessi_id is not null then raise exception 'Presenza protetta da richiesta approvata'; end if;
   if coalesce(r.codice_presenza,'')<>x.before then raise exception 'Presenza cambiata: aggiorna la schermata (%)',x.day; end if;
   if x.after='' then
     delete from public.tbpresenze_dipendenti where id=r.id;
   else
     insert into public.tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza,inserito_da,updated_at) values(p_studio,x.target,x.day,x.after,p_actor,now())
     on conflict(utente_id,data_presenza) do update set codice_presenza=excluded.codice_presenza,inserito_da=excluded.inserito_da,updated_at=now() where tbpresenze_dipendenti.studio_id=p_studio and not coalesce(tbpresenze_dipendenti.generata_da_richiesta_ferie_permessi,false) and tbpresenze_dipendenti.richiesta_ferie_permessi_id is null and coalesce(tbpresenze_dipendenti.codice_presenza,'')=x.before;
     get diagnostics n=row_count;
     if n<>1 then raise exception 'Presenza non salvata (%)',x.day; end if;
   end if;
   select coalesce(codice_presenza,'') into r.codice_presenza from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=x.target and data_presenza=x.day;
   if coalesce(r.codice_presenza,'')<>x.after then raise exception 'Presenza non verificata (%)',x.day; end if;
   count_saved:=count_saved+1;
 end loop;
 return count_saved;
end $$;
revoke all on function public.smp_turno_scambiabile(uuid,uuid,date), public.smp_payroll_presenze_salva(uuid,uuid,jsonb), public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text), public.smp_mobile_cambio(uuid,uuid,text,uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.smp_turno_scambiabile(uuid,uuid,date), public.smp_payroll_presenze_salva(uuid,uuid,jsonb), public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text), public.smp_mobile_cambio(uuid,uuid,text,uuid,uuid,date,date) to service_role;
commit;
