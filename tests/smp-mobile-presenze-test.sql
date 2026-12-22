do $$
declare s uuid:=gen_random_uuid(); s2 uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); n uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
 oggi date:=(now() at time zone 'Europe/Rome')::date; d date:=oggi+1; e date; swap tbmobile_cambi_presenza; before_count int; failure bool;
begin
 while extract(isodow from d)>4 loop d:=d+1;end loop;
 e:=d+1;
 insert into tbstudio values(s),(s2);
 insert into tbutenti values(a,s,true,false,'Dipendente','Fiscale'),(b,s,true,false,'Dipendente','Fiscale'),(c,s,true,false,'Dipendente','Lavoro'),(n,s,true,false,'Collaboratore','Fiscale'),(x,s2,true,false,'Dipendente','Fiscale');
 insert into tbdipendenti values(a,s,true,null,null),(b,s,true,null,null),(c,s,true,null,null),(x,s2,true,null,null);
 -- Declaration authenticates tenant and owner; collaborator participates without employee row.
 perform smp_mobile_presenza_salva(s,a,a,d,'Pp','');
 perform smp_mobile_presenza_salva(s,a,a,e,'Ps','');
 perform smp_mobile_presenza_salva(s,b,b,d,'Ps','');
 perform smp_mobile_presenza_salva(s,b,b,e,'Pp','');
 perform smp_mobile_presenza_salva(s,n,n,d,'Pp','');
 failure:=false;begin perform smp_mobile_presenza_salva(s,a,b,d,'Pp','Ps');exception when others then failure:=true;end;if not failure then raise exception 'non-admin modified colleague';end if;
 failure:=false;begin perform smp_mobile_presenza_salva(s,a,x,d,'Pp','');exception when others then failure:=true;end;if not failure then raise exception 'cross-tenant modification';end if;
 failure:=false;begin perform smp_mobile_cambio(s,a,'richiedi',null,c,d,e);exception when others then failure:=true;end;if not failure then raise exception 'cross-sector swap';end if;
 select * into swap from smp_mobile_cambio(s,a,'richiedi',null,b,d,e);
 if swap.stato<>'aperta' then raise exception 'swap not open';end if;
 failure:=false;begin perform smp_mobile_cambio(s,a,'accetta',swap.id,null,null,null);exception when others then failure:=true;end;if not failure then raise exception 'self acceptance';end if;
 update tbpresenze_dipendenti set generata_da_richiesta_ferie_permessi=true where utente_id=b and data_presenza=e;
 failure:=false;begin perform smp_mobile_cambio(s,b,'accetta',swap.id,null,null,null);exception when others then failure:=true;end;if not failure then raise exception 'protected row modified';end if;
 if (select codice_presenza from tbpresenze_dipendenti where utente_id=a and data_presenza=d)<>'Pp' then raise exception 'partial swap';end if;
 update tbpresenze_dipendenti set generata_da_richiesta_ferie_permessi=false where utente_id=b and data_presenza=e;
 select * into swap from smp_mobile_cambio(s,b,'accetta',swap.id,null,null,null);
 if swap.stato<>'accettata' then raise exception 'swap not accepted';end if;
 if (select count(*) from tbpresenze_dipendenti where (utente_id=a and data_presenza=e and codice_presenza='Pp') or (utente_id=b and data_presenza=d and codice_presenza='Pp') or (utente_id=b and data_presenza=e and codice_presenza='Ps') or (utente_id=a and data_presenza=d and codice_presenza='Ps'))<>4 then raise exception 'swap incomplete';end if;
 raise notice 'All SMP Mobile presence tests passed';
end $$;

-- CI: database effimero, nessuna presenza reale.
