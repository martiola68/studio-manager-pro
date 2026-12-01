import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Paperclip, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";

export const emailAddresses=(text:string)=>Array.from(new Set(text.split(/[;,\s]+/).map(x=>x.trim().toLowerCase()).filter(Boolean)));
const valid=(s:string)=>/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);
export async function uploadScadenzaAllegati(files:File[]){
 const uploaded:{nome:string;tipo:string;dimensione:number;bucket:string;path:string}[]=[];
 try {
  for(const file of files){
   const path="comunicazioni/"+crypto.randomUUID()+"_"+file.name.replace(/[^\w.\-]+/g,"_");
   const {error}=await supabase.storage.from("messaggi-allegati").upload(path,file);
   if(error)throw error;
   uploaded.push({nome:file.name,tipo:file.type||"application/octet-stream",dimensione:file.size,bucket:"messaggi-allegati",path});
  }
  return uploaded;
 }catch(e){if(uploaded.length)await supabase.storage.from("messaggi-allegati").remove(uploaded.map(x=>x.path));throw e;}
}
type Contact={id:string;nome:string|null;cognome:string|null;email:string|null};
type Props={title:string;nominativo:string;template:string;to:string;setTo:(v:string)=>void;cc:string;setCc:(v:string)=>void;subject:string;setSubject:(v:string)=>void;message:string;setMessage:(v:string)=>void;files:File[];setFiles:(f:File[])=>void;sending:boolean;loading:boolean;error?:string;note?:string;extra?:ReactNode;onClose:()=>void;onSend:()=>void;requireAttachment?:boolean;attachmentLabel?:string};
function AddressField({label,value,onChange,disabled}:{label:string;value:string;onChange:(s:string)=>void;disabled:boolean}){
 const [search,setSearch]=useState(""),[contacts,setContacts]=useState<Contact[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const lookup=async()=>{setLoading(true);setError("");setContacts([]);try{
 const term=search.trim().replace(/[%_,()]/g," ");if(!term)return;
 const {data,error}=await supabase.from("tbcontatti").select("id,nome,cognome,email").not("email","is",null).or(["nome","cognome","email"].map(c=>c+".ilike.%"+term+"%").join(",")).limit(30);
 if(error)throw error;setContacts((data||[]) as Contact[]);if(!data?.length)setError("Nessun contatto trovato");
 }catch{setError("Ricerca contatti non disponibile");}finally{setLoading(false);}};
 return <div className="space-y-2"><label className="block text-sm font-medium">{label}</label><div className="flex gap-2"><Input value={search} disabled={disabled} onChange={e=>{setSearch(e.target.value);setContacts([]);}} placeholder="Cerca in rubrica..." onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void lookup();}}}/><Button type="button" variant="outline" disabled={disabled||loading||!search.trim()} onClick={()=>void lookup()}>Cerca</Button></div>
 {error&&<p className="text-xs text-slate-500">{error}</p>}{contacts.length>0&&<div className="max-h-36 overflow-y-auto rounded border">{contacts.map(c=><button type="button" key={c.id} disabled={disabled} className="block w-full border-b px-3 py-2 text-left text-sm hover:bg-sky-50" onClick={()=>{onChange(emailAddresses(value+";"+(c.email||"")).join("; "));setSearch("");setContacts([]);}}>{c.cognome} {c.nome} <span className="text-slate-500">{c.email}</span></button>)}</div>}
 <Input type="text" autoComplete="off" disabled={disabled} value={value} onChange={e=>onChange(e.target.value)} placeholder="email1@esempio.it; email2@esempio.it"/>
 <p className="text-xs text-slate-500">Puoi aggiungere più contatti o indirizzi separati da virgola o punto e virgola.</p>
 </div>;
}
export default function ScadenzaEmailModal(p:Props){
 const to=emailAddresses(p.to),cc=emailAddresses(p.cc);
 const validAddresses=to.length>0&&[...to,...cc].every(valid);
 const ready=validAddresses&&p.subject.trim()&&p.message.trim()&&(!p.requireAttachment||p.files.length>0)&&!p.sending&&!p.loading&&!p.error;
 return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-3 print:hidden" role="dialog" aria-modal="true" aria-label={p.title}>
 <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
 <h2 className="mb-1 text-xl font-bold">{p.title}</h2><p className="mb-4 text-sm text-slate-500">{p.nominativo}</p>
 <div className="space-y-4 smp-scadenza-email-form">
 <AddressField label="Destinatari (A) *" value={p.to} onChange={p.setTo} disabled={p.sending}/>
 <AddressField label="Indirizzi in copia (CC)" value={p.cc} onChange={p.setCc} disabled={p.sending}/>
 {p.to&&!validAddresses&&<p className="text-xs text-red-600">Controlla gli indirizzi email.</p>}
 <label className="block text-sm font-medium">Oggetto dell'email *<Input className="mt-1" value={p.subject} onChange={e=>p.setSubject(e.target.value)} disabled={p.sending||p.loading}/></label>
 <label className="block text-sm font-medium">Messaggio modificabile prima dell'invio *<Textarea className="mt-1 min-h-[170px] resize-y" rows={8} value={p.message} onChange={e=>p.setMessage(e.target.value)} disabled={p.sending||p.loading}/></label>
 <p className="text-xs text-slate-500">Le modifiche valgono soltanto per questa email. Il modello originale non cambia.</p>
 {p.loading&&<p className="text-sm text-sky-700">Preparazione messaggio...</p>}
 {p.note&&<p className="rounded border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">{p.note}</p>}
 {p.error&&<p role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">{p.error}</p>}
 {p.extra}
 <div><label className="mb-2 block text-sm font-medium">{p.attachmentLabel||"Allegati"} {p.requireAttachment?"*":""}</label>
 <Input type="file" multiple disabled={p.sending} onChange={e=>{const added=Array.from(e.target.files||[]);const all=[...p.files];for(const file of added)if(!all.some(x=>x.name===file.name&&x.size===file.size&&x.lastModified===file.lastModified))all.push(file);p.setFiles(all);e.target.value="";}}/>
 <div className="mt-2 space-y-1">{p.files.map((file,i)=><div key={file.name+":"+i} className="flex items-center gap-2 rounded border bg-slate-50 p-2 text-xs"><Paperclip className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1 break-all">{file.name}</span><span>{Math.ceil(file.size/1024)} KB</span><Button type="button" variant="outline" size="sm" disabled={p.sending} onClick={()=>p.setFiles(p.files.filter((_,j)=>i!==j))} aria-label="Rimuovi allegato" className="border-red-500 bg-white text-red-600"><Trash2 className="h-4 w-4"/></Button></div>)}</div></div>
 <div className="rounded border bg-slate-50 p-3 text-xs text-slate-600">Template usato: <strong>{p.template}</strong></div>
 <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={p.sending} onClick={p.onClose}>Annulla</Button><Button type="button" disabled={!ready} onClick={p.onSend}>{p.sending?"Invio...":"Invia email"}</Button></div>
 </div></div>
 <style jsx global>{`.smp-scadenza-email-form input,.smp-scadenza-email-form textarea {border:2px solid #94a3b8!important;background:#fff!important;border-radius:7px!important;} .smp-scadenza-email-form input:focus,.smp-scadenza-email-form textarea:focus {border-color:#0284c7!important;box-shadow:0 0 0 2px rgba(2,132,199,.16)!important;}`}</style>
 </div>;
}
