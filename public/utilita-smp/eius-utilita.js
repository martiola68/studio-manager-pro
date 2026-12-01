(()=>{'use strict';
const f=document.querySelector('#ut-form'),out=document.querySelector('#ut-result');
if(!f||!out)return;
const $=id=>document.getElementById(id);
const parseMoney=v=>{let s=String(v??'').trim(); if(!s) return 0; s=s.replace(/\s+/g,''); if(s.includes(',')&&s.includes('.')) s=s.replace(/\./g,'').replace(',', '.'); else if(s.includes(',')) s=s.replace(/\./g,'').replace(',', '.'); else s=s.replace(/,/g,''); const n=parseFloat(s); return Number.isFinite(n)?n:0;};
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:true}).format(v):'—';
const eur=v=>Number.isFinite(v)?fmt(v)+' €':'—';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=s=>s?new Date(s+'T12:00:00'):null;
const datefmt=d=>d?new Intl.DateTimeFormat('it-IT').format(d):'—';
const addMonths=(date,months)=>{let d=new Date(date);let day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+months);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return d};
const moneyInputs=()=>Array.from(document.querySelectorAll('input.ut-money,input.rdg-number,[data-money]'));
const n=id=>parseMoney($(id)?.value||0);
const fmtInput=el=>{if(!el) return; const raw=String(el.value??'').trim(); if(raw===''){el.value=''; return;} const v=parseMoney(raw); el.value=fmt(v);};
const bindMoneyFormatting=()=>{moneyInputs().forEach(el=>{if(el.dataset.fmtBound) return; el.dataset.fmtBound='1'; el.addEventListener('blur',()=>{fmtInput(el); if(el.closest('#ut-form')&&f.dataset.mode==='bilancio') computeEbit();}); el.addEventListener('focus',()=>{ if(el.readOnly) return; });});};
const table=(rows,head='Voce')=>'<table><thead><tr><th>'+head+'</th><th>Formula</th><th>Risultato</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td><td>'+esc(r[2])+'</td></tr>').join('')+'</tbody></table>';
const ratio=(a,b,p=false)=>Number.isFinite(a)&&Number.isFinite(b)&&b!==0?fmt(a/b*(p?100:1))+(p?'%':''):'Non calcolabile';
const computeEbit=()=>{if(f.dataset.mode!=='bilancio') return 0; const net=n('bil_net'), oneri=n('bil_interest'), taxes=n('bil_taxes'), financialIncome=n('bil_fin_income'); const ebit=net+oneri+taxes-financialIncome; const outEl=$('bil_ebit'); if(outEl){ outEl.value=fmt(ebit); } return ebit;};
bindMoneyFormatting();
if(f.dataset.mode==='bilancio'){
 ['bil_net','bil_interest','bil_taxes','bil_fin_income'].forEach(id=>$(id)?.addEventListener('input', computeEbit));
 computeEbit();
}
const runCalc=()=>{const mode=f.dataset.mode; let html='';
 if(mode==='iva'){
   const rate=n('iva_rate')/100, a=n('iva_amount');
   if(!Number.isFinite(a)||a<0){out.textContent='Inserisci un importo valido.';return;}
   let base=$('iva_mode').value==='split'?a/(1+rate):a, tax=base*rate, total=base+tax;
   html='<h2>Riepilogo IVA</h2>'+table([['Imponibile','Importo base',eur(base)],['IVA ('+fmt(rate*100)+'%)','Imponibile × aliquota',eur(tax)],['Totale','Imponibile + IVA',eur(total)]])+'<p class="ut-result-note">Risultato indicativo basato esclusivamente sui dati inseriti.</p>';
 } else if(mode==='bilancio'){
   const cash=n('bil_cash'), rec=n('bil_rec'), inv=n('bil_inv'), cur=n('bil_currliab'), debt=n('bil_debt'), equ=n('bil_equity'), invested=n('bil_invested'), rev=n('bil_rev'), net=n('bil_net'), interest=n('bil_interest'), taxes=n('bil_taxes'), finIncome=n('bil_fin_income');
   const ebit=computeEbit();
   html='<h2>Indici di bilancio calcolati</h2>'+table([
      ['ROE','Risultato netto / Patrimonio netto', ratio(net,equ,true)],
      ['ROI','EBIT / Capitale investito', ratio(ebit,invested,true)],
      ['ROS','EBIT / Ricavi', ratio(ebit,rev,true)],
      ['ROD','Oneri finanziari / Capitale di terzi', ratio(interest,debt,true)],
      ['Current ratio','Attività correnti / Passività correnti', ratio(cash+rec+inv,cur,false)],
      ['Quick ratio','(Liquidità immediate + Liquidità differite) / Passività correnti', ratio(cash+rec,cur,false)]
   ], 'Indice')+
   '<div class="ut-ebit-box"><h2>EBIT calcolato automaticamente</h2><p><strong>'+eur(ebit)+'</strong></p><p class="ut-legal">Formula applicata: risultato netto + oneri finanziari + imposte sul reddito − proventi finanziari.</p></div>'+
   '<p class="ut-result-note">Se uno dei denominatori è pari a zero l’indice viene indicato come “Non calcolabile”.</p>';
 } else if(mode==='avviso'){
   let amount=n('ab_total'),cnt=Math.round(parseMoney($('ab_n').value||0)),rate=n('ab_interest')/100,first=dt($('ab_first').value),start=dt($('ab_intereststart').value);
   if(amount<=0||!Number.isInteger(cnt)||cnt<1||cnt>20||!first||!start||rate<0||!Number.isFinite(rate)){out.textContent='Compila importo, numero rate (1–20), scadenza prima rata, decorrenza interessi e tasso.';return;}
   let cents=Math.round(amount*100),q=Math.floor(cents/cnt),rows=[],interests=0;
   for(let i=0;i<cnt;i++){
     let principal=(i===cnt-1?cents-q*(cnt-1):q)/100,due=addMonths(first,3*i),days=Math.max(0,Math.round((due-start)/86400000)),interest=i===0?0:Math.round(principal*rate*days/365*100)/100;interests+=interest;rows.push([String(i+1),datefmt(due),eur(principal),eur(interest),eur(principal+interest)])
   }
   html='<h2>Piano rateale indicativo</h2><p>Importo '+eur(amount)+' · '+cnt+' rate · tasso annuo '+fmt(rate*100)+'%</p><div style="overflow-x:auto"><table><thead><tr>'+['Rata','Scadenza stimata','Quota capitale','Interessi stimati','Totale'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p><strong>Interessi complessivi stimati: '+eur(interests)+' · Totale stimato: '+eur(amount+interests)+'</strong></p><p class="ut-note">Le scadenze trimestrali e gli interessi sono una simulazione; il calendario ufficiale e la decorrenza prevista per il tuo atto possono differire. Non usare questo prospetto come modello F24.</p>';
 }
 out.innerHTML=html; out.scrollIntoView({behavior:'smooth',block:'nearest'});
};
$('calculate')?.addEventListener('click',runCalc);
f.addEventListener('submit',e=>{e.preventDefault();runCalc();});
f.addEventListener('reset',()=>{setTimeout(()=>{ if(f.dataset.mode==='bilancio'){ const e=$('bil_ebit'); if(e) e.value='0,00'; } out.innerHTML=''; bindMoneyFormatting(); }, 0);});
})();