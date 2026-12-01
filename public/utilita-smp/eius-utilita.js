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
// Calendario fiscale: date locali a mezzogiorno, senza dipendenze esterne.
const localISO=d=>d&&Number.isFinite(d.getTime())?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):'';
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x;};
const easterMonday=y=>{
 const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),v=h+l-7*m+114;
 return addDays(new Date(y,Math.floor(v/31)-1,v%31+1,12),1);
};
const isHoliday=d=>{
 const md=localISO(d).slice(5);
 const fixed=['01-01','01-06','04-25','05-01','06-02','08-15','11-01','12-08','12-25','12-26'];
 if(d.getFullYear()>=2026)fixed.push('10-04');
 return fixed.includes(md)||localISO(d)===localISO(easterMonday(d.getFullYear()));
};
const shiftDue=d=>{let x=new Date(d);while(true){if(x.getMonth()===7&&x.getDate()<20)x.setDate(20);if(x.getDay()===0||x.getDay()===6||isHoliday(x)){x=addDays(x,1);continue;}return x;}};
const dateDays=(a,b)=>Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
const calcInterestStart=()=>{
 const elaborated=dt($('ab_elaborated')?.value);
 const start=elaborated&&Number.isFinite(elaborated.getTime())?new Date(elaborated.getFullYear(),elaborated.getMonth()+2,1,12):null;
 if($('ab_intereststart'))$('ab_intereststart').value=localISO(start);
 return start;
};
// Scadenze trimestrali: ultimo giorno del terzo mese dopo il mese della prima rata.
const ratePlan=(amount,cnt,rate,first,start)=>{
 const cents=Math.round(amount*100),q=Math.floor(cents/cnt);
 return Array.from({length:cnt},(_,i)=>{
  const principalCents=i===0?cents-q*(cnt-1):q;
  const nominal=i===0?first:new Date(first.getFullYear(),first.getMonth()+3*i+1,0,12);
  const due=i===0?first:shiftDue(nominal);
  const days=Math.max(0,dateDays(start,nominal)+1);
  const interestCents=i===0?0:Math.round(principalCents*rate*days/365);
  return {due,nominal,principalCents,interestCents,totalCents:principalCents+interestCents};
 });
};
const calcFirst=()=>{
 const received=dt($('ab_received')?.value),days=Number($('ab_days')?.value);
 const raw=$('ab_days')?.value;
 const first=received&&Number.isFinite(received.getTime())&&raw!==''&&Number.isInteger(days)&&days>0&&days<=3660?shiftDue(addDays(received,days)):null;
 if($('ab_first'))$('ab_first').value=localISO(first);
 return first;
};
if(f.dataset.mode==='avviso'){
 ['ab_received','ab_days','ab_elaborated'].forEach(id=>$(id)?.addEventListener('input',()=>{calcFirst();calcInterestStart();out.innerHTML='';}));
 calcFirst();calcInterestStart();
}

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
   let amount=n('ab_total'),cnt=Number($('ab_n').value),rate=n('ab_interest')/100,first=calcFirst(),start=calcInterestStart();
   if(amount<=0||!Number.isInteger(cnt)||cnt<1||cnt>20||!first||!start||!Number.isFinite(start.getTime())||rate<0||!Number.isFinite(rate)){out.textContent='Compila importo, numero rate (1–20), data elaborazione, data ricezione, giorni scadenza e tasso.';return;}
   const plan=ratePlan(amount,cnt,rate,first,start),interests=plan.reduce((sum,r)=>sum+r.interestCents,0)/100;
   const code=$('ab_code')?.value||'9001',interestCode=$('ab_interestcode')?.value||'9002';
   const rows=plan.map((r,i)=>[String(i+1),datefmt(r.due),code,eur(r.principalCents/100),i===0?'':interestCode,eur(r.interestCents/100),eur(r.totalCents/100)]);
   html='<h2>Piano rateale indicativo</h2><p>Importo '+eur(amount)+' · '+cnt+' rate · tasso annuo '+fmt(rate*100)+'%</p><div style="overflow-x:auto"><table><thead><tr>'+['Rata','Data scadenza','Cod. tributo capitale','Quota capitale','Cod. tributo interessi','Interessi','Totale'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p><strong>Interessi complessivi stimati: '+eur(interests)+' · Totale stimato: '+eur(amount+interests)+'</strong></p><p class="ut-note">Scadenze successive a fine trimestre; gli interessi sono calcolati sulla scadenza teorica inclusa, come nel prospetto di confronto. Verificare i codici tributo e il piano ufficiale prima del versamento.</p>';
 }
 out.innerHTML=html; out.scrollIntoView({behavior:'smooth',block:'nearest'});
};
$('calculate')?.addEventListener('click',runCalc);
f.addEventListener('submit',e=>{e.preventDefault();runCalc();});
f.addEventListener('reset',()=>{setTimeout(()=>{ if(f.dataset.mode==='bilancio'){ const e=$('bil_ebit'); if(e) e.value='0,00'; } out.innerHTML=''; if(f.dataset.mode==='avviso'){calcFirst();calcInterestStart();} bindMoneyFormatting(); }, 0);});
})();