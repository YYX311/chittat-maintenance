import type {ResearchOverviewV1Response} from "../../api/v1/types";
import {priorities} from "./field-priority";

type Report = NonNullable<ResearchOverviewV1Response["dataHealth"]["dailyEffort"]>;
const minDays = 5;

function ranks(values:number[]) {
  const sorted = [...values].sort((a,b)=>a-b);
  return values.map(x=>1+(sorted.indexOf(x)+sorted.lastIndexOf(x))/2);
}

// Spearman's rho over calendar days with equal day weights and averaged ties.
// The display threshold is not a significance test. Constant series have no rho.
function correlation(x:number[],y:number[]) {
  if(x.length<minDays)return null;
  const center=(x.length+1)/2;
  const a=ranks(x).map(v=>v-center), b=ranks(y).map(v=>v-center);
  const dot=(l:number[],r:number[])=>l.reduce((s,v,i)=>s+v*r[i],0);
  const scale=Math.sqrt(dot(a,a)*dot(b,b));
  return scale?dot(a,b)/scale:null;
}

export function effortByDay(report:Report) {
  const observations=report.days.filter(d=>d.n>=3 && d.mean>=1 && d.mean<=5);
  const paired=observations.filter(d=>d.reviewed>0);
  const profiles=priorities.map(p=>{
    const score=(d:Report["days"][number])=>(d.returned*p.returned+d.correctedOrders*p.corrected)/d.reviewed;
    const rho=correlation(paired.map(score),paired.map(d=>d.mean));
    return {...p,rho,days:observations.map(d=>({...d,score:d.reviewed?score(d):null}))};
  });
  const signs=new Set(profiles.map(p=>p.rho===null?null:Math.sign(Math.round(p.rho*100)/100)));
  const direction=paired.length<minDays?"sparse":signs.has(null)?"constant":
    signs.size>1?"sensitive":signs.has(1)?"positive":signs.has(-1)?"negative":"flat";
  return {profiles,direction,n:paired.length,minDays,visible:observations.reduce((s,d)=>s+d.n,0)} as const;
}

export function effortCsv(report:Report) {
  const result=effortByDay(report);
  const rows=[
    ["method","submission_day_hkt","ratings_n","effort_mean_1_5","reviewed_n","returns_n","corrected_orders_n",
     "profile","return_weight_pct","correction_weight_pct","score_0_100","paired_days","spearman_rho","sensitivity"],
    ...result.profiles.flatMap(p=>p.days.map(d=>["handoff-day-v1",d.day,d.n,d.mean,d.reviewed,d.returned,d.correctedOrders,
      p.id,p.returned,p.corrected,d.score,result.n,p.rho,result.direction]))
  ];
  return "\ufeff"+rows.map(r=>r.join(",")).join("\r\n")+"\r\n";
}
