import { mobileSupabaseAdmin as db } from "@/lib/mobileApiAuth";
import { createSign } from "node:crypto";

export { db };
export const problem = (message: string, status = 400) => Object.assign(new Error(message), { status });
export const uuid = (x: unknown) => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export const dateKey = (x: unknown) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x+"T12:00:00Z")) && new Date(x+"T12:00:00Z").toISOString().slice(0,10) === x;
export function romeToday() {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  return ["year","month","day"].map(t=>parts.find(p=>p.type===t)?.value).join("-");
}
const profileFields="id,studio_id,nome,cognome,email,attivo,settore,tipo_rapporto,amministratore_sistema_generale,responsabile_paghe";
export async function mobileActor(request: Request) {
  const bearer=request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!bearer) throw problem("Sessione mancante",401);
  const {data:{user},error}=await db.auth.getUser(bearer);
  if(error||!user)throw problem("Sessione scaduta",401);
  const linked=await db.from("tbutenti").select(profileFields).eq("user_id",user.id).eq("attivo",true).maybeSingle();
  if(linked.error)throw linked.error;
  let profile=linked.data;
  if(!profile&&user.email&&user.email_confirmed_at){
    const legacy=await db.from("tbutenti").select(profileFields).eq("email",user.email).is("user_id",null).eq("attivo",true).maybeSingle();
    if(legacy.error)throw legacy.error;profile=legacy.data;
  }
  if(!profile?.studio_id)throw problem("Profilo SMP non trovato",403);
  return {profile,accessToken:bearer};
}
export function responseError(e: unknown) {
  // Gli errori interni del service role non devono essere esposti al client.
  const x=e as { status?:number;message?:string;code?:string };
  const exposed=x.status || (x.code==="P0001"?409:500);
  if(exposed===500)console.error("SMP Mobile:",x.code||"internal");
  return Response.json({success:false,error:exposed===500?"Operazione non disponibile. Riprova.":x.message||"Operazione non riuscita"},{status:exposed});
}
let cachedToken:{token:string;until:number;project:string}|undefined;
async function firebaseToken(){
  if(!process.env.SMP_FIREBASE_SERVICE_ACCOUNT_JSON)return null;
  if(cachedToken&&cachedToken.until>Date.now())return cachedToken;
  const cfg=JSON.parse(process.env.SMP_FIREBASE_SERVICE_ACCOUNT_JSON);
  const now=Math.floor(Date.now()/1000);
  const b64=(o:object)=>Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned=b64({alg:"RS256",typ:"JWT"})+"."+b64({iss:cfg.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600});
  const signature=createSign("RSA-SHA256").update(unsigned).sign(cfg.private_key).toString("base64url");
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+signature}),signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error("Firebase authentication failed");
  const j=await r.json();cachedToken={token:j.access_token,until:Date.now()+Math.max(0,Number(j.expires_in)-120)*1000,project:cfg.project_id};return cachedToken;
}
export async function notifyMobile(studio:string,ids:string[],kind:string,entity:string){
  try{
    const auth=await firebaseToken();if(!auth||!ids.length)return false;
    const {data:active,error:activeError}=await db.from("tbutenti").select("id").eq("studio_id",studio).eq("attivo",true).in("id",ids);
    if(activeError)throw activeError;
    const recipients=(active||[]).map(u=>u.id);
    if(!recipients.length)return true;
    const {data:devices,error}=await db.from("tbmobile_dispositivi").select("token,utente_id").eq("studio_id",studio).in("utente_id",recipients);
    if(error)throw error;
    // Notifica generica senza nome, testo del messaggio o dati di presenza.
    const results=await Promise.allSettled((devices||[]).map(async d=>{
      const r=await fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(auth.project)+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},body:JSON.stringify({message:{token:d.token,data:{kind,entity,user_id:d.utente_id},android:{priority:"high"}}}),signal:AbortSignal.timeout(6000)});
      if(!r.ok){const j=await r.json().catch(()=>({}));if(j.error?.details?.some((v:{errorCode?:string})=>v.errorCode==="UNREGISTERED"))await db.from("tbmobile_dispositivi").delete().eq("token",d.token).eq("utente_id",d.utente_id);throw Error("FCM send failed");}
    }));
    return results.every(r=>r.status==="fulfilled");
  }catch{console.error("SMP Mobile: invio push non disponibile");return false;}
}
