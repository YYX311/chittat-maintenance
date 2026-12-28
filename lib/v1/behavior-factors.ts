import type { Row, Sample } from "./lab-data";

// An explicit value model, not a fitted psychological scale. No person-level score.
const weights = {balanced:[20,20,30,30], experience:[10,10,40,40], interaction:[35,35,15,15]} as const;
export type Profile = keyof typeof weights;
export const isRating = (n:number|null,max:number): n is number =>
  n !== null && Number.isInteger(n) && n >= 1 && n <= max;

const minimum={orders:5,workers:2};
const sufficient=(n:number,workers:number)=>n>=minimum.orders && workers>=minimum.workers;
function aggregate(rows: Row[]) {
  const observed = (n:number|null) => Number.isSafeInteger(n) && n! >= 0;
  // Snapshot aliases start at 1. A missing alias cannot count as a second worker.
  const paired = rows.filter(r=>Number.isSafeInteger(r.workerCluster) && r.workerCluster>0 &&
    observed(r.validationBlocks) && observed(r.refillCount) && isRating(r.effort,9) && isRating(r.fatigue,7) &&
    (r.returned===0 || r.returned===1));
  const n=paired.length;
  const workers=new Set(paired.map(r=>r.workerCluster)).size;
  // Suppress sparse comparisons. This is a display floor, not a power calculation.
  const ready=sufficient(n,workers);
  const fraction=(key:'validationBlocks'|'refillCount')=>paired.filter(r=>r[key]!>0).length/n;
  const mean=(key:'effort'|'fatigue')=>
    paired.reduce((s,r)=>s+r[key]!,0)/n;
  const raw=ready?[fraction('validationBlocks'),fraction('refillCount'),mean('effort'),mean('fatigue')]:null;
  const normalized=raw?[raw[0],raw[1],(raw[2]-1)/8,(raw[3]-1)/6]:null;
  return {eligible:rows.length,n,missing:rows.length-n,workers,raw,normalized,ready,paired};
}
const matchKey=(r:Row)=>[r.taskSeqToday,r.itemCount,r.flagCount,r.late].join("/");
const matchable=(r:Row)=>typeof r.late==="boolean" && [r.taskSeqToday,r.itemCount,r.flagCount].every(Number.isFinite);
function observations(sample: Pick<Sample,"rows">){
  const groups=[false,true].map(shown=>aggregate(sample.rows.filter(r=>
    r.eligible===true && r.promptShown===shown)));
  const keys=groups.map(g=>new Set(g.paired.filter(matchable).map(matchKey)));
  return {
    groups:groups.map(({paired,...g},i)=>({...g,shown:i===1,
      overlap:paired.filter(r=>matchable(r)&&keys[1-i].has(matchKey(r))).length})),
    unknownExposure:sample.rows.filter(r=>r.eligible===true && r.promptShown==null).length,
  };
}

function weighted(data: ReturnType<typeof observations>,profile:Profile){
  return {method:"handoff-burden-v1",profile,weights:weights[profile],
    order:["validation_any_rate","refill_any_rate","effort_1_9","fatigue_1_7"],
    normalization:["identity","identity","(mean-1)/8","(mean-1)/6"],
    minimum,direction:"lower_is_less_burden",
    scope:"eligible_known_exposure_observed_counts_and_both_ratings",
    groups:data.groups.map(({normalized,...g})=>{
      const parts=normalized?.map((v,i)=>v*weights[profile][i])??null;
      return {...g,parts,burden:parts?.reduce((a,b)=>a+b,0)??null};
    }),descriptiveOnly:true,unknownExposure:data.unknownExposure};
}

export function behaviorFactors(sample: Pick<Sample,"rows">,profile:Profile="balanced"){
  return weighted(observations(sample),profile);
}

export const tieThreshold = 0.05;
type Stability = "insufficient"|"no-overlap"|"reversal"|"tie"|"lower"|"higher"|"mixed";

// Compare the same observations under three value assumptions. The threshold is
// half the display precision, not a test of statistical equivalence.
export function behaviorSensitivity(sample: Pick<Sample,"rows">) {
  const data=observations(sample);
  const profiles=(["balanced","interaction","experience"] as const).map(profile=>{
    const result=weighted(data,profile);
    const [without,withPrompt]=result.groups;
    const delta=withPrompt.burden===null || without.burden===null ? null
      : withPrompt.burden-without.burden;
    return {...result,delta};
  });
  function classify():Stability {
    const signs=new Set<number>();
    for(const {delta} of profiles){
      if(delta===null)return "insufficient";
      signs.add(Math.abs(delta)<tieThreshold ? 0 : Math.sign(delta));
    }
    if(data.groups.some(g=>!g.overlap))return "no-overlap";
    if(signs.has(-1) && signs.has(1))return "reversal";
    if(signs.size>1)return "mixed";
    return signs.has(0)?"tie":signs.has(-1)?"lower":"higher";
  }
  return {profiles,stability:classify()};
}

export const signalFields=["validationBlocks","refillCount","postPromptEdits","effort","fatigue","fieldsCorrected"] as const;
export type Signal=(typeof signalFields)[number];
export function signalSummary(rows:Row[],key:Signal) {
  const base=rows.filter(r=>key==="fieldsCorrected"?r.returned===0:
    key==="postPromptEdits"?r.promptShown===true:true);
  const valid=base.filter(r=>key==="effort"?isRating(r[key],9):key==="fatigue"?isRating(r[key],7):
    Number.isSafeInteger(r[key])&&r[key]!>=0);
  const bins=key==="effort"?9:key==="fatigue"?7:4;
  const values=Array<number>(bins).fill(0);
  for(const r of valid) values[Math.min(bins-1,r[key]!-(bins>4?1:0))]++;
  return {valid:valid.length,total:base.length,values,
    count:valid.filter(r=>r[key]!>0).length,
    mean:valid.length?valid.reduce((n,r)=>n+r[key]!,0)/valid.length:null};
}

// Convergent check for observable signals using independent, post-submit effort ratings.
// Keep the denominator available, including orders without a rating.
export function effortContrast(rows:Row[],key:Signal) {
  if(key!=="validationBlocks"&&key!=="refillCount")return null;
  return [false,true].map(present=>{
    const observed=rows.filter(r=>Number.isSafeInteger(r[key]) && r[key]!>=0 && (r[key]!>0)===present);
    const rated=observed.filter(r=>isRating(r.effort,9));
    const n=rated.length;
    const workers=new Set(rated.map(r=>r.workerCluster)).size;
    return {present,total:observed.length,n,mean:sufficient(n,workers)?
      rated.reduce((s,r)=>s+r.effort!,0)/n:null};
  });
}
