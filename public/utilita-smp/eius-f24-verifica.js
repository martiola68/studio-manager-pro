/* e-IUS – interfaccia del convertitore PDF F24 a tracciato F24A0. */
(()=>{'use strict';
const C=window.F24Core,$=id=>document.getElementById(id);if(!C)throw Error('F24Core non disponibile');
let rows=[],pdfText='',pdfObjectURL=null,reverseData=null;
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','>':'&gt;'}[c]));
const formats=['Erario','INPS','Regioni','IMU / locali','INAIL','Altri enti'];
const stages=[...document.querySelectorAll('.f24-tab')];
const stage=name=>{stages.forEach(b=>{let a=b.dataset.stage===name;b.classList.toggle('active',a);b.setAttribute('aria-selected',String(a));});document.querySelectorAll('[data-screen]').forEach(x=>x.hidden=x.dataset.screen!==name);};
stages.forEach(x=>x.onclick=()=>stage(x.dataset.stage));
$('f24-go-review').onclick=()=>stage('review');$('f24-go-pdf').onclick=()=>stage('pdf');$('f24-go-tele').onclick=()=>{check();stage('tele')};$('f24-back-review').onclick=()=>stage('review');
const blank=()=>({section:'Erario',code:'',ref:'',year:'',extra:'',debit:'0,00',credit:'0,00'});
function render(){ $('f24-rows').innerHTML=rows.map((r,i)=>`<tr data-row="${i}"><td><select data-k="section">${formats.map(s=>`<option value="${h(s)}" ${r.section===s?'selected':''}>${h(s)}</option>`).join('')}</select></td><td><input data-k="code" value="${h(r.code)}"></td><td><input data-k="ref" value="${h(r.ref)}" title="Erario: rateazione; Regioni: regione|rateazione; IMU: codice comune; CCIAA: sigla provincia (es. VT)"></td><td><input data-k="year" value="${h(r.year)}"></td><td><input data-k="extra" value="${h(r.extra||'')}" title="INPS: sede|matricola"></td><td><input data-k="debit" class="f24-money" inputmode="decimal" value="${h(r.debit)}"></td><td><input data-k="credit" class="f24-money" inputmode="decimal" value="${h(r.credit)}"></td><td><button class="f24-btn secondary" type="button" data-delete="${i}">×</button></td></tr>`).join('');}
function sync(){rows=[...$('f24-rows').querySelectorAll('tr')].map(tr=>Object.fromEntries([...tr.querySelectorAll('[data-k]')].map(e=>[e.dataset.k,e.value])));}
$('f24-add').onclick=()=>{sync();rows.push(blank());render()};
$('f24-rows').addEventListener('click',e=>{let b=e.target.closest('button[data-delete]');if(!b)return;sync();rows.splice(Number(b.dataset.delete),1);render()});
$('f24-rows').addEventListener('focusout',e=>{if(e.target.classList.contains('f24-money'))e.target.value=C.money(C.parse(e.target.value));});
function check(){
 sync();
 const deb=rows.reduce((sum,r)=>sum+C.parse(r.debit),0);
 const cr=rows.reduce((sum,r)=>sum+C.parse(r.credit),0);
 const balance=deb-cr;
 const declared=$('f24-declared').value.trim();
 const diff=declared?Math.round((balance-C.parse(declared))*100):0;
 const validAmounts=rows.every(r=>{
   const d=C.parse(r.debit),c=C.parse(r.credit);
   return Number.isFinite(d)&&Number.isFinite(c)&&d>=0&&c>=0&&!(d>0&&c>0)&&(d>0||c>0);
 });
 const valid=rows.length>0&&Number.isFinite(balance)&&balance>=-0.001&&validAmounts;
 const bySection=rows.reduce((acc,r)=>{acc[r.section]=(acc[r.section]||0)+1;return acc;},{});
 const maxRows={'Erario':6,'INPS':4,'Regioni':4,'IMU / locali':4,'INAIL':3,'Altri enti':2};
 const overs=Object.entries(bySection).filter(([section,count])=>count>(maxRows[section]||0)).map(([section,count])=>`${section}: ${count}/${maxRows[section]||0}`);
 const allowed=valid&&!overs.length;
 const messages=[`Righe: ${rows.length} · Debiti: ${C.money(deb)} € · Crediti: ${C.money(cr)} € · Saldo attuale: ${C.money(balance)} €`];
 if(!declared)messages.push('Saldo PDF originale non disponibile: controlla il modello prima della generazione.');
 else if(diff!==0)messages.push(`ATTENZIONE: il saldo attuale differisce dal PDF originale di ${C.money(diff/100)} €. Verifica se mancano righe o importi; se la differenza deriva da modifiche volontarie, controlla il nuovo saldo.`);
 else messages.push('Saldo coincidente con il PDF originale.');
 if(overs.length)messages.push('ERRORE BLOCCANTE: troppe righe per il singolo F24 ordinario: '+overs.join(', ')+'.');
 if(!valid)messages.push('ERRORE BLOCCANTE: righe mancanti, importi non validi o saldo finale negativo.');
 $('f24-check-result').textContent=messages.join(' ');
 $('f24-check-result').classList.toggle('err',!allowed);
 return allowed;
}
$('f24-check').onclick=check;
$('f24-download').onclick=()=>{check();let data=[['Sezione','Codice','Riferimento','Periodo','Dettagli','Debito','Credito'],...rows.map(r=>[r.section,r.code,r.ref,r.year,r.extra,r.debit,r.credit])];let csv='\ufeff'+data.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');download(new Blob([csv],{type:'text/csv;charset=utf-8'}),'f24-righe.csv');};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('f24-pdf').onchange=async e=>{let file=e.target.files?.[0];if(!file)return;const s=$('f24-pdf-status');s.textContent='Lettura PDF...';if(pdfObjectURL)URL.revokeObjectURL(pdfObjectURL);pdfObjectURL=URL.createObjectURL(file);$('f24-original-preview').src=pdfObjectURL;$('f24-show-original').disabled=false;$('f24-preview-wrap').hidden=true;s.classList.remove('err');$('f24-go-review').disabled=true;
 try{if(!window.pdfjsLib)throw Error('PDF.js non disponibile');let doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise,items=[],txt=[];
 for(let i=1;i<=doc.numPages;i++){let p=await doc.getPage(i),tc=await p.getTextContent({normalizeWhitespace:true});for(let t of tc.items){if(!t.str||!t.str.trim())continue;items.push({str:t.str.trim(),x:t.transform[4],y:p.view[3]-t.transform[5]-7,page:i});txt.push(t.str.trim());}}
 if(items.length<10)throw Error('PDF privo di testo digitale sufficiente');
 rows=C.parseGeometry(items);pdfText=txt.join(' ');render();
 const date=C.extractPaymentDate(items,pdfText);$('f24-date').value=date;
 let hd=C.extractHeader(items);$('f24-cf').value=hd.cf||'';$('f24-name').value=hd.name||'';$('f24-declared').value=hd.balance||'';check();
 const domicile=C.extractDomicile(items);$('f24-city').value=domicile.city||'';$('f24-prov').value=domicile.province||'';$('f24-address').value=domicile.address||'';

 s.textContent=`PDF letto: ${doc.numPages} pagine, ${items.length} frammenti di testo; ${rows.length} righe individuate. Data versamento: ${date||'NON RICONOSCIUTA (verifica e inserisci manualmente)'}. Domicilio rilevato: ${domicile.city||'NON RICONOSCIUTO'} / ${domicile.province||'—'} / ${domicile.address||'NON RICONOSCIUTO'}. ${rows.length?'Controlla tutti i campi prima di procedere.':'Layout non riconosciuto: usa aggiunta manuale delle righe.'}`;
 $('f24-go-review').disabled=false;
 }catch(err){s.textContent='Errore: '+err.message;s.classList.add('err');}
};
$('f24-generate').onclick=()=>{const s=$('f24-generation-result');s.classList.remove('err');try{sync();if(!check())throw Error('Dati contabili non validi: verifica importi, sezioni e numero massimo di righe');let data=C.generateStandard({rows,cf:$('f24-cf').value.trim().toUpperCase(),name:$('f24-name').value.trim(),date:$('f24-date').value,declared:$('f24-declared').value,city:$('f24-city').value.trim(),province:$('f24-prov').value.trim().toUpperCase(),address:$('f24-address').value.trim()});
 const filename='F24A0_IMPORT_GESTIONALE_'+$('f24-date').value.replace(/-/g,'')+'.txt';download(new Blob([data],{type:'text/plain;charset=us-ascii'}),filename);s.textContent=`File ${filename} generato: ${data.length} byte, 4 record A/M/V/Z. Fornitura di prova da importare nel gestionale. Il CAP è valorizzato con un riempimento tecnico perché non presente nel PDF. Non trasmettere direttamente.`;
 }catch(err){s.textContent='Generazione bloccata: '+err.message;s.classList.add('err');}};

$('f24-show-original').onclick=()=>{$('f24-preview-wrap').hidden=!$('f24-preview-wrap').hidden;};
const rr=$('f24-reverse-file'), rs=$('f24-reverse-status'), select=$('f24-reverse-delega'), printable=$('f24-reverse-print'), target=$('f24-reverse-model');
rr.onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
   const bytes=new Uint8Array(await file.arrayBuffer());
   reverseData=C.decodeF24A0(bytes);
   select.innerHTML=reverseData.deleghe.map((d,i)=>`<option value="${i}">Delega ${i+1} · ${h(d.cf)} · ${h(d.date||'data n.d.')} · € ${h(C.money(d.balance))}</option>`).join('');
   select.disabled=false;printable.disabled=false;
   rs.textContent=`Fornitura F24A0 riconosciuta: ${reverseData.deleghe.length} deleghe; contribuente ${reverseData.cf||'non indicato'}. Verifica sempre l'originale.`;
   rs.classList.remove('err');showDelega();
 }catch(err){reverseData=null;target.innerHTML='';select.disabled=true;printable.disabled=true;rs.textContent='Errore apertura F24A0: '+err.message;rs.classList.add('err');}
};
function showDelega(){if(!reverseData)return;const d=reverseData.deleghe[Number(select.value)||0];if(!d)return;
 const tr=(r)=>`<tr><td>${h(r.code)}</td><td>${h(r.ref)}</td><td>${h(r.year)}</td><td class="amount">${h(r.debit)}</td><td class="amount">${h(r.credit)}</td></tr>`;
 const sections=[...new Set(d.rows.map(r=>r.section))];
 target.innerHTML=`<header><div><h3>Modello F24 — prospetto ricostruito</h3><div>Fornitura F24A0 · ${h(d.date||'data non disponibile')}</div></div><strong>Studio Manager Pro</strong></header>
 <div><b>Codice fiscale:</b> ${h(d.cf)} · <b>Denominazione:</b> ${h(reverseData.company||'—')}</div>
 <div><b>Domicilio fiscale:</b> ${h([reverseData.address,reverseData.city,reverseData.province].filter(Boolean).join(', ')||'—')}</div>
 ${sections.map(s=>`<h4>SEZIONE ${h(s.toUpperCase())}</h4><table><thead><tr><th>Tributo / causale</th><th>Riferimento</th><th>Anno / periodo</th><th>Debito (€)</th><th>Credito (€)</th></tr></thead><tbody>${d.rows.filter(r=>r.section===s).map(tr).join('')}</tbody></table>`).join('')}
 <div class="balance">Totale debiti € ${h(C.money(d.debit))} · Crediti € ${h(C.money(d.credit))} · Saldo € ${h(C.money(d.balance))}</div>
 <p style="font-size:11px;color:#5a7282">Prospetto leggibile ricostruito dal file telematico: non è una riproduzione ministeriale certificata. Controllare i dati sul modello originale.</p>`;
}
select.onchange=showDelega;
printable.onclick=()=>{document.body.classList.add('f24-print-model');const cleanup=()=>{document.body.classList.remove('f24-print-model');window.removeEventListener('afterprint',cleanup)};window.addEventListener('afterprint',cleanup);window.print();};
})();