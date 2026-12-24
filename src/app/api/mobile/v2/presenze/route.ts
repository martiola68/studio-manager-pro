import {db,mobileActor,problem,responseError,uuid,dateKey,romeToday,notifyMobile} from "@/lib/smpMobileV2";
import {resolveAutomaticMicrosoftAlertSender} from "@/services/automaticMicrosoftAlertSender";
import {sendEmailServer} from "@/services/sendEmailServer";
const esc=(x:unknown)=>String(x??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const itDate=(x:string)=>x.split("-").reverse().join("/");
async function emailSwap(studio:string, actor:{nome?:string|null;cognome?:string|null}, swap:{sostituto_id:string;data_richiedente:string;data_sostituto:string}) {
 try {
  const {data:recipient,error}=await db.from("tbutenti").select("email,nome,cognome").eq("studio_id",studio).eq("id",swap.sostituto_id).eq("attivo",true).maybeSingle();
  if(error||!recipient?.email)return false;
  const sender=await resolveAutomaticMicrosoftAlertSender(db,studio);
  const base=(process.env.NEXT_PUBLIC_APP_URL||"https://app.studiomanagerpro.it").replace(/\/$/,"");
  const name=esc([actor.nome,actor.cognome].filter(Boolean).join(" "));
  const result=await sendEmailServer({...sender,to:recipient.email,subject:"SMP – Richiesta personale di cambio turno",html:
   `<p>Gentile ${esc(recipient.nome)},</p><p><strong>${name}</strong> ti chiede di sostituirlo/a in ufficio il <strong>${itDate(swap.data_richiedente)}</strong>, in cambio del tuo turno del <strong>${itDate(swap.data_sostituto)}</strong>.</p><p>La richiesta è indirizzata esclusivamente a te. Accedi alla sezione Presenze per accettare o rifiutare. Le presenze saranno aggiornate soltanto dopo la tua accettazione.</p><p><a href="${esc(base)}/presenze/smart">Apri Studio Manager Pro</a> oppure <a href="${esc(base)}/smp-app/index.html">apri SMP Studio</a>.</p><p>Studio Manager Pro</p>`});
  return result.success;
 }catch {console.error("SMP: email cambio turno non disponibile");return false;}
}
export const dynamic="force-dynamic";
export async function GET(request:Request){
 try{
  const {profile:p}=await mobileActor(request);
  const params=new URL(request.url).searchParams;
  if(params.has("swap_colleague")){
   const colleague=params.get("swap_colleague");
   if(!uuid(colleague))throw problem("Sostituto non valido");
   const {data,error}=await db.rpc("smp_mobile_cambio_date",{p_studio:p.studio_id,p_actor:p.id,p_collega:colleague});
   if(error)throw error;
   return Response.json({success:true,options:(data||[]).map((r:{data_richiedente:string;date_reciproche:string[]})=>({date:r.data_richiedente,other_dates:r.date_reciproche}))},{headers:{"Cache-Control":"no-store"}});
  }
  const date=params.get("date")||romeToday();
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
    const planned=plan.length&&plan.every(x=>Boolean(x.presenza)===Boolean(plan[0].presenza))?(plan[0].presenza?"Pp":"Ps"):"";
    const own=u.id===p.id||p.amministratore_sistema_generale===true;
    const raw=row?.codice_presenza||"";
    const visible=(c:string)=>own||["Pp","Ps","N",""].includes(c)?c:"ASSENTE";
    const locked=Boolean(row?.generata_da_richiesta_ferie_permessi||row?.richiesta_ferie_permessi_id)||Boolean(raw&&!["Pp","Ps","N"].includes(raw));
    const employeeActive=u.tipo_rapporto!=="Dipendente"||(employees.data||[]).some(e=>e.utente_id===u.id&&(!e.data_assunzione||e.data_assunzione<=date)&&(!e.data_cessazione||e.data_cessazione>=date));
    const reason=nonWorking?"Giorno non lavorativo":locked?"Presenza gestita dal Payroll":!employeeActive?"Rapporto dipendente non attivo nel giorno selezionato":date<"2026-04-01"||date>end?"Data fuori dal periodo gestito (fino ai prossimi sette giorni)":"";
    return {...u,code:visible(raw||(nonWorking?"N":planned)),confirmed:Boolean(raw),expected:own?raw:"",editable:own&&!reason,locked,reason:own?reason:""};
  });
  return Response.json({success:true,current:{id:p.id,settore:p.settore,tipo_rapporto:p.tipo_rapporto,admin:p.amministratore_sistema_generale===true},date,today,max_date:end,non_working:nonWorking,holiday:holiday.data?.[0]?.descrizione||null,people,swaps:swaps.data||[]},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return responseError(e)}
}
export async function POST(request:Request){
 try{
  const {profile:p}=await mobileActor(request);const b=await request.json();
  if(b.action==="payroll_save"){
   if(!Array.isArray(b.changes)||b.changes.length<1||b.changes.length>1000||b.changes.some((x:any)=>!uuid(x.target)||!dateKey(x.day)||typeof x.before!=="string"||typeof x.after!=="string"||x.before.length>32||x.after.length>32))throw problem("Modifiche non valide");
   const {data,error}=await db.rpc("smp_payroll_presenze_salva",{p_studio:p.studio_id,p_actor:p.id,p_changes:b.changes});
   if(error)throw error;
   if(data!==b.changes.length)throw problem("Salvataggio non confermato",409);
   return Response.json({success:true,saved:data,verified:true});
  }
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
  if(b.action==="richiedi"&&(!uuid(b.colleague)||!dateKey(b.date)||(b.other_date&&!dateKey(b.other_date))))throw problem("Dati cambio non validi");
  if(b.action!=="richiedi"&&!uuid(b.id))throw problem("Richiesta non valida");
  const {data,error}=await db.rpc("smp_mobile_cambio",{p_studio:p.studio_id,p_actor:p.id,p_azione:b.action,p_id:b.id||null,p_collega:b.colleague||null,p_giorno:b.date||null,p_altro:b.other_date||null});if(error)throw error;
  const swap=Array.isArray(data)?data[0]:data;
  if(!swap)throw problem("Cambio non confermato",409);
  const target=swap.richiedente_id===p.id?swap.sostituto_id:swap.richiedente_id;
  const [push,email_sent]=await Promise.all([notifyMobile(p.studio_id,[target],"swap",swap.id),b.action==="richiedi"?emailSwap(p.studio_id,p,swap):Promise.resolve(null)]);
  return Response.json({success:true,swap,push,email_sent});
 }catch(e){return responseError(e)}
}
