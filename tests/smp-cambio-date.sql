-- Isolated matching-date filter regression.
do $$
declare s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d date:=current_date+21; e date; f date; g date; h date; rejected boolean; found_dates date[]; found_options date[]; swap tbmobile_cambi_presenza;
begin
 while extract(isodow from d)<>1 loop d:=d+1;end loop;
 e:=d+1; f:=d+2; g:=d+3; h:=d+4;
 insert into tbstudio values(s);
 insert into tbutenti values(a,s,true,false,'Dipendente','Fiscale'),(b,s,true,false,'Dipendente','Fiscale'),(c,s,true,false,'Dipendente','Lavoro');
 insert into tbdipendenti values(a,s,true,null,null),(b,s,true,null,null),(c,s,true,null,null);
 -- Monday is the requested date; Tuesday and Wednesday are reciprocal options.
 -- Thursday is not complementary. Friday has complementary planning but is protected.
 insert into tbpresenze_smart_calendario values
 (s,a,d,false,true,true,null),(s,b,d,false,false,true,null),
 (s,a,e,false,false,true,null),(s,b,e,false,true,true,null),
 (s,a,f,false,false,true,null),(s,b,f,false,true,true,null),
 (s,a,g,false,true,true,null),(s,b,g,false,true,true,null),
 (s,a,h,false,true,true,null),(s,b,h,false,false,true,null),
 (s,a,d+5,false,true,true,null),(s,b,d+5,false,false,true,null),
 (s,a,d+7,false,true,true,null),(s,b,d+7,false,false,true,null);
 insert into tbpresenze_dipendenti(studio_id,utente_id,data_presenza,codice_presenza,generata_da_richiesta_ferie_permessi) values(s,b,h,'F',true);
 select array_agg(x.data_richiedente order by x.data_richiedente) into found_dates from smp_mobile_cambio_date(s,a,b) x;
 if found_dates is distinct from array[d] then raise exception 'Incorrect matching dates: %',found_dates;end if;
 select x.date_reciproche into found_options from smp_mobile_cambio_date(s,a,b) x;
 if found_options is distinct from array[e,f] then raise exception 'Incorrect reciprocal dates: %',found_options;end if;
 rejected:=false;begin perform smp_mobile_cambio_date(s,a,c);exception when others then rejected:=true;end;if not rejected then raise exception 'Cross-sector availability exposed';end if;
 -- Holiday and fixed presence exclude otherwise matching slots.
 insert into tbfestivita values(f,'nazionale');
 select x.date_reciproche into found_options from smp_mobile_cambio_date(s,a,b) x;
 if found_options is distinct from array[e] then raise exception 'Holiday included: %',found_options;end if;
 -- Pending request hides both days, and refusal releases them.
 select * into swap from smp_mobile_cambio(s,a,'richiedi',null,b,d,e);
 if exists(select 1 from smp_mobile_cambio_date(s,a,b)) then raise exception 'Pending request included';end if;
 perform smp_mobile_cambio(s,b,'rifiuta',swap.id,null,null,null);
 select x.date_reciproche into found_options from smp_mobile_cambio_date(s,a,b) x;
 if found_options is distinct from array[e] then raise exception 'Refused request not released';end if;
 raise notice 'Date filter: complementary, same week, protected, weekend, holiday, pending requests and sector verified';
end $$;
