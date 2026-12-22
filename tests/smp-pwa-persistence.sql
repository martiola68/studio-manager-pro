do $$
declare s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d date:=(now() at time zone 'Europe/Rome')::date; err boolean;
begin
 while extract(isodow from d)>5 loop d:=d+1;end loop;
 insert into tbstudio values(s);
 insert into tbutenti values(a,s,true,true,'Dipendente','Fiscale'),(c,s,true,false,'Collaboratore','Fiscale');
 insert into tbdipendenti values(a,s,true,null,null);
 insert into tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza) values(s,a,d,'');
 perform smp_mobile_presenza_salva(s,a,a,d,'Pp','');
 if (select codice_presenza from tbpresenze_dipendenti where utente_id=a and data_presenza=d)<>'Pp' then raise exception 'legacy empty row not saved'; end if;
 perform smp_mobile_presenza_salva(s,a,a,d,'Ps','Pp');
 perform smp_mobile_presenza_salva(s,a,c,d,'N','');
 if (select codice_presenza from tbpresenze_dipendenti where utente_id=a and data_presenza=d)<>'Ps' then raise exception 'updated row not persisted'; end if;
 if (select codice_presenza from tbpresenze_dipendenti where utente_id=c and data_presenza=d)<>'N' then raise exception 'non employee not saved';end if;
 err:=false;begin perform smp_mobile_presenza_salva(s,a,a,d,'Pp','');exception when others then err:=true;end;if not err then raise exception 'stale write not blocked';end if;
 raise notice 'PWA persisted inserts, legacy empty, updates, collaborator and conflict verified';
end $$;
