-- Solo il salvataggio mobile: gestisce record legacy vuoti e verifica il dato persistito.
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
 if p_data < oggi or p_data > oggi+7 then raise exception 'Compila da oggi ai prossimi sette giorni'; end if;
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
revoke all on function public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text) from public,anon,authenticated;
grant execute on function public.smp_mobile_presenza_salva(uuid,uuid,uuid,date,text,text) to service_role;
commit;
