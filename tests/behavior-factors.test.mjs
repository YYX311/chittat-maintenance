import test from "node:test";
import assert from "node:assert/strict";
import {behaviorFactors, behaviorSensitivity, signalSummary, effortContrast} from "../lib/v1/behavior-factors.ts";
import {observe} from "../lib/v1/lab-data.ts";
import {sections, sectionFor, views, viewUrl} from "../src/features/research-workbench/views.ts";

const group = (shown,extra={}) => Array.from({length:5},(_,i)=>({
  workerCluster:i%2+1, eligible:true,promptShown:shown,returned:i%2,
  effort:5,fatigue:4,validationBlocks:2,refillCount:0,
  taskSeqToday:4,itemCount:2,flagCount:1,late:false,...extra,
}));
test("four observed criteria on fixed scales with separate outcomes, changing weights and overlap",()=>{
  const rows=[...group(false),...group(true,{effort:1,fatigue:1,validationBlocks:0})];
  const {groups}=behaviorFactors({rows});
  assert.deepEqual(groups.map(g=>g.burden),[50,0]);
  assert.deepEqual(groups[0].parts,[20,0,15,15]);
  assert.deepEqual(groups.map(g=>g.overlap),[5,5]);
  assert.equal(behaviorFactors({rows:group(false,{refillCount:12,fatigue:7,effort:9})}).groups[0].burden,100);
  assert.deepEqual(behaviorFactors({rows:rows.map(r=>({...r,returned:1-r.returned}))}).groups,groups);
  for(const [profile,value] of [["experience",10],["interaction",35]]){
    const {groups}=behaviorFactors({rows:[...group(false,{effort:1,fatigue:1}),...group(true,{taskSeqToday:3})]},profile);
    assert.equal(groups[0].burden,value);
    assert.equal(groups[0].overlap,0);
  }
});
test("exposure and measurement gates keep missing, sparse, and unpaired observations distinct",()=>{
  const rows=[...group(null), ...group(true,{eligible:false}), ...group(true,{workerCluster:1}),
    ...group(false).slice(0,4), ...[ {effort:null},{effort:10},{fatigue:0},{fatigue:8},{refillCount:null},
      {validationBlocks:-1},{returned:null}].map(p=>group(false,p)[0])];
  const data=behaviorFactors({rows});
  assert.equal(data.unknownExposure,5);
  assert.deepEqual(data.groups.map(g=>[g.eligible,g.n,g.burden,g.raw]),[[11,4,null,null],[5,5,null,null]]);
  assert.deepEqual(signalSummary(rows,"refillCount").values,[25,0,0,0]);
  assert.equal(signalSummary([],"effort").mean,null);
  assert.equal(signalSummary(rows,"postPromptEdits").valid,0);
});
test("sensitivity varies only weights and preserves the independent first-review outcome",()=>{
  const unshown=group(false);
  const sample={rows:[...unshown,...group(true,{refillCount:1,effort:1,fatigue:1}),...group(null)]};
  const result=behaviorSensitivity(sample);
  assert.equal(result.stability,"reversal");
  assert.deepEqual(result.profiles.map(p=>[p.profile,p.delta]),[
    ["balanced",-10],["interaction",20],["experience",-30],
  ]);
  for(const {delta,...p} of result.profiles) {
    assert.deepEqual(p,behaviorFactors(sample,p.profile));
    assert.equal(p.unknownExposure,5);
  }
  assert.deepEqual(behaviorSensitivity({rows:sample.rows.map(r=>({...r,returned:1-r.returned}))}),result);
  for(const [effort,expected] of [[5,"tie"],[4,"lower"],[6,"higher"]])
    assert.equal(behaviorSensitivity({rows:[...unshown,...group(true,{effort})]}).stability,expected);
});
test("sensitivity rejects non-worker aliases and does not interpret unmatched groups",()=>{
  const invalid=[null,undefined,0,-1,1.5,"unknown",Infinity].map(workerCluster=>group(false,{workerCluster})[0]);
  const sparse=behaviorSensitivity({rows:[...group(false,{workerCluster:1}),...invalid,...group(true)]});
  assert.equal(sparse.stability,"insufficient");
  for(const {groups,delta} of sparse.profiles){
    assert.equal(groups[0].workers,1);
    assert.equal(groups[0].missing,invalid.length);
    assert.equal(groups[0].burden,null);
    assert.equal(delta,null);
  }
  const disjoint=behaviorSensitivity({rows:[...group(false),...group(true,{effort:9,taskSeqToday:5})]});
  assert.equal(disjoint.stability,"no-overlap");
  assert.equal(disjoint.profiles[0].delta,15);
  assert.equal(behaviorSensitivity({rows:[]}).stability,"insufficient");
});
test("display-precision ties are distinct from reversals and weak one-way differences",()=>{
  function onePointDifference(perGroup){
    const rows=[true,false].flatMap(shown=>Array.from({length:perGroup},(_,i)=>group(shown)[i%5]));
    rows[0].effort+=1;
    return behaviorSensitivity({rows});
  }
  assert.equal(onePointDifference(101).stability,"tie");
  const mixed=onePointDifference(50);
  assert.equal(mixed.stability,"mixed");
  assert.ok(mixed.profiles.every(p=>p.delta>0)); // Raw values retained for replication.
});
test("self-report contrast requires measured actions and keeps non-response in denominators",()=>{
  const rows=[...group(true), ...group(false,{validationBlocks:0,effort:2}),...group(false,{effort:null}),...group(true,{validationBlocks:null})];
  assert.deepEqual(effortContrast(rows,"validationBlocks"),[
    {present:false,total:5,n:5,mean:2},{present:true,total:10,n:5,mean:5}]);
  assert.equal(effortContrast(rows,"refillCount")[1].mean,null);
  assert.equal(effortContrast(rows,"effort"),null);
  assert.equal(signalSummary(group(false,{fieldsCorrected:3}),"fieldsCorrected").valid,3);
});
test("only the same observed node after display can establish zero edits, and an unknown decision cannot mean passed",()=>{
  const event=(name,s,node="n")=>({name,at:"2026-10-01T01:00:0"+s+"Z",node});
  const r={consent:true,reviewed_consent:true,sent:event("",6).at,result:"confirm",
    nodes:[{id:"n",at:event("",1).at,flags:1,triggered:true}],
    logs:[event("form.step_leave",2),event("check.shown",3),event("form.step_leave",4,"other")]};
  const {rows,flow}=observe([r,{...r,logs:[...r.logs,event("check.confirmed",5)]},{...r,result:"unrecognized"}]);
  assert.deepEqual(rows.map(row=>row.postPromptEdits),[null,0]);
  assert.equal(flow.excluded,1);
});
test("every view and legacy deep link has a single parent, including setup outside the three step navigation",()=>{
  const all=Object.values(sections).flat();
  assert.deepEqual([...all].sort((a,b)=>a-b),views.map((_,i)=>i));
  assert.equal(new Set(all.map(viewUrl)).size,all.length);
  for(const i of all)assert.ok(sections[sectionFor(i)].includes(i));
  assert.equal(viewUrl(7),"/research?tab=analysis&view=statistics");
  assert.equal(sectionFor(8),"analysis");
  assert.equal(sectionFor(17),"reports");
});
