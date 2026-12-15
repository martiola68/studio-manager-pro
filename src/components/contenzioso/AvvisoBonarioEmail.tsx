import {useEffect,useRef,useState} from "react";
import ScadenzaEmailModal,{emailAddresses,uploadScadenzaAllegati} from "@/components/scadenze/ScadenzaEmailModal";
import {getSupabaseClient} from "@/lib/supabaseClient";
import {emailService} from "@/services/emailService";
import {documentiPratica,BUCKET_CONTENZIOSO,puoInviareRateizzazione} from "@/utils/contenziosoDocumenti";

type Props={archivio?:"avvisi"|"cartelle";id:string;pratica:any;nominativo:string;emailCliente?:string|null;onClose:()=>void;onSent:(date:string,warning?:string)=>void};
export default function AvvisoBonarioEmail({archivio="avvisi",id,pratica,nominativo,emailCliente,onClose,onSent}:Props){
 const docs=documentiPratica(archivio,pratica).filter(d=>d.path);
 const titolo=archivio==="cartelle"?"Cartella esattoriale":"Avviso bonario";
 const numero=archivio==="cartelle"?pratica.numero_cartella:pratica.numero_atto;
 const [to,setTo]=useState(emailCliente||""),[cc,setCc]=useState("");
 const [subject,setSubject]=useState(titolo+" "+numero+" - "+nominativo);
 const [message,setMessage]=useState("Gentile "+nominativo+",\n\ntrasmettiamo in allegato la documentazione relativa al seguente atto: "+titolo+" n. "+numero+(pratica.rateizzato?", comprensiva della documentazione di rateizzazione disponibile":"")+".\n\nCordiali saluti.");
 const [files,setFiles]=useState<File[]>([]),[sending,setSending]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{setTo(emailCliente||"");},[emailCliente]);
 const send=async()=>{
  if(lock.current)return;
  if(!puoInviareRateizzazione(pratica)){setError("Per inviare la documentazione seleziona Rateizzato = Sì e allega il piano di rateizzazione oppure almeno un modello di pagamento.");return;}
  setError("");
  const a=emailAddresses(to),copies=emailAddresses(cc).filter(x=>!a.includes(x));
  if(a.length!==1){setError("Indica un solo destinatario principale; usa CC per gli altri indirizzi.");return;}
  if(!docs.length&&!files.length){setError("Nessun documento da inviare.");return;}
  lock.current=true;setSending(true);
  try{
   const allegati=Array.from(new Map(docs.map(d=>[d.path,{nome:d.label+".pdf",tipo:"application/pdf",bucket:BUCKET_CONTENZIOSO,path:d.path}])).values());
   const additional=await uploadScadenzaAllegati(files);
   const result=await emailService.sendComunicazioneEmail({tipo:"singola",destinatarioId:pratica.cliente_id,destinatarioEmail:a[0],cc:copies,oggetto:subject.trim(),messaggio:message.trim(),allegati:[...allegati,...additional]});
   if(!result.success)throw Error(result.error||"Invio non riuscito.");
   const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   // L'invio è già avvenuto: non ripeterlo se il solo aggiornamento del registro fallisce.
   let warning:string|undefined;
   try{
    const {data,error}=await (getSupabaseClient() as any).from(archivio==="cartelle"?"tbcontenzioso_cartelle":"tbcontenzioso_avvisi_bonari").update({comunicato_al_cliente:true,data_comunicazione:date}).eq("id",id).select("id").maybeSingle();
    if(error||!data)warning="Email inviata, ma registrazione della comunicazione non riuscita: aggiornala manualmente, senza reinviare.";
   }catch{warning="Email inviata, ma registrazione della comunicazione non riuscita: aggiornala manualmente, senza reinviare.";}
   onSent(date,warning);
  }catch(e:any){setError(e?.message||"Invio non riuscito.");}
  finally{lock.current=false;setSending(false);}
 };
 return <ScadenzaEmailModal title={"Invia documentazione – "+titolo} nominativo={nominativo} template={archivio==="cartelle"?"CARTELLA_DOCUMENTAZIONE":"AVVISO_BONARIO_DOCUMENTAZIONE"}
  to={to} setTo={v=>{setTo(v);setError("");}} cc={cc} setCc={v=>{setCc(v);setError("");}} subject={subject} setSubject={v=>{setSubject(v);setError("");}} message={message} setMessage={v=>{setMessage(v);setError("");}}
  files={files} setFiles={v=>{setFiles(v);setError("");}} sending={sending} loading={false}
  extra={<div className="rounded border bg-slate-50 p-3 text-sm"><strong>Documenti della pratica inclusi automaticamente ({docs.length})</strong>{docs.length?<ul className="mt-2 space-y-1">{docs.map((d,i)=><li key={i}>{d.label}.pdf</li>)}</ul>:<p>Nessun documento archiviato.</p>}<p className="mt-2 text-xs text-slate-500">Un indirizzo principale nel campo A, gli altri in CC. L'invio avviene in un'unica email.</p>{error&&<p role="alert" className="mt-2 text-red-700">{error}</p>}</div>}
  attachmentLabel="Altri allegati (facoltativi)" requireAttachment={!docs.length} onClose={onClose} onSend={()=>void send()}/>;
}
