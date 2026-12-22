import {db,mobileActor,problem,responseError,uuid,dateKey,romeToday,notifyMobile} from "@/lib/smpMobileV2";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 try{
  const {profile:p}=await mobileActor(request);
  const date=new URL(request.url).searchParams.get("date")||romeToday();
  if(!dateKey(date))throw problem("Data non valida");
  const [users,rows,smart,holiday,swaps,employees]=await Promise.all([
   db.from("tbutenti").select("id,nome,cognome,settore,tipo_rapporto").eq("studio_id",p.studio_id).eq("attivo",true).order("cognome"),
   db.from("tbpresenze_dipendenti").select("utente_id,codice_presenza,generata_da_richiesta_ferie_permessi,richiesta_ferie_permessi_id").eq("studio_id",p.studio_id).eq("data_presenza",date),
   db.from("tbpresenze_smart_calendario").select("utente_id,presenza,festivo").eq("studio_id",p.studio_id).eq("data",date),
   db.from("tbfestivita").select("descrizione").eq("data_festivita",date).in("tipo",["nazionale","locale","aziendale"]).limit(1),
   db.from("tbmobile_cambi_presenza").select("*").eq("studio_id",p.studio_id).or(`richiedente_id.eq.${p.id},sostituto_id.eq.${p.id}`).order("created_at",{ascending:false}).limit(100),
   db.from("tbdipendenti").select("utente_id,data_assunzione,data_cessazione").eq("studio_id",p.studio_id).eq("attivo",true)
  ]);
  for(const result of [users,rows,smart,holiday,swaps,employees])if(result.error)throw result.error;
  const weekday=new Date(date+"T12:00:00Z").getUTCDay();
  const nonWorking=weekday===0||weekday===6||Boolean(holiday.data?.length);
  const today=romeToday(); const end=new Date(Date.parse(today+"T12:00:00Z")+7*86400000).toISOString().slice(0,10);
  const people=(users.data||[]).map(u=>{
    const row=(rows.data||[]).find(x=>x.utente_id===u.id);
    const plan=(smart.data||[]).filter(x=>x.utente_id===u.id&&!x.festivo);
    const planned=plan.length&&plan.every(x=>x.presenza===plan[0].presenza)?(plan[0].presenza?"Pp":"Ps"):"";
    const own=u.id===p.id||p.amministratore_sistema_generale===true;
    const raw=row?.codice_presenza||"";
    const visible=(c:string)=>own||["Pp","Ps","N",""].includes(c)?c:"ASSENTE";
    const locked=Boolean(row?.generata_da_richiesta_ferie_permessi||row?.richiesta_ferie_permessi_id)||Boolean(raw&&!["Pp","Ps","N"].includes(raw));
    const employeeActive=u.tipo_rapporto!=="Dipendente"||(employees.data||[]).some(e=>e.utente_id===u.id&&(!e.data_assunzione||e.data_assunzione<=date)&&(!e.data_cessazione||e.data_cessazione>=date));
    const reason=nonWorking?"Giorno non lavorativo":locked?"Presenza gestita dal Payroll":!employeeActive?"Rapporto dipendente non attivo nel giorno selezionato":date<today||date>end?"Modificabile da oggi ai prossimi sette giorni":"";
    return {...u,code:visible(raw||(nonWorking?"N":planned)),confirmed:Boolean(raw),expected:own?raw:"",editable:own&&!reason,locked,reason:own?reason:""};
  });
  return Response.json({success:true,current:{id:p.id,settore:p.settore,tipo_rapporto:p.tipo_rapporto,admin:p.amministratore_sistema_generale===true},date,today,max_date:end,non_working:nonWorking,holiday:holiday.data?.[0]?.descrizione||null,people,swaps:swaps.data||[]},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return responseError(e)}
}
export async function POST(request:Request){
 try{
  const {profile:p}=await mobileActor(request);const b=await request.json();
  if(b.action==="declare"){
   if(!uuid(b.target)||!dateKey(b.date)||!["Pp","Ps","N"].includes(b.code)||typeof b.expected!=="string")throw problem("Dati presenza non validi");
   const {data,error}=await db.rpc("smp_mobile_presenza_salva",{p_studio:p.studio_id,p_actor:p.id,p_target:b.target,p_data:b.date,p_codice:b.code,p_atteso:b.expected});if(error)throw error;
   if(data!==b.code)throw problem("Registrazione non confermata",409);
   const {data:verified,error:readError}=await db.from("tbpresenze_dipendenti").select("codice_presenza").eq("studio_id",p.studio_id).eq("utente_id",b.target).eq("data_presenza",b.date).maybeSingle();
   if(readError)throw readError;
   if(!verified||verified.codice_presenza!==b.code)throw problem("Il dato non risulta salvato. Aggiorna e riprova.",409);
   return Response.json({success:true,code:verified.codice_presenza,verified:true});
  }
  if(!["richiedi","accetta","rifiuta","annulla"].includes(b.action))throw problem("Azione non valida");
  if(b.action==="richiedi"&&(!uuid(b.colleague)||!dateKey(b.date)||!dateKey(b.other_date)))throw problem("Dati cambio non validi");
  if(b.action!=="richiedi"&&!uuid(b.id))throw problem("Richiesta non valida");
  const {data,error}=await db.rpc("smp_mobile_cambio",{p_studio:p.studio_id,p_actor:p.id,p_azione:b.action,p_id:b.id||null,p_collega:b.colleague||null,p_giorno:b.date||null,p_altro:b.other_date||null});if(error)throw error;
  const swap=Array.isArray(data)?data[0]:data;
  if(!swap)throw problem("Cambio non confermato",409);
  const target=swap.richiedente_id===p.id?swap.sostituto_id:swap.richiedente_id;
  const push=await notifyMobile(p.studio_id,[target],"swap",swap.id);
  return Response.json({success:true,swap,push});
 }catch(e){return responseError(e)}
}
