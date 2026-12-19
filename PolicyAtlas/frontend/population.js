import {REGIONS} from './data.js';
import {SURVEY_BANDS} from './survey-bands.js';
// Counter-based draws keep population and episode streams paired when policies diverge.
export function draw(seed,id,episode,stream,attempt=0){
  let x=(seed ^ Math.imul(id+1,0x9e3779b1) ^ Math.imul(episode+1,0x85ebca77) ^ Math.imul(stream+1,0xc2b2ae3d) ^ Math.imul(attempt+1,0x27d4eb2d))>>>0;
  x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
  return (((x^(x>>>16))>>>0)+0.5)/4294967296;
}
export function allocate(weights,total){
  const sum=weights.reduce((s,n)=>s+n,0);
  if(!sum)return weights.map(()=>0);
  const exact=weights.map(w=>total*w/sum),counts=exact.map(Math.floor);
  const order=exact.map((x,i)=>[x-counts[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
  for(let i=0,left=total-counts.reduce((s,n)=>s+n,0);i<left;i++)counts[order[i][1]]++;
  return counts;
}
export function population(n,seed,p){
  const cells=allocate(REGIONS.flatMap(r=>r.ages),n), agents=[];
  REGIONS.forEach((r,s)=>{
    const ages=cells.slice(s*3,s*3+3),count=ages.reduce((a,b)=>a+b,0);
    const deciles=allocate(Array(10).fill(1),count).flatMap((m,i)=>Array(m).fill(i));
    for(let i=count-1;i>0;i--){
      const j=Math.floor(draw(seed,i,s,20)*(i+1));[deciles[i],deciles[j]]=[deciles[j],deciles[i]];
    }
    const mean=r.deciles.reduce((a,b)=>a+b,0)/10;
    const [surveyM40,surveyT20]=SURVEY_BANDS[r.name];
    let local=0;
    ages.forEach((amount,age)=>{
      for(let k=0;k<amount;k++){
        const id=agents.length,income=r.deciles[deciles[local++]],group=income<5860?0:income<12680?1:2;
        const surveyGroup=income<surveyM40?0:income<surveyT20?1:2;
        const risk=draw(seed,id,0,1)<[0.12,0.22,0.52][age];
        agents.push({id,s,age,risk,group,surveyGroup,resources:income*r.perCapita/mean,insured:draw(seed,id,0,2)<p.protection[group],
          state:'well',since:0,episode:0,starts:0,attempt:0,lastAny:[-Infinity,-Infinity],lastPrivate:[-Infinity,-Infinity]});
      }
    });
  });return agents;
}
