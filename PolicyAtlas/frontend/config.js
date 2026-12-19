import {REGIONS} from './data.js';
export const VERSION='1.0.0';
export const BASE={subsidy:0,eligibility:'B40',insurance:50,capacity:0,state:'All states',purchase:0};
export const DEFAULT={...BASE,population:10000,days:365,seed:1001};
export const LIMITS={population:[1000,20000], days:[14,730],seed:[1,2147483500],subsidy:[0,500],insurance:[0,100],capacity:[-100,200],purchase:[0,100]};
export const ASSUMPTIONS={wc:0.48,protection:[0.20,0.48,0.76],alpha:0.10,beta:0.50,tau:7,weight:10};
export function validate(c){
  for(const [k,[lo,hi]] of Object.entries(LIMITS)){
    if(!Number.isInteger(c[k])||c[k]<lo||c[k]>hi) throw new Error(k+' must be a whole number between '+lo+' and '+hi+'.');
  }
  if(!['B40','B40 + M40','Universal'].includes(c.eligibility))throw new Error('Choose a valid eligibility group.');
  if(c.state!=='All states'&&!REGIONS.some(r=>r.name===c.state))throw new Error('Choose a Malaysian state or territory.');
  return c;
}
export const METRICS={
 access:['Healthcare access','%'], wait:['Mean waiting time','days'],util:['Bed utilisation','%'],gini:['Access Gini','index'],
 unmet:['Outstanding unmet need','%'], qaly:['Total QALYs','QALYs'],cost:['Healthcare resource cost','RM'],
 gov:['Government expenditure','RM'],insurer:['Insurance payments','RM'],oop:['Out-of-pocket payments','RM'],
 slotUtil:['Outpatient slot utilisation','%'],needs:['Episodes arising','episodes'],started:['Episodes starting care','episodes'],completed:['Treatments completed','episodes'],recovered:['Self-recovered episodes','episodes'],queued:['Still queued','episodes'],deferred:['Still deferred','episodes'],outstandingWait:['Mean age of queued requests','days'],noNeed:['Citizens without need','citizens']
};
