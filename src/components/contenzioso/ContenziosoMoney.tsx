import {useState} from "react";
type Props={value:string;onChange?:(value:string)=>void;disabled?:boolean;label:string};
export function moneyDraft(raw:string):string {
 const s=raw.replace(/[^\d.,]/g,"");
 if(s.includes(",")){const [a,...b]=s.split(",");return a.replace(/\./g,"")+"."+b.join("").replace(/\D/g,"").slice(0,2);}
 const i=s.lastIndexOf(".");
 if(i<0)return s;
 return s.slice(0,i).replace(/\./g,"")+"."+s.slice(i+1).slice(0,2);
}
function display(raw:string,pad:boolean){
 if(!raw)return "";
 const [a,b]=raw.split(".");
 const grouped=(a||"0").replace(/\B(?=(\d{3})+(?!\d))/g,".");
 return b!==undefined?grouped+","+ (pad?b.padEnd(2,"0").slice(0,2):b):grouped+(pad?",00":"");
}
export default function ContenziosoMoney({value,onChange,disabled,label}:Props){
 const [active,setActive]=useState(false);
 const raw=value||"";
 return <input type="text" inputMode="decimal" aria-label={label} disabled={disabled} value={display(raw,!active)} className="w-full rounded-lg border p-2 disabled:bg-gray-100" placeholder="0,00"
 onFocus={()=>setActive(true)} onBlur={()=>{setActive(false);if(raw&&onChange)onChange(Number(raw).toFixed(2));}}
 onChange={e=>{
  let v=e.target.value;
  const event=e.nativeEvent as InputEvent;
  if(event.data==="."&&event.inputType==="insertText"){const i=(e.target.selectionStart??v.length)-1;v=v.slice(0,i)+","+v.slice(i+1);}
  else if(!v.includes(",")&&event.inputType!=="insertFromPaste")v=v.replace(/\./g,"");
  const next=moneyDraft(v);
  onChange?.(next);
 }}/>;
}
