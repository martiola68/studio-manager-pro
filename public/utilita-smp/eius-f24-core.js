/* e-IUS | F24 PDF -> F24A0, conversione locale con controllo posizionale. */
(()=>{'use strict';
const G=window.F24Core={};
const validCF=x=>/^[A-Z0-9]{11}$|^[A-Z0-9]{16}$/.test(String(x||'').trim().toUpperCase());
const mny=n=>{let [a,b]=Number(n||0).toFixed(2).split('.');return a.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+b;};
const parse=x=>{let s=String(x??'').trim().replace(/\s/g,'').replace(/€/g,'');if(!s)return 0;if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');else if((s.match(/\./g)||[]).length===1 && /\.\d{3}$/.test(s))s=s.replace('.','');let n=Number(s);return Number.isFinite(n)?n:NaN;};
const cents=x=>Math.round(parse(x)*100);
const set=(arr,pos,len,value,fmt='AN')=>{let s=String(value??'');if(fmt==='NU'){if(!/^\d+$/.test(s))throw Error(`Campo numerico ${pos}: dato non numerico`);s=s.padStart(len,'0');}else{s=s.toUpperCase();s=s.padEnd(len,' ');}if(s.length>len)throw Error(`Campo alla posizione ${pos}: lunghezza ${s.length}, massimo ${len}`);for(let i=0;i<len;i++)arr[pos-1+i]=s[i];};
const fresh=type=>{let a=Array(1898).fill(' ');a[0]=type;a[1897]='A';return a;};
const field= (r,p,l)=>r.slice(p-1,p-1+l).join('').trim();
const arr=s=>Array.from(s);
const fmtLong=n=>{if(n<0)throw Error('Saldo negativo non utilizzabile');return String(n).padStart(15,'0');};
const romanDate=iso=>{const x=String(iso||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(x))throw Error('Data di pagamento obbligatoria');let [y,m,d]=x.split('-');return {compact:d+m+y,display:d+'-'+m+'-'+y};};
G.money=mny;G.parse=parse;
G.readF24A0=bytes=>{let lines=[];let start=0;for(let i=0;i<bytes.length;i++){if(bytes[i]===10){if(i===0||bytes[i-1]!==13)throw Error('Terminatori CRLF mancanti');lines.push(bytes.slice(start,i-1));start=i+1;}}if(start!==bytes.length)throw Error('Terminatore finale CRLF mancante');if(!lines.length||!lines.every(v=>v.length===1898))throw Error('Record non lunghi 1898 byte + CRLF');let types=lines.map(r=>String.fromCharCode(r[0]));if(types[0]!=='A'||types[1]!=='M'||types.at(-1)!=='Z'||!types.slice(2,-1).every(x=>x==='V'))throw Error('Sequenza dei record errata');let dec=new TextDecoder('windows-1252');let out=lines.map(x=>dec.decode(x));if(out[0].slice(15,20)!=='F24A0')throw Error('Codice fornitura diverso da F24A0');return out;};
G.encode=s=>{let bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c>127)throw Error('Caratteri non rappresentabili nel tracciato ASCII: usa lettere prive di accenti');bytes[i]=c;}return bytes;};
const getMoney=(tokens,min,max)=>{let t=tokens.filter(o=>o.x>=min&&o.x<max).sort((a,b)=>a.x-b.x).map(o=>String(o.str).trim()).filter(v=>/\d/.test(v));if(!t.length)return 0;let last=t.at(-1),first=t.slice(0,-1).join('').replace(/\./g,'');if(t.length>=2&&/^\d{2}$/.test(last)&&/^\d+$/.test(first))return Number(first)+Number(last)/100;let text=t.join('');return Number.isFinite(parse(text))?parse(text):0;};
const joinRef=(a,b)=>[a,b].filter(Boolean).join('|');
const isCamerale=code=>/^(3850|3851|3852)$/.test(String(code));
const normalizeLocalRef=(code,ref)=>{
 const [raw='',rate='']=String(ref||'').trim().toUpperCase().split('|');
 const ente=raw.replace(/\s/g,'');
 return joinRef(ente,rate.trim());
};
G.isCamerale=isCamerale;
G.normalizeLocalRef=normalizeLocalRef;
const group=(items)=>{let groups=[];const sorted=items.filter(it=>it.str&&it.str.trim()).sort((a,b)=>a.page-b.page||a.y-b.y||a.x-b.x);for(const token of sorted){let g=groups.find(g=>g.page===token.page && Math.abs(g.y-token.y)<2.7);if(!g){g={page:token.page,y:token.y,ts:[]};groups.push(g);}g.ts.push(token);}return groups;};
G.parseGeometry=items=>{
 const groups=group(items), found=[];
 for(const row of groups){const t=row.ts.sort((a,b)=>a.x-b.x), y=row.y;let section='';if(y>=237&&y<=303)section='Erario';else if(y>=345&&y<=405)section='INPS';else if(y>=425&&y<=470)section='Regioni';else if(y>=505&&y<=585)section='IMU / locali';else continue;
 // PDF.js baseline y differs by several points from word top; use zone positions and row count rather than fixed code list
 let inRange=(a,b)=>t.filter(x=>x.x>=a&&x.x<b);
 let codeToken=section==='INPS'?inRange(49,83).find(x=>/^[A-Z0-9]{2,5}$/.test(x.str.trim())):inRange(163,210).find(x=>/^\d{4}$/.test(x.str.trim()));
 if(!codeToken)continue;
 const code=codeToken.str.trim(),value=(a,b)=>inRange(a,b).map(o=>o.str.trim()).join(' ').trim();
 let debit=getMoney(t,340,425),credit=getMoney(t,434,502);
 // Some PDF generators place group digits slightly outside boundaries; all amounts must be reviewed
 if(debit===0&&credit===0)continue;
 let v={section,code,ref:'',year:'',debit:mny(debit),credit:mny(credit),extra:''};
 if(section==='Erario'){v.ref=value(218,275).replace(/\s/g,'');v.year=value(272,312).replace(/\s/g,'');}
 if(section==='INPS'){v.ref=value(87,208).replace(/\s/g,'');v.year=value(218,270).replace(/\s/g,'');v.extra=value(0,49).replace(/\s/g,'')+'|'+v.ref;}
 if(section==='Regioni'){v.ref=joinRef(value(0,76).replace(/\s/g,''),value(218,272).replace(/\s/g,''));v.year=value(272,312).replace(/\s/g,'');}
 if(section==='IMU / locali'){v.ref=normalizeLocalRef(code,joinRef(value(0,70).replace(/\s/g,''),value(218,272).replace(/\s/g,'')));v.year=value(272,312).replace(/\s/g,'');}
 found.push(v);
 }
 return found;
};
/* Data del versamento: si cercano esclusivamente date associate alle etichette del pagamento,
   non date anagrafiche o anni dei tributi. Supporta caselle PDF separate e date compatte. */
G.extractPaymentDate=(items,text='')=>{
 const iso=(d,m,y)=>{d=Number(d);m=Number(m);y=Number(y);if(y<1900||y>2100||m<1||m>12||d<1||d>31)return '';const z=new Date(Date.UTC(y,m-1,d));return z.getUTCDate()===d&&z.getUTCMonth()===m-1?String(y)+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'):'';};
 const dates=s=>{
   const out=[];let m;
   const re=/(?<!\d)(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4})(?!\d)/g;
   while((m=re.exec(s))) {const d=iso(m[1],m[2],m[3]);if(d)out.push(d);}
   const spaced=/(?<!\d)(\d{2})\s+(\d{2})\s+(\d{4})(?!\d)/g;
   while((m=spaced.exec(s))) {const d=iso(m[1],m[2],m[3]);if(d)out.push(d);}
   const compact=/(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/g;
   while((m=compact.exec(s))) {const d=iso(m[1],m[2],m[3]);if(d)out.push(d);}
   return [...new Set(out)];
 };
 const label=/(?:data\s*(?:di\s+|del\s+|di\s+effettivo\s+)?(?:versamento|pagamento)|scadenza(?:\s+(?:del\s+)?versamento)?)/i;
 const direct=String(text||'').match(new RegExp(label.source+'\\s*[:\\-]?\\s*(\\d{1,2}\\s*[\\/.\\-]\\s*\\d{1,2}\\s*[\\/.\\-]\\s*\\d{4}|\\d{2}\\s+\\d{2}\\s+\\d{4}|\\d{8})(?!\\d)','i'));
 if(direct){const d=dates(direct[1]);if(d.length===1)return d[0];}
 const rows=group(items);
 const candidates=[];
 for(const row of rows){
   const t=[...row.ts].sort((a,b)=>a.x-b.x);
   const line=t.map(v=>v.str).join(' ');
   const explicit=label.test(line);
   const bottomDate=row.y>=600&&/\bdata\b/i.test(line)&&!/\bnascita\b/i.test(line);
   if(!explicit&&!bottomDate)continue;
   const anchor=t.find(v=>/data|scadenza/i.test(v.str));
   if(!anchor)continue;
   const inline=dates(line.replace(/^.*?(?:versamento|pagamento|scadenza|data)\s*[:\-]?/i,''));
   if(inline.length===1)candidates.push({date:inline[0],score:explicit?0:10});
   for(const near of rows.filter(r=>r.page===row.page&&Math.abs(r.y-row.y)<=14)){
      const digits=near.ts.filter(v=>v.x>=anchor.x-5&&v.x<=anchor.x+220&&/^[\d\s\/.\-]+$/.test(v.str.trim())).sort((a,b)=>a.x-b.x);
      let value=digits.map(v=>v.str.trim()).join(' ');
      let found=dates(value);
      if(!found.length&&digits.length>=3&&digits.length<=8){const compact=digits.map(v=>v.str.replace(/\D/g,'')).join('');if(compact.length===8)found=dates(compact);}
      if(found.length===1)candidates.push({date:found[0],score:(explicit?1:11)+Math.abs(near.y-row.y)});
   }
 }
 candidates.sort((a,b)=>a.score-b.score);
 if(!candidates.length)return '';
 const best=candidates.filter(c=>c.score===candidates[0].score);
 return new Set(best.map(c=>c.date)).size===1?best[0].date:'';
};

const NUM_META = [[18, 8], [94, 11], [129, 4], [133, 15], [148, 15], [187, 4], [191, 15], [206, 15], [245, 4], [249, 15], [264, 15], [303, 4], [307, 15], [322, 15], [361, 4], [365, 15], [380, 15], [419, 4], [423, 15], [438, 15], [453, 15], [468, 15], [484, 15], [499, 4], [524, 6], [530, 6], [536, 15], [551, 15], [566, 4], [591, 6], [597, 6], [603, 15], [618, 15], [633, 4], [658, 6], [664, 6], [670, 15], [685, 15], [700, 4], [725, 6], [731, 6], [737, 15], [752, 15], [767, 15], [782, 15], [798, 15], [813, 2], [823, 4], [827, 15], [842, 15], [857, 2], [867, 4], [871, 15], [886, 15], [901, 2], [911, 4], [915, 15], [930, 15], [945, 2], [955, 4], [959, 15], [974, 15], [989, 15], [1004, 15], [1020, 15], [1057, 1], [1058, 1], [1059, 1], [1060, 1], [1061, 3], [1064, 15], [1087, 4], [1091, 15], [1106, 15], [1125, 1], [1126, 1], [1127, 1], [1128, 1], [1129, 3], [1132, 15], [1155, 4], [1159, 15], [1174, 15], [1193, 1], [1194, 1], [1195, 1], [1196, 1], [1197, 3], [1200, 15], [1223, 4], [1227, 15], [1242, 15], [1261, 1], [1262, 1], [1263, 1], [1264, 1], [1265, 3], [1268, 15], [1291, 4], [1295, 15], [1310, 15], [1325, 15], [1340, 15], [1356, 15], [1371, 5], [1376, 8], [1384, 2], [1386, 6], [1393, 15], [1408, 15], [1423, 5], [1428, 8], [1436, 2], [1438, 6], [1445, 15], [1460, 15], [1475, 5], [1480, 8], [1488, 2], [1490, 6], [1497, 15], [1512, 15], [1527, 15], [1542, 15], [1558, 15], [1573, 4], [1586, 9], [1595, 6], [1601, 6], [1607, 15], [1622, 15], [1646, 9], [1655, 6], [1661, 6], [1667, 15], [1682, 15], [1697, 15], [1712, 15], [1728, 15], [1793, 15], [1808, 8]];
G.extractHeader=items=>{
 // Alcuni PDF F24 scrivono ogni carattere del CF in una casella PDF separata.
 // Le coordinate di PDF.js possono essere spostate rispetto a quelle del PDF: 
 // ricomponiamo le 11/16 caselle individuando la riga, senza usare altri codici.
 const all=items.filter(t=>t&&String(t.str||'').trim()&&Number.isFinite(t.x)&&Number.isFinite(t.y));
 const norm=t=>String(t.str||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 const groups=[];
 for(const t of all.filter(t=>t.x>=105&&t.x<=395&&t.y>=85&&t.y<=155).sort((a,b)=>a.y-b.y||a.x-b.x)){
   let g=groups.find(g=>g.page===t.page&&Math.abs(g.y-t.y)<4);
   if(!g){g={page:t.page,y:t.y,tokens:[]};groups.push(g);}
   g.tokens.push(t);
 }
 const candidates=[];
 for(const g of groups){
   const tokens=g.tokens.sort((a,b)=>a.x-b.x);
   // Il campo CF si trova nella parte alta della pagina, prima del nome azienda.
   // Escludiamo le etichette: sono a sinistra della prima casella.
   let cells=tokens.filter(t=>t.x>=110&&t.x<=350&&/^[A-Z0-9\s]+$/i.test(t.str));
   let joined=cells.map(norm).join('');
   if(/^\d{11}$/.test(joined)||/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(joined))candidates.push({cf:joined,y:g.y,score:Math.abs(g.y-106)});
   // Un PDF può contenere più campi sulla stessa riga. Proviamo solo i primi
   // 11 o 16 caratteri realmente in celle contigue.
   for(const count of [11,16]){
     const small=cells.filter(t=>norm(t).length===1);
     for(let i=0;i+count<=small.length;i++){
       const slice=small.slice(i,i+count);
       const gaps=slice.slice(1).map((t,j)=>t.x-slice[j].x);
       if(!gaps.length||gaps.some(v=>v<4||v>32))continue;
       const cf=slice.map(norm).join('');
       if(/^\d{11}$/.test(cf)||/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(cf))candidates.push({cf,y:g.y,score:Math.abs(g.y-106)+i*2});
     }
   }
 }
 candidates.sort((a,b)=>a.score-b.score);
 const cf=candidates.length?candidates[0].cf:'';
 const same=(minY,maxY,minX,maxX)=>all.filter(t=>t.y>=minY&&t.y<=maxY&&t.x>=minX&&t.x<=maxX).sort((a,b)=>a.x-b.x);
 // Nominativo e saldo: riconoscimento attuale, mantenuto invariato.
 const nameCandidates=[];
 for(const g of groups){
   if(g.y<115||g.y>160)continue;
   const txt=g.tokens.filter(t=>t.x>=108&&t.x<=395).sort((a,b)=>a.x-b.x).map(t=>t.str).join(' ').trim();
   if(/\b(SRL|S\.R\.L\.?|SPA|S\.P\.A\.?)\b/i.test(txt)) nameCandidates.push({txt,score:Math.abs(g.y-128)});
 }
 nameCandidates.sort((a,b)=>a.score-b.score);
 const name=nameCandidates.length?nameCandidates[0].txt:'';
 const foot=same(694,745,520,595);
 const total=getMoney(foot,520,595);
 return {cf,name:/(SRL|S\.R\.L|SPA|S\.P\.A)/i.test(name)?name:'',balance:total>0?mny(total):''};
};
/* Estrazione del domicilio fiscale dal rigo anagrafico del PDF F24 digitale.
   Il rigo e' individuato dalla dicitura DOMICILIO FISCALE, poi ricomposto
   usando coordinate relative alle intestazioni comune / prov. / indirizzo. */
G.extractDomicile=items=>{
 // Ricompone il rigo del DOMICILIO FISCALE anche quando la dicitura
 // 'DOMICILIO' e 'FISCALE' sono token separati e sfalsati dalle caselle.
 const a=items.filter(t=>t&&t.page===1&&String(t.str||'').trim()&&Number.isFinite(t.x)&&Number.isFinite(t.y));
 const norm=t=>String(t.str||'').trim().toUpperCase().replace(/\s+/g,' ');
 let anchors=a.filter(t=>/DOMICILIO/i.test(t.str));
 if(!anchors.length) anchors=a.filter(t=>/^FISCALE$/i.test(norm(t))&&t.x<160);
 const candidates=[];
 for(const anchor of anchors){
   // La riga delle caselle appare da 0 a 4 pt piu' in alto/basso della label.
   // Sopra il rigo ci sono le intestazioni; sotto il codice fiscale coobbligato.
   const near=a.filter(t=>Math.abs(t.y-anchor.y)<=9&&t.x>105).sort((x,y)=>x.x-y.x);
   const city=near.filter(t=>t.x>=105&&t.x<315).map(t=>t.str.trim()).join(' ').replace(/\s+/g,' ').trim();
   const provTokens=near.filter(t=>t.x>=315&&t.x<363).map(t=>norm(t).replace(/[^A-Z]/g,''));
   const province=provTokens.join('').slice(0,2);
   const address=near.filter(t=>t.x>=363).map(t=>t.str.trim()).join(' ').replace(/\s+/g,' ').trim();
   const score=(city?2:0)+(province.length===2?2:0)+(address?3:0)-Math.abs(anchor.y-181)/40;
   if(city && /^[A-Z]{2}$/.test(province) && address) candidates.push({city,province,address,score});
 }
 candidates.sort((a,b)=>b.score-a.score);
 return candidates.length?{...candidates[0],cap:''}:{city:'',province:'',address:'',cap:''};
};

const createV=(rows,cf,date)=>{
 let v=fresh('V');for(let [pos,len] of NUM_META){if(pos+len<=1898)set(v,pos,len,'0','NU');}
 set(v,2,16,cf);set(v,18,8,'1','NU');set(v,90,1,'A');
 const config={
 'Erario':{limit:6,base:105,stride:58,debOff:28,credOff:43,total:[453,468,483,484]},
 'INPS':{limit:4,base:499,stride:67,debOff:37,credOff:52,total:[767,782,797,798]},
 'Regioni':{limit:4,base:813,stride:44,debOff:14,credOff:29,total:[989,1004,1019,1020]},
 'IMU / locali':{limit:4,base:1053,stride:68,debOff:38,credOff:53,total:[1325,1340,1355,1356]},
 'INAIL':{limit:3,base:1371,stride:52,debOff:22,credOff:37,total:[1527,1542,1557,1558]},
 'Altri enti':{limit:2,base:1577,stride:60,debOff:30,credOff:45,total:[1697,1712,1727,1728]}
 };
 let fullDebit=0,fullCredit=0;
 for(const [section,c] of Object.entries(config)){
 const r=rows.filter(x=>x.section===section);
 if(r.length>c.limit)throw Error(`${section}: massimo ${c.limit} righe per modello F24 ordinario`);
 let totD=0,totC=0;
 for(let i=0;i<r.length;i++){
   let x=r[i],pos=c.base+i*c.stride, d=cents(x.debit), cr=cents(x.credit);
   if(!Number.isInteger(d)||!Number.isInteger(cr)||d<0||cr<0||d&&cr)throw Error(`Importi non validi nella sezione ${section}, riga ${i+1}`);
   if(!d&&!cr)throw Error(`Riga senza importi nella sezione ${section}`);
   totD+=d;totC+=cr;
   if(section==='Erario'){
     set(v,pos,4,x.code);set(v,pos+4,16,'');set(v,pos+20,4,x.ref||'');set(v,pos+24,4,x.year||'0','NU');
   }else if(section==='INPS'){
     let [sede,matricola]=(x.extra||'').split('|');
     if(!/^\d{4}$/.test(sede||'')||!matricola)throw Error(`INPS riga ${i+1}: sede o matricola mancanti (campo dettagli)`);
     let period=String(x.year||'').replace(/[^\d]/g,'');
     if(period.length!==6)throw Error(`INPS riga ${i+1}: periodo iniziale deve avere MMAAAA`);
     set(v,pos,4,sede,'NU');set(v,pos+4,4,x.code);set(v,pos+8,17,matricola);set(v,pos+25,6,period,'NU');
   }else if(section==='Regioni'){
     const [reg,rate]=(x.ref||'').split('|');if(!/^\d{1,2}$/.test(reg||''))throw Error(`Regioni riga ${i+1}: codice regione mancante`);
     set(v,pos,2,reg,'NU');set(v,pos+2,4,x.code);set(v,pos+6,4,rate||'');set(v,pos+10,4,x.year||'0','NU');
   }else if(section==='IMU / locali'){
     const [comune,rate]=normalizeLocalRef(x.code,x.ref).split('|');if(isCamerale(x.code)?!(/^[A-Z]{2}$/.test(comune||'')):!(/^[A-Z]\d{3}$/.test(comune||'')))throw Error(`Tributi locali riga ${i+1}: ${isCamerale(x.code)?'sigla provincia CCIAA (2 lettere)':'codice catastale comune (4 caratteri)'} non valido`);
     set(v,pos,4,comune);set(v,pos+26,4,x.code);set(v,pos+30,4,rate||'');set(v,pos+34,4,x.year||'0','NU');
   }else throw Error(`${section}: generazione non ancora supportata per questa sezione`);
   set(v,pos+c.debOff,15,String(d),'NU');set(v,pos+c.credOff,15,String(cr),'NU');
 }
 if(r.length){set(v,c.total[0],15,String(totD),'NU');set(v,c.total[1],15,String(totC),'NU');set(v,c.total[2],1,totD>=totC?'P':'N');set(v,c.total[3],15,String(Math.abs(totD-totC)),'NU');}
 fullDebit+=totD;fullCredit+=totC;
 }
 if(!rows.length)throw Error('Nessuna riga di pagamento');
 if(fullDebit<fullCredit)throw Error('Saldo finale negativo');
 set(v,1793,15,String(fullDebit-fullCredit),'NU');set(v,1808,8,date.compact,'NU');
 return {record:v.join(''),balance:fullDebit-fullCredit};
};
/* Fornitura F24A0 del contribuente: nessun modello o anagrafica intermediario richiesti.
   Si tratta di fornitura completa A/M/V/Z e NON di un file di trasmissione autenticato.
   La compatibilità del profilo contribuente richiede collaudo nel gestionale di destinazione. */
G.generateStandard=(args)=>{
 // Il PDF F24 non include il CAP. 00000 è un riempimento tecnico per la sola prova di importazione; non è un CAP reale.

 const {rows,cf,name,city,province,address,date}=args;
 const fiscal=String(cf||'').trim().toUpperCase();
 if(!/^\d{11}$/.test(fiscal))throw Error('Per questa versione è richiesto un codice fiscale di società di 11 cifre');
 const clean=x=>String(x||'').trim().toUpperCase();
 const company=clean(name),town=clean(city),prov=clean(province),street=clean(address),postal="00000";
 if(!company||!town||!/^[A-Z]{2}$/.test(prov)||!street){
   throw Error('Compila denominazione, comune, provincia e indirizzo del contribuente');
 }
 const d=romanDate(date);
 const v=createV(rows,fiscal,d);
 let A=fresh('A');
 set(A,16,5,'F24A0');
 set(A,21,2,'14'); // Soggetto non persona fisica
 set(A,23,16,fiscal);
 set(A,216,60,company);
 set(A,276,40,town);set(A,316,2,prov);set(A,318,35,street);set(A,353,5,postal,'NU');
 set(A,358,40,town);set(A,398,2,prov);set(A,400,35,street);set(A,435,5,postal,'NU');
 set(A,522,3,'1','NU');set(A,525,3,'1','NU');
 let M=fresh('M');
 set(M,2,16,fiscal);set(M,18,8,'1','NU');
 set(M,91,1,'E');set(M,92,1,'0','NU');set(M,93,1,'0','NU');
 set(M,288,40,town);set(M,328,2,prov);set(M,330,5,postal,'NU');set(M,335,35,street);
 set(M,518,55,company);
 set(M,1869,4,'EURO');set(M,1873,15,mny(v.balance/100));set(M,1888,10,d.display);
 let Z=fresh('Z');set(Z,16,9,'1','NU');set(Z,25,9,'1','NU');
 const output=[A.join(''),M.join(''),v.record,Z.join('')].join('\r\n')+'\r\n';
 const raw=G.encode(output);
 if(raw.length!==7600)throw Error('Dimensione errata della fornitura: '+raw.length+' byte');
 const reread=G.readF24A0(raw);
 if(reread[1].slice(1,17).trim()!==fiscal||reread[2].slice(1,17).trim()!==fiscal)throw Error('Incoerenza anagrafica M/V');
 const total=CENTS_TEST(v.balance);
 return raw;
};
const CENTS_TEST=v=>{if(!Number.isInteger(v)||v<0)throw Error('Saldo non valido');return v;};

/* Visualizzatore locale di forniture F24A0 esistenti: NON genera
   copie del modello ministeriale, ma un prospetto leggibile e stampabile. */
G.decodeF24A0=bytes=>{
 const records=G.readF24A0(bytes), m=records[1], all=[];
 const f=(r,p,len)=>r.slice(p-1,p-1+len).trim();
 const number=(r,p)=>{const s=f(r,p,15);return /^\d+$/.test(s)?Number(s)/100:0;};
 const specs=[
 {name:'Erario',base:105,stride:58,count:6,doff:28,coff:43},
 {name:'INPS',base:499,stride:67,count:4,doff:37,coff:52},
 {name:'Regioni',base:813,stride:44,count:4,doff:14,coff:29},
 {name:'IMU / locali',base:1053,stride:68,count:4,doff:38,coff:53},
 {name:'INAIL',base:1371,stride:52,count:3,doff:22,coff:37},
 {name:'Altri enti',base:1577,stride:60,count:2,doff:30,coff:45}
 ];
 for(const v of records.slice(2,-1)){
  const rows=[];
  for(const spec of specs){for(let i=0;i<spec.count;i++){
   const p=spec.base+i*spec.stride;
   const deb=number(v,p+spec.doff),cr=number(v,p+spec.coff);
   if(!deb&&!cr)continue;
   let code='',ref='',year='',extra='';
   if(spec.name==='Erario'){code=f(v,p,4);ref=f(v,p+20,4);year=f(v,p+24,4);}
   if(spec.name==='INPS'){code=f(v,p+4,4);ref=f(v,p+8,17);year=f(v,p+25,6);extra=f(v,p,4)+'|'+ref;}
   if(spec.name==='Regioni'){code=f(v,p+2,4);ref=joinRef(f(v,p,2),f(v,p+6,4));year=f(v,p+10,4);}
   if(spec.name==='IMU / locali'){code=f(v,p+26,4);ref=normalizeLocalRef(code,joinRef(f(v,p,4),f(v,p+30,4)));year=f(v,p+34,4);}
   if(spec.name==='INAIL'){code=f(v,p+36,6);ref=f(v,p,5);year=f(v,p+10,6);}
   if(spec.name==='Altri enti'){code=f(v,p+4,9);ref=f(v,p,4);year=f(v,p+13,6);}
   rows.push({section:spec.name,code,ref,year,extra,debit:mny(deb),credit:mny(cr)});
  }}
  const compact=f(v,1808,8),iso=/^\d{8}$/.test(compact)?compact.slice(4,8)+'-'+compact.slice(2,4)+'-'+compact.slice(0,2):'';
  const deb=rows.reduce((n,r)=>n+parse(r.debit),0),cr=rows.reduce((n,r)=>n+parse(r.credit),0);
  all.push({cf:f(v,2,16),date:iso,rows,debit:deb,credit:cr,balance:deb-cr});
 }
 return {company:f(m,518,55),cf:f(m,2,16),city:f(m,288,40),province:f(m,328,2),address:f(m,335,35),deleghe:all};
};
G.generateForDatev=G.generateStandard;
G.generate=(args)=>{
 const {sender,rows,cf,name,city,province,address,cap,iban,date,declared,profile,accountHolderCf}=args;
 if(!profile)throw Error('Carica il profilo intermediario da un file F24A0 valido');
 const old=G.readF24A0(profile), A=old[0];
 const supplierCf=A.slice(22,38).trim();if(!validCF(supplierCf))throw Error('Codice fiscale del fornitore nel profilo non riconosciuto');
 if(!validCF(cf))throw Error('Codice fiscale del contribuente non valido come lunghezza');
 if(!name||!city||!/^[A-Z]{2}$/.test(province)||!/^[0-9]{5}$/.test(cap)||!address)throw Error('Compila denominazione, comune, provincia, CAP e indirizzo');
 if(!/^IT[0-9A-Z]{25}$/.test(String(iban||'').toUpperCase()))throw Error('IBAN italiano di 27 caratteri obbligatorio');
 if(String(accountHolderCf||'').trim().toUpperCase()!==cf)throw Error('Il codice fiscale dell’intestatario IBAN deve coincidere con il contribuente in questa versione');
 const d=romanDate(date),v=createV(rows,cf,d);
 // Il saldo del PDF originale è soltanto un riferimento storico: il contribuente può
 // aggiungere ulteriori tributi o crediti in compensazione dopo l'importazione.
 // La quadratura viene verificata sui totali delle righe correnti nel record V.
 let M=fresh('M');set(M,2,16,cf);set(M,18,8,'1','NU');set(M,91,1,'E');set(M,92,1,'0','NU');set(M,93,1,'0','NU');
 set(M,288,40,city);set(M,328,2,province);set(M,330,5,cap,'NU');set(M,335,35,address);
 if(cf.length===11){set(M,518,55,name);set(M,482,8,'0','NU');}else throw Error('Per ora è supportato il contribuente società (codice fiscale di 11 caratteri)');
 set(M,1741,27,iban);set(M,1768,2,'14');set(M,1770,16,cf);
 set(M,1869,4,'EURO');let amount=mny(v.balance/100);set(M,1873,15,amount);set(M,1888,10,d.display);
 let Z=fresh('Z');set(Z,16,9,'1','NU');set(Z,25,9,'1','NU');
 // A header: reuse sender's authenticated identifiers only; never use other taxpayers from template.
 const output=[A,M.join(''),v.record,Z.join('')].join('\r\n')+'\r\n';
 const raw=G.encode(output);
 if(raw.length!==7600)throw Error(`Dimensione file errata: ${raw.length} byte`);
 G.readF24A0(raw);
 return raw;
};
})();