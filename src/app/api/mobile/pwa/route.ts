import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { mobileActor, db, problem, responseError, uuid, dateKey, romeToday } from '@/lib/smpMobileV2';
import * as presence from '../v2/presenze/route';
import * as chat from '../v2/messaggi/route';
export const dynamic='force-dynamic';
const BASE='/api/mobile/pwa';
const ACCESS='smp_pwa_access', REFRESH='smp_pwa_refresh';
const security={httpOnly:true,secure:true,sameSite:'strict' as const,path:BASE};
function client(){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{autoRefreshToken:false,persistSession:false}})}
function cookie(r:Request,key:string){return (r.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1)||''}
function reply(body:object,status=200){return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})}
function clear(r:NextResponse){for(const key of [ACCESS,REFRESH])r.cookies.set(key,'',{...security,maxAge:0});return r}
function session(r:NextResponse,s:{access_token:string;refresh_token:string;expires_in:number}){r.cookies.set(ACCESS,s.access_token,{...security,maxAge:Math.max(1,s.expires_in)});r.cookies.set(REFRESH,s.refresh_token,{...security,maxAge:60*60*24*30});return r}
function asRequest(r:Request,token:string,body?:unknown){return new Request(r.url,{method:r.method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(r.method==='POST'?{body:JSON.stringify(body||{})}:{})})}
function profile(p:any){return {id:p.id,nome:p.nome,cognome:p.cognome,settore:p.settore,tipo_rapporto:p.tipo_rapporto,admin:p.amministratore_sistema_generale===true}}
function checkOrigin(r:Request){const origin=r.headers.get('origin');const fetchSite=r.headers.get('sec-fetch-site');if(origin!==new URL(r.url).origin||fetchSite==='cross-site')throw problem('Richiesta non autorizzata',403);if(!(r.headers.get('content-type')||'').includes('application/json'))throw problem('Formato non valido',415)}
function clean(body:any){return body&&typeof body==='object'&&!Array.isArray(body)?body:{}}
const selectFields='id,cod_cliente,ragione_sociale,cognome,nome,tipo_cliente,partita_iva,codice_fiscale,indirizzo,cap,citta,provincia,email,telefono,pec,attivo,settore_fiscale,settore_lavoro,settore_consulenza';
async function extraGet(r:Request,p:any,section:string){
 const q=new URL(r.url).searchParams; const studio=p.studio_id;
 if(section==='session')return reply({success:true,profile:profile(p)});
 if(section==='rubrica'){
  const {data,error}=await db.from('tbcontatti').select('id,nome,cognome,email,pec,cell,tel').eq('studio_id',studio).order('cognome').limit(1000);if(error)throw error;return reply({success:true,data});
 }
 if(section==='clienti'){
  const id=q.get('id');let query=db.from('tbclienti').select(selectFields).eq('studio_id',studio).eq('cliente',true);if(id){if(!uuid(id))throw problem('Cliente non valido');query=query.eq('id',id)}
  const {data,error}=await query.order('ragione_sociale').limit(1000);if(error)throw error;return reply({success:true,data});
 }
 if(section==='agenda'){
  const from=q.get('from')||romeToday();const to=q.get('to')||from;if(!dateKey(from)||!dateKey(to)||from>to)throw problem('Periodo non valido');
  const {data,error}=await db.from('tbagenda').select('id,titolo,descrizione,data_inizio,data_fine,ora_inizio,ora_fine,luogo,sala,in_sede,utente_id,riunione_teams,link_teams,evento_generico,partecipanti').eq('studio_id',studio).gte('data_fine',from+'T00:00:00+01:00').lte('data_inizio',to+'T23:59:59+01:00').order('data_inizio').limit(500);
  if(error)throw error;return reply({success:true,data});
 }
 if(section==='promemoria'){
  const [a,b]=await Promise.all([db.from('tbpromemoria').select('id,titolo,descrizione,data_inserimento,data_scadenza,priorita,working_progress,operatore_id,destinatario_id,settore').eq('studio_id',studio).or(`operatore_id.eq.${p.id},destinatario_id.eq.${p.id}`).order('data_scadenza').limit(500),db.from('tbutenti').select('id,nome,cognome,settore').eq('studio_id',studio).eq('attivo',true).order('cognome')]);if(a.error)throw a.error;if(b.error)throw b.error;return reply({success:true,data:a.data,people:b.data});
 }
 throw problem('Sezione non disponibile',404);
}
async function extraPost(p:any,section:string,b:any){
 if(section!=='promemoria')throw problem('Azione non disponibile',404);
 if(b.action==='status'){
  if(!uuid(b.id)||!['Aperto','In lavorazione','Completato','Presa visione','Richiesta confronto','Annullata'].includes(b.status))throw problem('Stato non valido');
  const {data,error}=await db.from('tbpromemoria').update({working_progress:b.status}).eq('id',b.id).eq('studio_id',p.studio_id).or(`operatore_id.eq.${p.id},destinatario_id.eq.${p.id}`).select('id,working_progress').maybeSingle();if(error)throw error;if(!data||data.working_progress!==b.status)throw problem('Modifica non confermata',409);return reply({success:true,data});
 }
 if(b.action==='create'){
  const title=String(b.title||'').trim();const description=String(b.description||'').trim();const due=b.due;const today=romeToday();const recipient=b.recipient||p.id;if(!title||title.length>180||description.length>4000||!dateKey(due)||due<today||!uuid(recipient)||!['Bassa','Media','Alta'].includes(b.priority))throw problem('Compila titolo, scadenza, priorità e destinatario');
  const {data:user,error:e}=await db.from('tbutenti').select('id,settore').eq('studio_id',p.studio_id).eq('id',recipient).eq('attivo',true).maybeSingle();if(e)throw e;if(!user)throw problem('Destinatario non valido');
  const days=Math.round((Date.parse(due+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000);
  const {data,error}=await db.from('tbpromemoria').insert({studio_id:p.studio_id,titolo:title,descrizione:description||null,data_inserimento:today,data_scadenza:due,giorni_scadenza:days,priorita:b.priority,working_progress:'Aperto',operatore_id:p.id,destinatario_id:recipient,settore:user.settore||p.settore||null}).select('id,titolo').single();if(error)throw error;return reply({success:true,data});
 }
 throw problem('Azione non valida');
}
async function handle(r:Request){try{
 const section=new URL(r.url).searchParams.get('section')||'session';let b:any={};if(r.method==='POST'){checkOrigin(r);b=clean(await r.json())}
 if(section==='login'&&r.method==='POST'){
  const email=String(b.email||'').trim(),password=String(b.password||'');if(!email||!password||email.length>254||password.length>1024)throw problem('Inserisci email e password');
  const {data,error}=await client().auth.signInWithPassword({email,password});if(error||!data.session)throw problem('Credenziali non valide o accesso non disponibile',401);
  const {profile:p}=await mobileActor(asRequest(r,data.session.access_token));return session(reply({success:true,profile:profile(p)}),data.session);
 }
 if(section==='refresh'&&r.method==='POST'){
  const refresh=cookie(r,REFRESH);if(!refresh)return clear(reply({success:false,error:'Sessione scaduta'},401));const {data,error}=await client().auth.refreshSession({refresh_token:refresh});if(error||!data.session)return clear(reply({success:false,error:'Sessione scaduta'},401));
  const {profile:p}=await mobileActor(asRequest(r,data.session.access_token));return session(reply({success:true,profile:profile(p)}),data.session);
 }
 if(section==='logout'&&r.method==='POST')return clear(reply({success:true}));
 const token=cookie(r,ACCESS);if(!token)throw problem('Sessione scaduta',401);
 const delegated=asRequest(r,token,b);
 let result:Response;
 if(section==='presenze')result=await (r.method==='GET'?presence.GET(delegated):presence.POST(delegated));
 else if(section==='messaggi')result=await (r.method==='GET'?chat.GET(delegated):chat.POST(delegated));
 else{const {profile:p}=await mobileActor(delegated);result=r.method==='GET'?await extraGet(delegated,p,section):await extraPost(p,section,b)}
 // Non restituire errori interni o cache condivise.
 return new Response(result.body,{status:result.status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
 }catch(e){const res=responseError(e);return new Response(res.body,{status:res.status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}})}}
export const GET=handle;export const POST=handle;
