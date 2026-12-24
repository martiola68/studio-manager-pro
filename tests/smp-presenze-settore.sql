-- Isolated regression tests: past changes, different groups, exact recipient,
-- refusal with no schedule change, automatic reciprocal date and future planning.
do $$
declare s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); q date := current_date-14; d date:=current_date+14; e date; swap tbmobile_cambi_presenza; rejected boolean; saved int;
begin
 while extract(isodow from q)>5 loop q:=q-1; end loop;
 while extract(isodow from d)<>1 loop d:=d+1;end loop; e:=d+1;
 insert into tbstudio values(s);
 insert into tbutenti values(a,s,true,false,'Dipendente','Fiscale'),(b,s,true,false,'Dipendente','Fiscale'),(c,s,true,false,'Dipendente','Lavoro'),(ad,s,true,true,'Dipendente','Fiscale');
 insert into tbdipendenti values(a,s,true,null,null),(b,s,true,null,null),(c,s,true,null,null),(ad,s,true,null,null);
 -- A previous working date must persist through PWA and Payroll, including legacy empty values.
 if q>=date '2026-04-01' then
   insert into tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza) values(s,a,q,'');
   perform smp_mobile_presenza_salva(s,a,a,q,'Pp','');
   saved:=smp_payroll_presenze_salva(s,a,jsonb_build_array(jsonb_build_object('target',a,'day',q,'before','Pp','after','Ps')));
   if saved<>1 or (select codice_presenza from tbpresenze_dipendenti where studio_id=s and utente_id=a and data_presenza=q) is distinct from 'Ps' then raise exception 'Past Payroll update failed';end if;
   rejected:=false;begin perform smp_payroll_presenze_salva(s,b,jsonb_build_array(jsonb_build_object('target',a,'day',q,'before','Ps','after','Pp')));exception when others then rejected:=true;end;if not rejected then raise exception 'Unauthorized historical correction';end if;
   perform smp_payroll_presenze_salva(s,ad,jsonb_build_array(jsonb_build_object('target',a,'day',q,'before','Ps','after','Pp')));
   update tbpresenze_dipendenti set generata_da_richiesta_ferie_permessi=true where utente_id=a and data_presenza=q;
   rejected:=false;begin perform smp_payroll_presenze_salva(s,ad,jsonb_build_array(jsonb_build_object('target',a,'day',q,'before','Pp','after','Ps')));exception when others then rejected:=true;end;if not rejected then raise exception 'Protected past correction';end if;
 end if;
 insert into tbpresenze_smart_gruppi values(g1,s,true,true,2),(g2,s,true,true,2);
 insert into tbpresenze_smart_gruppi_utenti values(g1,a,true),(g2,b,true);
 insert into tbpresenze_smart_calendario values(s,a,d,false,true,true,null),(s,b,d,false,false,true,null),(s,a,e,false,false,true,null),(s,b,e,false,true,true,null);
 rejected:=false;begin perform smp_mobile_cambio(s,a,'richiedi',null,c,d,null);exception when others then rejected:=true;end;if not rejected then raise exception 'Cross-sector request accepted';end if;
 select * into swap from smp_mobile_cambio(s,a,'richiedi',null,b,d,null);
 if swap.data_sostituto<>e or swap.sostituto_id<>b or swap.stato<>'aperta' then raise exception 'Direct request or automatic counterpart incorrect';end if;
 rejected:=false;begin perform smp_mobile_cambio(s,c,'accetta',swap.id,null,null,null);exception when others then rejected:=true;end;if not rejected then raise exception 'Third party accepted';end if;
 select * into swap from smp_mobile_cambio(s,b,'rifiuta',swap.id,null,null,null);
 if swap.stato<>'rifiutata' or (select presenza from tbpresenze_smart_calendario where utente_id=a and data=d) is distinct from true then raise exception 'Refusal changed plan';end if;
 select * into swap from smp_mobile_cambio(s,a,'richiedi',null,b,d,null);
 select * into swap from smp_mobile_cambio(s,b,'accetta',swap.id,null,null,null);
 if swap.stato<>'accettata' then raise exception 'Acceptance failed';end if;
 if (select count(*) from tbpresenze_smart_calendario where studio_id=s and ((utente_id=a and data=d and presenza=false) or (utente_id=b and data=d and presenza=true) or (utente_id=a and data=e and presenza=true) or (utente_id=b and data=e and presenza=false)))<>4 then raise exception 'Planning swap incomplete';end if;
 if exists(select 1 from tbpresenze_dipendenti where studio_id=s and data_presenza in(d,e)) then raise exception 'Future plan incorrectly declared as attendance';end if;
 raise notice 'Retroactive saves, permissions, sector direct recipient, refusal and planned exchange verified';
end $$;
