(() => {
'use strict';
const $=id=>document.getElementById(id);
const groups={
 diff:[['c2-1','1) Verso clienti'],['c2-2','2) Verso imprese controllate'],['c2-3','3) Verso imprese collegate'],['c2-4','4) Verso controllanti'],['c2-5','5) Verso imprese sottoposte al controllo delle controllanti'],['c2-5bis','5-bis) Crediti tributari'],['c2-5ter','5-ter) Imposte anticipate'],['c2-5quater','5-quater) Verso altri'],['c3-6','6) Altri titoli — C.III Attività finanziarie non immobilizzate']],
 cash:[['c4-1','1) Depositi bancari e postali'],['c4-2','2) Assegni'],['c4-3','3) Denaro e valori in cassa']],
 debt:[['d1','1) Obbligazioni'],['d2','2) Obbligazioni convertibili'],['d3','3) Debiti verso soci per finanziamento'],['d4','4) Debiti verso banche'],['d5','5) Debiti verso altri finanziatori'],['d6','6) Acconti'],['d7','7) Debiti verso fornitori'],['d8','8) Debiti rappresentati da titoli di credito'],['d9','9) Debiti verso imprese controllate'],['d10','10) Debiti verso imprese collegate'],['d11','11) Debiti verso imprese controllanti'],['d11bis','11-bis) Debiti verso imprese sottoposte al controllo delle controllanti'],['d12','12) Debiti tributari'],['d13','13) Debiti verso istituti di previdenza e sicurezza sociale'],['d14','14) Altri debiti']]
};
const eur=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',useGrouping:true});
const nfmt=new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:true});
const valfmt=new Intl.NumberFormat('it-IT',{minimumFractionDigits:2,maximumFractionDigits:4});
const form=$('rdg-form');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function parse(value){
 let s=String(value??'').trim().replace(/[\s€]/g,'');if(!s)return 0;
 let norm=s;
 if(s.includes(','))norm=s.replace(/\./g,'').replace(',','.');
 else if((s.match(/\./g)||[]).length>1||/^\d{1,3}(\.\d{3})+$/.test(s))norm=s.replace(/\./g,'');
 if(!/^\d+(\.\d+)?$/.test(norm))throw Error('Inserisci importi non negativi, con la virgola per i decimali.');
 const n=Number(norm);if(!Number.isFinite(n)||n>1e13)throw Error('Importo non valido.');return n;
}
function item(label,id,group){
 const lab=document.createElement('label');lab.className='rdg-line-item';
 const t=document.createElement('span');t.textContent=label;
 const inp=document.createElement('input');inp.type='text';inp.className='rdg-number';inp.inputMode='decimal';inp.autocomplete='off';inp.value='0,00';inp.dataset.key=id;inp.dataset.group=group;inp.setAttribute('aria-label',label+' in euro');
 lab.append(t,inp);return lab;
}
for(const [g,id] of [['diff','rdg-c6-diff'],['cash','rdg-c6-cash'],['debt','rdg-c6-debt']])groups[g].forEach(([key,label])=>$(id).appendChild(item(label,key,g)));
function sum(group){return [...document.querySelectorAll('[data-group="'+group+'"]')].reduce((s,i)=>s+parse(i.value),0)}
function refresh(){try{['diff','cash','debt'].forEach(g=>$('rdg-total-'+g).textContent=eur.format(sum(g)))}catch{}}
function invalidate(){$('rdg-result').hidden=true;$('rdg-print').disabled=true;}
function mode(){const p6=$('rdg-tipo').value==='6';$('rdg-section-6').hidden=!p6;$('rdg-section-7').hidden=p6;const infra=$('rdg-base').value==='infrannuale';$('rdg-mesi-wrap').hidden=!infra;$('rdg-opzione-label').hidden=!infra;$('rdg-ultimo-wrap').hidden=!(infra&&$('rdg-annual-choice').value==='ultimo');$('rdg-produzione-label').firstChild.textContent=p6?'Valore della produzione rettificato (€)':'Totale ricavi e proventi (€)';invalidate();}
['rdg-tipo','rdg-base','rdg-annual-choice'].forEach(id=>$(id).addEventListener('change',mode));
form.addEventListener('input',e=>{if(e.target.classList.contains('rdg-number'))refresh();invalidate();});
form.addEventListener('change',invalidate);
form.addEventListener('focusout',e=>{if(e.target.classList.contains('rdg-number')){try{e.target.value=nfmt.format(parse(e.target.value));refresh()}catch{}}});
function rows(group){return groups[group].map(([id,label])=>[label,parse(document.querySelector('[data-key="'+id+'"]').value)]);}
function htmlRows(items){return items.map(([name,v])=>`<tr><td>${esc(name)}</td><td>${eur.format(v)}</td></tr>`).join('')}
function table(title,g){return `<div class="rdg-print-table"><h3>${esc(title)}</h3><table><tbody>${htmlRows(rows(g))}<tr class="rdg-total-row"><th>Totale</th><th>${eur.format(sum(g))}</th></tr></tbody></table></div>`}
function eligibility(liq,alpha,debtTotal){
 const qualifies=liq<1;
 let status=qualifies?'Indice di liquidità inferiore a 1 — requisito economico documentato':'Indice di liquidità pari o superiore a 1 — requisito documentato non soddisfatto';
 let detail=qualifies?'In base all’indicatore di liquidità risulta documentata la difficoltà temporanea. L’istanza e il numero di rate restano soggetti alla verifica dell’AdER.':'L’indice non documenta la difficoltà temporanea richiesta per la rateizzazione documentata. Non equivale a un divieto assoluto di rateizzazione.';
 if(!qualifies&&debtTotal<=120000)detail+=' Per richieste fino a € 120.000 può restare applicabile la rateizzazione a semplice richiesta (fino a 84 rate per domande presentate nel 2025–2026), ricorrendone le condizioni.';
 const bands=[[1,12],[2,24],[4,36],[6,48],[10,60],[55,72],[65,84],[80,96],[90,108],[Infinity,120]];
 const theoretical=bands.find(([limit])=>alpha<=limit)?.[1]??120;
 let rateNote='Indice Alfa: '+valfmt.format(alpha)+'% — fascia teorica fino a '+theoretical+' rate secondo le tabelle del D.M. 27/12/2024; il numero concretamente concedibile dipende da soglie, salvaguardie e verifiche dell’AdER.';
 if(debtTotal<=120000&&theoretical<84)rateNote+=' Per importi fino a € 120.000 opera la salvaguardia di 84 rate (richieste 2025–2026).';
 return {qualifies,status,detail,rateNote};
}
function calc(){if(!form.reportValidity())return;try{
 const data=new FormData(form),from=data.get('periodo_da'),to=data.get('periodo_a');if(from>to)throw Error('La data iniziale deve precedere o coincidere con quella finale.');
 const diff=sum('diff'),cash=sum('cash'),debt=sum('debt');
 const requested=sum('alfa-request'),existing=sum('alfa-existing'),debtTotal=requested+existing;
 let prod=parse($('rdg-produzione').value),infra=$('rdg-base').value==='infrannuale';
 let note='Valori riferiti all’esercizio annuale.';
 if(infra){const months=Number($('rdg-mesi').value);if(!Number.isInteger(months)||months<1||months>11)throw Error('Indica un numero di mesi da 1 a 11.');if($('rdg-annual-choice').value==='ultimo'){prod=parse($('rdg-ultimo').value);note='Denominatore Alfa riferito all’ultimo esercizio chiuso.'}else{prod=prod/months*12;note='Denominatore Alfa annualizzato dal dato infrannuale: valore / '+months+' × 12.'}}
 if(debt<=0)throw Error('Il passivo corrente deve essere maggiore di zero.');
 if(prod<=0)throw Error('La produzione o i ricavi devono essere maggiori di zero.');
 if(debtTotal<=0)throw Error('Indica un debito complessivo maggiore di zero.');
 const liq=(diff+cash)/debt,alpha=debtTotal/prod*100;if(!Number.isFinite(liq)||!Number.isFinite(alpha))throw Error('Impossibile determinare gli indici.');
 const outcome=eligibility(liq,alpha,debtTotal);
 const period=from.split('-').reverse().join('/')+' – '+to.split('-').reverse().join('/');
 const type=$('rdg-tipo').value==='6'?'Pagina 6 — Bilancio civilistico':'Pagina 7 — Altri soggetti';
 const meta=`<p><strong>Impresa:</strong> ${esc(data.get('azienda'))} · <strong>CF/P.IVA:</strong> ${esc(data.get('cf'))}</p><p><strong>Referente:</strong> ${esc(data.get('referente'))} · <strong>Qualifica:</strong> ${esc(data.get('qualifica'))}</p><p><strong>Sede:</strong> ${esc(data.get('sede'))} · <strong>Periodo:</strong> ${esc(period)}</p><p><strong>Prospetto:</strong> ${esc(type)}</p>`;
 $('rdg-print-head').innerHTML=meta;$('rdg-liquidity').textContent=valfmt.format(liq);$('rdg-alpha').textContent=valfmt.format(alpha)+'%';
 $('rdg-outcome').className='rdg-outcome '+(outcome.qualifies?'rdg-positive':'rdg-negative');$('rdg-outcome').innerHTML=`<strong>${esc(outcome.status)}</strong><p>${esc(outcome.detail)}</p><p>${esc(outcome.rateNote)}</p>`;
 $('rdg-detail-note').textContent='Totali: liquidità differita '+eur.format(diff)+'; corrente '+eur.format(cash)+'; passivo corrente '+eur.format(debt)+'. '+note;
 $('rdg-p1-meta').innerHTML=meta;$('rdg-p1-liq').textContent=valfmt.format(liq);$('rdg-p1-alfa').textContent=valfmt.format(alpha)+'%';
 $('rdg-p1-esito').className='rdg-p1-esito '+(outcome.qualifies?'rdg-positive':'rdg-negative');$('rdg-p1-esito').innerHTML=`<strong>${esc(outcome.status)}</strong><p>${esc(outcome.detail)}</p><p>${esc(outcome.rateNote)}</p>`;
 $('rdg-p2-tables').innerHTML=`<div>${table('Liquidità differita', 'diff')}${table('Liquidità corrente','cash')}</div><div>${table('Passivo corrente','debt')}</div>`;
 $('rdg-p3-formula').innerHTML=`<div class="rdg-formula"><h3>Indice di liquidità</h3><p>(Liquidità differita + Liquidità corrente) / Passivo corrente</p><p>(${eur.format(diff)} + ${eur.format(cash)}) / ${eur.format(debt)}</p><strong>${valfmt.format(liq)}</strong></div><div class="rdg-formula"><h3>Indice Alfa</h3><p>Debito complessivo / Valore produzione rettificata o ricavi × 100</p><p>(${eur.format(requested)} + ${eur.format(existing)}) / ${eur.format(prod)} × 100</p><strong>${valfmt.format(alpha)}%</strong></div><table class="rdg-formula-totals"><tbody>${htmlRows([['Liquidità differita',diff],['Liquidità corrente',cash],['Passivo corrente',debt],['Debito della nuova domanda',requested],['Debito residuo in dilazione',existing],['Debito complessivo',debtTotal],['Valore della produzione / ricavi annualizzati',prod]])}</tbody></table><p>${esc(note)}</p>`;
 $('rdg-error').hidden=true;$('rdg-result').hidden=false;$('rdg-print').disabled=false;$('rdg-result').scrollIntoView({behavior:'smooth',block:'start'});
 }catch(e){$('rdg-error').textContent=e.message;$('rdg-error').hidden=false;invalidate();}}
$('rdg-calc').addEventListener('click',calc);
$('rdg-print').addEventListener('click',()=>{if(!$('rdg-result').hidden)window.print()});
form.addEventListener('reset',()=>setTimeout(()=>{mode();refresh();$('rdg-error').hidden=true},0));
refresh();mode();
})();
