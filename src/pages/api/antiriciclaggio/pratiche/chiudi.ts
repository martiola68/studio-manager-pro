import type { NextApiRequest, NextApiResponse } from "next";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifyAV7AccessProof } from "@/lib/aml/av7AccessProof";

const motivi=["Cessazione incarico professionale","Revoca del mandato","Rinuncia all'incarico","Cessazione attività del cliente","Altro"];
export default async function handler(req:NextApiRequest,res:NextApiResponse){
 if(req.method!=="POST")return res.status(405).json({error:"Metodo non consentito"});
 try{
 const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
 const {data:auth,error:authError}=await supabaseAdmin.auth.getUser(token);
 if(authError||!auth.user)return res.status(401).json({error:"Sessione non valida"});
 const db=supabaseAdmin as any;
 const {data:user,error:userError}=await db.from("tbutenti").select("id,studio_id").eq("user_id",auth.user.id).eq("attivo",true).maybeSingle();
 if(userError||!user?.studio_id)return res.status(403).json({error:"Utente attivo non autorizzato"});
 const id=String(req.body?.pratica_id||""),date=String(req.body?.data_cessazione||""),motivo=String(req.body?.motivo_cessazione||""),note=String(req.body?.note_cessazione||"").trim();
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const parsed=new Date(date+"T00:00:00Z");
 if(!id||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||date>today||!motivi.includes(motivo)||note.length>10000||(motivo==="Altro"&&!note))return res.status(400).json({error:"Data o motivazione non valida"});
 const {data:p,error:pe}=await db.from("tbPraticheAML").select("id,studio_id,societa_id,data_apertura,data_cessazione").eq("id",id).eq("studio_id",user.studio_id).maybeSingle();
 if(pe)throw pe;if(!p)return res.status(404).json({error:"Pratica non trovata"});
 const {data:s,error:se}=await db.from("tbRespAVSocieta").select("id,antiriciclaggio_enabled").eq("id",p.societa_id).eq("studio_id",user.studio_id).maybeSingle();
 if(se||!s)return res.status(403).json({error:"Soggetto AML non autorizzato"});
 if(s.antiriciclaggio_enabled&&!verifyAV7AccessProof(String(req.headers["x-aml-av7-proof"]||""),{uid:auth.user.id,studio:user.studio_id,societa:p.societa_id}))return res.status(403).json({error:"Sblocca nuovamente il soggetto AML"});
 if(p.data_cessazione)return res.status(409).json({error:"Pratica già chiusa"});
 if(p.data_apertura&&date<String(p.data_apertura).slice(0,10))return res.status(400).json({error:"La cessazione non può precedere l'apertura"});
 const {data:chiusura,error}=await db.from("tbPraticheAML").update({data_cessazione:date,motivo_cessazione:motivo,note_cessazione:note||null,chiusa_at:new Date().toISOString(),chiusa_da:user.id}).eq("studio_id",user.studio_id).eq("id",id).is("data_cessazione",null).select("data_cessazione,motivo_cessazione,note_cessazione,chiusa_at,chiusa_da").maybeSingle();
 if(error)throw error;if(!chiusura)return res.status(409).json({error:"Pratica già chiusa o non disponibile"});
 return res.status(200).json({ok:true,chiusura});
 }catch(e:any){return res.status(500).json({error:e?.message||"Errore chiusura pratica"});}
}
