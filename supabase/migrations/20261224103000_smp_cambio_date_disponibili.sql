-- Elenco condiviso di date scambiabili: stessa verifica usata dal
-- salvataggio del cambio turno, senza creare o modificare una richiesta.
begin;
create or replace function public.smp_mobile_cambio_date(
  p_studio uuid,p_actor uuid,p_collega uuid
) returns table(data_richiedente date,date_reciproche date[])
language plpgsql security invoker set search_path=public as $$
declare a public.tbutenti%rowtype; b public.tbutenti%rowtype;
 oggi date := (now() at time zone 'Europe/Rome')::date;
begin
 perform pg_advisory_xact_lock(hashtextextended('smpmobile:'||p_studio::text,0));
 select * into a from public.tbutenti where id=p_actor and studio_id=p_studio and attivo=true;
 select * into b from public.tbutenti where id=p_collega and studio_id=p_studio and attivo=true;
 if a.id is null or b.id is null or a.id=b.id
    or a.tipo_rapporto is distinct from 'Dipendente' or b.tipo_rapporto is distinct from 'Dipendente'
    or nullif(btrim(a.settore),'') is null or a.settore is distinct from b.settore
 then raise exception 'Cambio consentito solo tra dipendenti attivi dello stesso settore'; end if;

 return query
 with candidati as materialized (
   select p.data_presenza as d from public.tbpresenze_dipendenti p
    where p.studio_id=p_studio and p.utente_id=a.id and p.data_presenza>oggi
   union
   select p.data as d from public.tbpresenze_smart_calendario p
    where p.studio_id=p_studio and p.utente_id=a.id and p.data>oggi and p.festivo=false
 ), turni as materialized (
   select c.d,
     public.smp_turno_scambiabile(p_studio,a.id,c.d) as turno_richiedente,
     public.smp_turno_scambiabile(p_studio,b.id,c.d) as turno_sostituto
   from candidati c
   where extract(isodow from c.d) between 1 and 5
    and not exists(
      select 1 from public.tbmobile_cambi_presenza s
      where s.studio_id=p_studio and s.stato='aperta'
       and (s.richiedente_id in(a.id,b.id) or s.sostituto_id in(a.id,b.id))
       and (s.data_richiedente=c.d or s.data_sostituto=c.d)
    )
 ), richieste as (
   select t.d from turni t where t.turno_richiedente='Pp' and t.turno_sostituto='Ps'
 ), reciproci as (
   select t.d from turni t where t.turno_richiedente='Ps' and t.turno_sostituto='Pp'
 )
 select r.d, array_agg(v.d order by v.d)
 from richieste r join reciproci v
  on date_trunc('week',r.d::timestamp)=date_trunc('week',v.d::timestamp)
 group by r.d order by r.d;
end $$;
revoke all on function public.smp_mobile_cambio_date(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.smp_mobile_cambio_date(uuid,uuid,uuid) to service_role;
commit;
