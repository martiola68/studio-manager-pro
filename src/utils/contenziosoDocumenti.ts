import { getSupabaseClient } from "@/lib/supabaseClient";

export const BUCKET_CONTENZIOSO = "messaggi-allegati";
export type DocumentoContenzioso = { label: string; path: string };

export function percorsoDocumento(value: unknown): string {
 if(typeof value !== "string") return "";
 const raw=value.trim();
 if(!raw) return "";
 if(!/^https?:\/\//i.test(raw)) return raw.replace(/^\/+/, "");
 try {
  const url=new URL(raw);
  const marker=url.pathname.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/messaggi-allegati\/(.+)$/);
  return marker?decodeURIComponent(marker[1]):"";
 } catch { return ""; }
}

export function documentiPratica(archivio:string,p:any):DocumentoContenzioso[] {
 const pairs:[string,unknown][] = archivio==="avvisi" ? [
  ["Allegato atto",p.allegato_atto],["Allegato CIVIS",p.allegato_civis],["Allegato responso",p.allegato_responso],
  ["Piano di rateizzazione",p.rateizzato?p.allegato_piano_rateizzazione:null],
  ...(p.rateizzato&&Array.isArray(p.allegati_modelli_rateizzazione)?p.allegati_modelli_rateizzazione.map((path:unknown,i:number):[string,unknown]=>["Modello rateizzazione "+(i+1),path]):[])
 ] : archivio==="cartelle" ? [
  ["Allegato cartella",p.allegato_cartella],["Allegato autotutela",p.allegato_autotutela],["Allegato esito",p.allegato_esito],["Piano di rateizzazione",p.rateizzato?p.allegato_piano_rateizzazione:null],
  ...(p.rateizzato&&Array.isArray(p.allegati_modelli_rateizzazione)?p.allegati_modelli_rateizzazione.map((path:unknown,i:number):[string,unknown]=>["Modello di pagamento "+(i+1),path]):[])
 ] : [];
 return pairs.map(([label,value])=>({label,path:percorsoDocumento(value)}));
}
export async function caricaDocumentoContenzioso(archivio:string,field:string,file:File):Promise<string> {
 if(file.type!=="application/pdf"&&!/\.pdf$/i.test(file.name))throw Error("Seleziona un documento PDF.");
 const clean=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100);
 const path="contenzioso/"+archivio+"/"+field+"_"+crypto.randomUUID()+"_"+clean;
 const {error}=await getSupabaseClient().storage.from(BUCKET_CONTENZIOSO).upload(path,file,{contentType:"application/pdf",upsert:false});
 if(error)throw Error(error.message);
 return path;
}
export async function apriDocumentoContenzioso(value:string) {
 const path=percorsoDocumento(value);
 if(!path)throw Error("Percorso allegato non valido.");
 const {data,error}=await getSupabaseClient().storage.from(BUCKET_CONTENZIOSO).createSignedUrl(path,120);
 if(error||!data?.signedUrl)throw Error(error?.message||"Documento non disponibile.");
 window.open(data.signedUrl,"_blank","noopener,noreferrer");
}
export function nomeDocumento(path:string) {
 const name=path.split("/").pop()||"documento.pdf";
 return name.replace(/^allegat[oi]_[a-z_]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i,"");
}
export function importoContenzioso(v:string) {
 const s=v.trim().replace(/\s/g,"");
 const n=Number(s.includes(",")?s.replace(/\./g,"").replace(",","."):/^\d{1,3}(\.\d{3})+$/.test(s)?s.replace(/\./g,""):s);
 return Number.isFinite(n)?n:0;
}

// L'invio richiede almeno un documento di rateizzazione associato.
export function puoInviareRateizzazione(p: {rateizzato?:boolean;allegato_piano_rateizzazione?:unknown;allegati_modelli_rateizzazione?:unknown}):boolean {
 return p.rateizzato===true && (!!percorsoDocumento(p.allegato_piano_rateizzazione) || (Array.isArray(p.allegati_modelli_rateizzazione) && p.allegati_modelli_rateizzazione.some(v=>!!percorsoDocumento(v))));
}
