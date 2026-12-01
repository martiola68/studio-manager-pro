import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const core={window:{},TextDecoder,Uint8Array};
vm.runInNewContext(fs.readFileSync('public/utilita-smp/eius-f24-core.js','utf8'),core);
const C=core.window.F24Core;
assert.equal(C.normalizeLocalRef('3850','VT|'),'VT');
assert.equal(C.normalizeLocalRef('3918','H501|0101'),'H501|0101');
assert.equal(C.extractPaymentDate([], 'Data versamento: 20/11/2026'),'2026-11-20');
assert.equal(C.extractPaymentDate([], 'Scadenza 31/02/2026'),'');
assert.equal(C.extractPaymentDate([], 'Data di nascita 12/03/1980'),'');
assert.equal(C.extractPaymentDate([{str:'DATA VERSAMENTO',x:10,y:720,page:1},{str:'2',x:30,y:728,page:1},{str:'0',x:40,y:728,page:1},{str:'1',x:50,y:728,page:1},{str:'1',x:60,y:728,page:1},{str:'2',x:70,y:728,page:1},{str:'0',x:80,y:728,page:1},{str:'2',x:90,y:728,page:1},{str:'6',x:100,y:728,page:1}]),'2026-11-20');
const els={ab_received:{value:'',addEventListener(){}},ab_days:{value:'60',addEventListener(){}},ab_first:{value:''},'ut-result':{innerHTML:'',scrollIntoView(){}}};
const form={dataset:{mode:'avviso'},addEventListener(){}};
const context={document:{querySelector:s=>s==='#ut-form'?form:els['ut-result'],getElementById:id=>els[id],querySelectorAll:()=>[]},setTimeout,Date,Intl};
let src=fs.readFileSync('public/utilita-smp/eius-utilita.js','utf8').replace(/\}\)\(\);\s*$/,'globalThis.test={calcFirst,shiftDue,localISO,ratePlan,calcInterestStart};})();');
vm.runInNewContext(src,context);
const T=context.test;
for(const [received,days,expected] of [['2026-09-13','60','2026-11-12'],['2026-09-15','60','2026-11-16'],['2026-06-05','60','2026-08-20'],['2028-06-10','60','2028-08-21'],['2026-11-07','60','2027-01-07'],['2027-03-29','7','2027-04-05']]){
 els.ab_received.value=received;els.ab_days.value=days;T.calcFirst();assert.equal(els.ab_first.value,expected,received+' + '+days);
}
assert.equal(T.localISO(T.shiftDue(new Date(2027,2,29,12))),'2027-03-30'); // Pasquetta
console.log('✓ Utilità SMP: riferimenti CCIAA, date PDF e calendario fiscale');

els.ab_elaborated={value:'2026-09-11'};els.ab_intereststart={value:''};
assert.equal(T.localISO(T.calcInterestStart()),'2026-11-01');
const plan=T.ratePlan(5259.59,20,.035,new Date(2026,10,12,12),new Date(2026,10,1,12));
assert.equal(plan[0].principalCents,26316);
assert.deepEqual(Array.from(plan.slice(1),r=>r.interestCents),[303,535,767,996,1226,1458,1689,1919,2146,2378,2610,2839,3066,3298,3530,3760,3987,4219,4451]);
assert.deepEqual(Array.from(plan,r=>T.localISO(r.due)),['2026-11-12','2027-03-01','2027-05-31','2027-08-31','2027-11-30','2028-02-29','2028-05-31','2028-08-31','2028-11-30','2029-02-28','2029-05-31','2029-08-31','2029-11-30','2030-02-28','2030-05-31','2030-09-02','2030-12-02','2031-02-28','2031-06-03','2031-09-01']);
assert.equal(plan.reduce((s,r)=>s+r.principalCents,0),525959);
console.log('✓ Avviso bonario: 20 rate, date, capitale e tutti gli interessi coincidono con il prospetto di riferimento');
