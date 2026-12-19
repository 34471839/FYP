import {REGIONS} from './data.js';
import {validate,ASSUMPTIONS} from './config.js';
import {draw,population} from './population.js';
import {Calendar} from './calendar.js';
import {facilities,choose} from './facilities.js';

const WELL=1,UTILITY={well:WELL,queued:0.70,deferred:0.60,care:0.80};
const outcomes=()=>({needs:0,started:0,privateIn:0,publicIn:0,privateOut:0,publicOut:0,wait:0});
const ratio=(a,b,f=1)=>b?a/b*f:null;
export function accessGini(agents){
  const values=[];for(const a of agents)if(a.episode)values.push(a.starts/a.episode);
  values.sort((a,b)=>a-b);
  let sum=0,weighted=0;for(let i=0;i<values.length;i++){sum+=values[i];weighted+=(2*i+1-values.length)*values[i];}
  return ratio(weighted,values.length*sum);
}
export function run(config,seed=config.seed,params={},onFrame=null){
  const c=validate(config),p={...ASSUMPTIONS,...params},agents=population(c.population,seed,p),pools=facilities(c),calendar=new Calendar();
  const regions=REGIONS.map(r=>({name:r.name,...outcomes()})),sector=Array.from({length:3},outcomes);
  const all=pools.flat(2);
  const beds=all.filter(x=>x.ip).reduce((s,x)=>s+x.cap,0),slots=all.filter(x=>!x.ip).reduce((s,x)=>s+x.cap,0);
  let needs=0,started=0,complete=0,recovered=0,wait=0,gov=0,insurer=0,oop=0,variable=0;
  let time=0,utility=c.population,utilityDays=0,bedDays=0,slotDays=0,busyBeds=0,busySlots=0;
  const history=[];
  function advance(t){const dt=t-time;utilityDays+=utility*dt;bedDays+=busyBeds*dt;slotDays+=busySlots*dt;time=t;}
  function change(a,state){utility+=UTILITY[state]-UTILITY[a.state];a.state=state;a.since=time;}
  function random(a,stream,attempt=0){return draw(seed,a.id,a.episode,stream,attempt);}
  function nextNeed(a){
    const prob=[0.0060,0.0070,0.014][a.age]*(a.risk?1.85:1);
    calendar.add(time+Math.log(random(a,3))/Math.log1p(-prob),1,a);
  }
  function start(a,pool){
    if(a.state!=='queued'||pool.busy>=pool.cap)throw Error('Invalid admission');
    const delay=time-a.since,reg=regions[a.s],inc=sector[a.group];
    wait+=delay;started++;a.starts++;
    const careType=(pool.sector===0?'public':'private')+(a.ip?'In':'Out');
    for(const stratum of [reg,inc]){stratum.started++;stratum[careType]++;stratum.wait+=delay;}
    a.lastAny[a.ip]=time;if(pool.sector!==0)a.lastPrivate[a.ip]=time;
    const baseCost=(pool.sector===0?115:155)*(a.ip?p.weight:1);
    const pay=a.pay;
    // Variable service costs include all providers. Financing is a separate ledger.
    variable+=baseCost;oop+=pay.oop;insurer+=pay.insurance;
    gov+=pool.sector===1?pay.subsidy:Math.max(0,baseCost-pay.oop);
    change(a,'care');pool.busy++;if(pool.ip)busyBeds++;else busySlots++;
    calendar.add(time+pool.m*(-Math.log(random(a,6))),0,a,pool);
  }
  function decide(a){
    const choice=choose(a,pools[a.s][a.ip],c,p);
    if(!choice){
      change(a,'deferred');a.attempt++;
      calendar.add(time+1+3*random(a,7,a.attempt),2,a);return;
    }
    a.pay=choice.pay;change(a,'queued');
    if(choice.pool.busy<choice.pool.cap)start(a,choice.pool);
    else choice.pool.q.push(a);
  }
  function handle({k,a,pool}){
    if(k===0){
      if(a.state!=='care'||pool.busy<1)throw Error('Invalid release');
      pool.busy--;if(pool.ip)busyBeds--;else busySlots--;complete++;change(a,'well');nextNeed(a);
      if(pool.head<pool.q.length){const next=pool.q[pool.head++];start(next,pool);}
      if(pool.head>512&&pool.head*2>pool.q.length){pool.q=pool.q.slice(pool.head);pool.head=0;}
    }else if(k===1){
      if(a.state!=='well')throw Error('Overlapping need');
      a.episode++;needs++;regions[a.s].needs++;sector[a.group].needs++;a.attempt=0;
      a.ip=Number(random(a,4)<([0.045,0.065,0.15][a.age]*(a.risk?1.4:1)));decide(a);
    }else if(random(a,8,a.attempt)<(a.ip?0.20:0.55)){
      recovered++;change(a,'well');nextNeed(a);
    }else decide(a);
  }
  for(const a of agents)nextNeed(a);
  const points=Math.min(24,c.days);
  for(let i=1;i<=points;i++){
    const t=c.days*i/points;
    while(calendar.heap.length&&calendar.heap[0].t<t){const e=calendar.pop();advance(e.t);handle(e);}
    advance(t);
    if(onFrame){
      const f={day:t,access:ratio(started,needs,100),util:ratio(bedDays,beds*time,100),gini:accessGini(agents),wait:ratio(wait,started),
        regions:regions.map(r=>({name:r.name,needs:r.needs,started:r.started,access:ratio(r.started,r.needs,100)}))};
      history.push({day:t,access:f.access,util:f.util,gini:f.gini,wait:f.wait});onFrame(f);
    }
  }
  const survey=Array.from({length:3},()=>({privateIn:0,anyIn:0,privateOut:0,anyOut:0}));
  let queued=0,deferred=0,remainingWait=0,noNeed=0;
  for(const a of agents){
    if(!a.episode)noNeed++;
    if(a.state==='queued'){queued++;remainingWait+=time-a.since;}
    else if(a.state==='deferred')deferred++;
    for(const ip of [0,1]){
      const end=ip?'In':'Out',cut=time-(ip?365:14);
      if(a.lastAny[ip]>=cut)survey[a.surveyGroup]['any'+end]++;
      if(a.lastPrivate[ip]>=cut)survey[a.surveyGroup]['private'+end]++;
    }
  }
  if(needs!==started+recovered+queued+deferred||started!==complete+busyBeds+busySlots)throw Error('Episode accounting failed');
  const fixed=all.reduce((s,x)=>s+x.cap*c.days*(x.ip?40:12),0);
  const publicFixed=all.filter(x=>x.sector!==1).reduce((s,x)=>s+x.cap*c.days*(x.ip?40:12),0);
  const metrics={access:ratio(started,needs,100),wait:ratio(wait,started),util:ratio(bedDays,beds*c.days,100),slotUtil:ratio(slotDays,slots*c.days,100),
    gini:accessGini(agents),unmet:ratio(queued+deferred,needs,100),qaly:utilityDays/365,cost:variable+fixed,gov:gov+publicFixed,insurer,oop,needs,started,completed:complete,recovered,queued,deferred,outstandingWait:ratio(remainingWait,queued),noNeed};
  return {metrics,regions:regions.map(r=>({...r,access:ratio(r.started,r.needs,100)})),sector,survey,history,capacity:{beds,slots}};
}
