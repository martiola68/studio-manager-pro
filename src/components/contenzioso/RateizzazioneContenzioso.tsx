import {nomeDocumento} from "@/utils/contenziosoDocumenti";
type Props={rateizzato:boolean;setRateizzato:(v:boolean)=>void;plan:string;models:string[];busy:boolean;onPlan:(f:File)=>void;onModels:(f:File[])=>void;onOpen:(p:string)=>void;onRemovePlan:()=>void;onRemoveModel:(i:number)=>void;isCartella?:boolean};
export default function RateizzazioneContenzioso(p:Props){
 const disabled=p.busy||!p.rateizzato;
 return <>
  <div className="md:col-span-3"><label className="flex items-center gap-3 text-sm font-medium">Rateizzato <select disabled={p.busy} value={p.rateizzato?"Si":"No"} onChange={e=>p.setRateizzato(e.target.value==="Si")} className="rounded-lg border p-2"><option value="No">No</option><option value="Si">Sì</option></select></label></div>
  <div className="md:col-span-3">
   <label className="mb-1 block text-sm font-medium">Piano di rateizzazione</label>
   <div className="flex gap-2"><input type="file" accept="application/pdf,.pdf" disabled={disabled} className="w-full rounded-lg border p-2 disabled:opacity-50" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f&&!disabled)p.onPlan(f);}}/><button type="button" disabled={disabled||!p.plan} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" onClick={()=>p.onOpen(p.plan)}>Apri</button><button type="button" disabled={disabled||!p.plan} className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-600 disabled:opacity-40" onClick={p.onRemovePlan}>Elimina</button></div>
   <p className="mt-1 text-xs text-slate-500">{p.plan?nomeDocumento(p.plan):"Nessun PDF associato"}</p>
  </div>
  <div className="md:col-span-3 rounded-lg border p-3">
   <label className="mb-1 block text-sm font-medium">{p.isCartella?"Modelli di pagamento / riepilogo rateizzazione":"Modelli della rateizzazione (F24 PDF, uno o più file)"}</label>
   <input type="file" accept="application/pdf,.pdf" multiple disabled={disabled} className="w-full rounded-lg border p-2 disabled:opacity-50" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value="";if(!disabled&&files.length)p.onModels(files);}}/>
   {p.models.map((path,i)=><div key={path} className="mt-2 flex items-center gap-2 rounded border p-2 text-sm"><span className="flex-1 break-all">{nomeDocumento(path)}</span><button type="button" disabled={disabled} className="rounded border px-3 py-1 disabled:opacity-40" onClick={()=>p.onOpen(path)}>Apri</button><button type="button" disabled={disabled} className="rounded border border-red-300 px-3 py-1 text-red-600 disabled:opacity-40" onClick={()=>p.onRemoveModel(i)}>Elimina</button></div>)}
   {!p.rateizzato&&<p className="mt-2 text-xs text-slate-500">Seleziona Rateizzato = Sì per abilitare i documenti.</p>}
  </div>
 </>;
}
