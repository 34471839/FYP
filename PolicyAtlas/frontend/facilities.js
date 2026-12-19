import {REGIONS} from './data.js';
import {allocate} from './population.js';
export function facilities(c){
  const residents=REGIONS.flatMap(r=>r.ages).reduce((a,b)=>a+b,0);
  const scaled=key=>{
    const weights=REGIONS.map(r=>r[key]);
    return allocate(weights,Math.round(weights.reduce((a,b)=>a+b,0)*c.population/residents));
  };
  const pb=scaled('publicBeds'),pv=scaled('privateBeds');
  // Fractional capacities are apportioned across the affected states, including purchases.
  function rounded(values){return allocate(values,Math.round(values.reduce((a,b)=>a+b,0)));}
  const affected=REGIONS.map(r=>c.state==='All states'||c.state===r.name);
  // Apply a regional change to already apportioned baseline pools. Re-rounding
  // raw national shares after a local intervention could remove another state's slot.
  const adjustPublic=counts=>rounded(counts.map((v,i)=>affected[i]?v*(1+c.capacity/100):v));
  const policyBeds=adjustPublic(pb);
  const reserve=rounded(pv.map(v=>v*c.purchase/100));
  const visits=key=>rounded(REGIONS.map(r=>r[key]*c.population/residents*0.45));
  const publicSlots=adjustPublic(visits('publicBeds')),privateSlots=visits('privateBeds');
  const pool=(cap,sector,ip)=>({cap,sector,ip,busy:0,q:[],head:0,m:ip?(sector===0?4.2:3.2):0.085});
  return REGIONS.map((r,i)=>[[pool(publicSlots[i],0,0),pool(privateSlots[i],1,0)],[pool(policyBeds[i],0,1),pool(pv[i]-reserve[i],1,1),pool(reserve[i],2,1)]]);
}
export function price(a,pool,c){
  const privateCare=pool.sector===1,contract=pool.sector===2;
  const bill=privateCare?(a.ip?1800:85):(a.ip?45:3);
  const insurance=privateCare&&a.insured?bill*c.insurance/100:0;
  const eligible=c.eligibility==='Universal'||a.group===0||(c.eligibility==='B40 + M40'&&a.group===1);
  const subsidy=eligible?Math.min(c.subsidy,bill-insurance):0;
  return {oop:bill-insurance-subsidy,insurance,subsidy,contract};
}
export function choose(a,pools,c,p){
  const budget=Math.max(1,p.alpha*a.resources),friction=1+p.beta*(1-REGIONS[a.s].urban);
  let best=null;
  for(const pool of pools){
    if(!pool.cap)continue;
    const pay=price(a,pool,c),adjusted=pay.oop*friction;
    if(adjusted>budget)continue;
    const wait=Math.max(0,pool.q.length-pool.head+pool.busy+1-pool.cap)*pool.m/pool.cap;
    const score=p.wc*adjusted/budget+(1-p.wc)*wait/p.tau;
    if(!best||score<best.score||(score===best.score&&(pay.oop<best.pay.oop||(pay.oop===best.pay.oop&&wait<best.wait))))best={pool,pay,score,wait};
  }return best;
}
