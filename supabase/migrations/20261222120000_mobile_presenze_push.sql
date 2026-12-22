-- SMP Mobile: solo oggetti aggiuntivi, nessuna modifica alle schermate SMP.
begin;
create table if not exists public.tbmobile_cambi_presenza (
 id uuid primary key default gen_random_uuid(),
 studio_id uuid not null references public.tbstudio(id),
 richiedente_id uuid not null references public.tbutenti(id),
 sostituto_id uuid not null references public.tbutenti(id),
 data_richiedente date not null, data_sostituto date not null,
 stato text not null default 'aperta' check (stato in ('aperta','accettata','rifiutata','annullata')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (richiedente_id <> sostituto_id and data_richiedente <> data_sostituto)
);
create index if not exists idx_mobile_cambi_studio on public.tbmobile_cambi_presenza(studio_id,stato);
alter table public.tbmobile_cambi_presenza enable row level security;
revoke all on public.tbmobile_cambi_presenza from anon, authenticated;
grant select,insert,update,delete on public.tbmobile_cambi_presenza to service_role;
create table if not exists public.tbmobile_dispositivi (
 token text primary key, studio_id uuid not null references public.tbstudio(id),
 utente_id uuid not null references public.tbutenti(id),
 updated_at timestamptz not null default now()
);
create index if not exists idx_mobile_dispositivi_user on public.tbmobile_dispositivi(studio_id,utente_id);
alter table public.tbmobile_dispositivi enable row level security;
revoke all on public.tbmobile_dispositivi from anon,authenticated;
grant select,insert,update,delete on public.tbmobile_dispositivi to service_role;

-- Le dichiarazioni alimentano la tabella già letta dal report mattutino.
-- Il Payroll resta limitato alle anagrafiche tbdipendenti, non a tutti gli utenti.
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
 if p_data < oggi or p_data > oggi+7 then raise exception 'Compila da oggi ai prossimi sette giorni'; end if;
 if extract(isodow from p_data)>5 or exists(select 1 from public.tbfestivita where data_festivita=p_data and tipo in ('nazionale','locale','aziendale')) then raise exception 'Giorno non lavorativo'; end if;
 if p_codice not in ('Pp','Ps','N') or (p_codice='N' and t.tipo_rapporto='Dipendente') then raise exception 'Codice non consentito: per ferie e permessi usa la procedura Payroll'; end if;
 if t.tipo_rapporto='Dipendente' and not exists(select 1 from public.tbdipendenti d where d.utente_id=t.id and d.studio_id=p_studio and d.attivo=true and (d.data_assunzione is null or d.data_assunzione<=p_data) and (d.data_cessazione is null or d.data_cessazione>=p_data)) then raise exception 'Rapporto di lavoro non attivo nel giorno selezionato'; end if;
 select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=p_target and data_presenza=p_data for update;
 if coalesce(r.generata_da_richiesta_ferie_permessi,false) or r.richiesta_ferie_permessi_id is not null then raise exception 'Presenza protetta da richiesta approvata'; end if;
 if coalesce(r.codice_presenza,'')<>coalesce(p_atteso,'') then raise exception 'Presenza cambiata: aggiorna la schermata'; end if;
 if r.codice_presenza is not null and r.codice_presenza not in ('Pp','Ps','N') then raise exception 'Codice Payroll protetto: gestiscilo nel modulo personale'; end if;
 insert into public.tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza,inserito_da,updated_at)
 values(p_studio,p_target,p_data,p_codice,p_actor,now())
 on conflict(utente_id,data_presenza) do update set codice_presenza=excluded.codice_presenza,inserito_da=excluded.inserito_da,updated_at=now()
 where tbpresenze_dipendenti.studio_id=p_studio and not coalesce(tbpresenze_dipendenti.generata_da_richiesta_ferie_permessi,false)
 and tbpresenze_dipendenti.richiesta_ferie_permessi_id is null and tbpresenze_dipendenti.codice_presenza=coalesce(p_atteso,'');
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Presenza non salvata: aggiorna la schermata'; end if;
 return p_codice;
end $$;

-- Scambio di due giornate: quattro celle P/SW devono essere compatibili.
-- Il consenso è obbligatorio e l'accettazione avviene in una sola transazione.
create or replace function public.smp_mobile_cambio(
 p_studio uuid,p_actor uuid,p_azione text,p_id uuid,p_collega uuid,p_giorno date,p_altro date
) returns public.tbmobile_cambi_presenza language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; b public.tbutenti%rowtype; c public.tbmobile_cambi_presenza%rowtype;
 oggi date := (now() at time zone 'Europe/Rome')::date;
 r public.tbpresenze_dipendenti%rowtype; x record; n integer;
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
 if a.id is null or b.id is null or a.id=b.id or a.tipo_rapporto is distinct from 'Dipendente' or b.tipo_rapporto is distinct from 'Dipendente' or a.settore is null or a.settore is distinct from b.settore then raise exception 'Cambio consentito solo tra dipendenti attivi dello stesso settore'; end if;
 if c.data_richiedente is null or c.data_sostituto is null or c.data_richiedente<=oggi or c.data_sostituto<=oggi or c.data_richiedente>oggi+7 or c.data_sostituto>oggi+7 or c.data_richiedente=c.data_sostituto or date_trunc('week',c.data_richiedente::timestamp)<>date_trunc('week',c.data_sostituto::timestamp) then raise exception 'Scegli due giornate future della stessa settimana'; end if;
 if extract(isodow from c.data_richiedente)>5 or extract(isodow from c.data_sostituto)>5 or exists(select 1 from public.tbfestivita where data_festivita in(c.data_richiedente,c.data_sostituto) and tipo in ('nazionale','locale','aziendale')) then raise exception 'Non è possibile scambiare giorni non lavorativi'; end if;
 if exists(select 1 from public.tbpresenze_smart_gruppi g join public.tbpresenze_smart_gruppi_utenti m on m.gruppo_id=g.id where g.studio_id=p_studio and g.attivo=true and m.attivo=true and m.utente_id in(a.id,b.id) and not coalesce(g.scelta_libera,false) and g.giorno_fisso in(extract(isodow from c.data_richiedente),extract(isodow from c.data_sostituto))) then raise exception 'Non è possibile scambiare il giorno fisso del gruppo'; end if;
 -- È necessario che siano già dichiarati i quattro turni. Nessun dato
 -- assente o protetto viene implicitamente sostituito.
 for x in select * from (values (a.id,c.data_richiedente,'Pp','Ps'),(b.id,c.data_richiedente,'Ps','Pp'),(a.id,c.data_sostituto,'Ps','Pp'),(b.id,c.data_sostituto,'Pp','Ps')) as v(uid,day,old_code,new_code)
 loop
   if not exists(select 1 from public.tbdipendenti d where d.studio_id=p_studio and d.utente_id=x.uid and d.attivo=true and (d.data_assunzione is null or d.data_assunzione<=x.day) and (d.data_cessazione is null or d.data_cessazione>=x.day)) then raise exception 'Rapporto non attivo nel giorno scelto'; end if;
   select * into r from public.tbpresenze_dipendenti where studio_id=p_studio and utente_id=x.uid and data_presenza=x.day for update;
   if r.id is null or r.codice_presenza<>x.old_code or coalesce(r.generata_da_richiesta_ferie_permessi,false) or r.richiesta_ferie_permessi_id is not null then raise exception 'I quattro turni devono essere confermati e complementari (ufficio / smart working), senza richieste approvate'; end if;
   if p_azione='accetta' then
     update public.tbpresenze_dipendenti set codice_presenza=x.new_code,inserito_da=p_actor,updated_at=now() where id=r.id;
     -- Aggiorna anche eventuali celle esplicite del planning Smart.
     update public.tbpresenze_smart_calendario set presenza=(x.new_code='Pp'),generato_auto=false,nota='Cambio presenze SMP Mobile'
       where studio_id=p_studio and utente_id=x.uid and data=x.day and festivo=false;
   end if;
 end loop;
 if p_azione='richiedi' then
   if exists(select 1 from public.tbmobile_cambi_presenza s where s.studio_id=p_studio and s.stato='aperta' and (s.richiedente_id in(a.id,b.id) or s.sostituto_id in(a.id,b.id)) and (s.data_richiedente in(c.data_richiedente,c.data_sostituto) or s.data_sostituto in(c.data_richiedente,c.data_sostituto))) then raise exception 'È già presente una richiesta per uno dei turni'; end if;
   insert into public.tbmobile_cambi_presenza(studio_id,richiedente_id,sostituto_id,data_richiedente,data_sostituto) values(p_studio,a.id,b.id,c.data_richiedente,c.data_sostituto) returning * into c;
 else
   update public.tbmobile_cambi_presenza set stato='accettata',updated_at=now() where id=c.id returning * into c;
 end if;
 return c;
end $$;
revoke all on function public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text) from public,anon,authenticated;
grant execute on function public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text) to service_role;
revoke all on function public.smp_mobile_cambio(uuid,uuid,text,uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.smp_mobile_cambio(uuid,uuid,text,uuid,uuid,date,date) to service_role;
create table if not exists public.tbmobile_gruppi (
 studio_id uuid not null references public.tbstudio(id), scope text not null,
 conversazione_id uuid not null references public.tbconversazioni(id) on delete cascade,
 primary key(studio_id,scope)
);
alter table public.tbmobile_gruppi enable row level security;
revoke all on public.tbmobile_gruppi from anon,authenticated;
grant select,insert,update,delete on public.tbmobile_gruppi to service_role;
create or replace function public.smp_mobile_group(p_studio uuid,p_actor uuid,p_scope text,p_sector text)
returns uuid language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; k text; cid uuid;
begin
 select * into a from public.tbutenti where id=p_actor and studio_id=p_studio and attivo=true;
 if a.id is null then raise exception 'Utente non autorizzato'; end if;
 if p_scope='studio' and coalesce(a.amministratore_sistema_generale,false) then k:='Studio';
 elsif p_scope='settore' and p_sector in ('Fiscale','Lavoro','Consulenza') and (a.settore=p_sector or coalesce(a.amministratore_sistema_generale,false)) then k:=p_sector;
 else raise exception 'Gruppo non autorizzato'; end if;
 perform pg_advisory_xact_lock(hashtextextended('smpmobile:group:'||p_studio::text||':'||k,0));
 select conversazione_id into cid from public.tbmobile_gruppi where studio_id=p_studio and scope=k;
 if cid is null then
   insert into public.tbconversazioni(studio_id,tipo,titolo,creato_da) values(p_studio,'gruppo',k,p_actor) returning id into cid;
   insert into public.tbmobile_gruppi(studio_id,scope,conversazione_id) values(p_studio,k,cid);
 end if;
 insert into public.tbconversazioni_utenti(conversazione_id,utente_id)
 select cid,u.id from public.tbutenti u where u.studio_id=p_studio and u.attivo=true and (k='Studio' or u.settore=k or u.id=p_actor)
 on conflict(conversazione_id,utente_id) do nothing;
 return cid;
end $$;
revoke all on function public.smp_mobile_group(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.smp_mobile_group(uuid,uuid,text,text) to service_role;
commit;
