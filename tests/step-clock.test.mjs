import test from "node:test";
import assert from "node:assert/strict";
import {createStepClock} from "../src/features/research-events/stepClock.ts";
import {createStepLeaveEvent} from "../src/features/research-events/telemetryCollector.ts";
import {workflowExamples} from "../src/features/research-events/workflowExamples.ts";
import {parseResearchTelemetryBodyV1} from "../lib/v1/schemas.ts";

test("editable-step time is disjoint through pauses, background, checkpoint and return",()=>{
  const clock=createStepClock(0,true);
  clock.interact(20000);
  clock.visibility(110000,false);
  assert.deepEqual(clock.drain(110000),{active:50000,idle:60000,hidden:0});
  clock.visibility(710000,true);
  clock.interact(725000);
  assert.deepEqual(clock.drain(730000),{active:5000,idle:15000,hidden:600000});
  assert.deepEqual(clock.drain(780000),{active:25000,idle:25000,hidden:0});
  assert.equal(clock.drain(780000),null);
});
test("pure idle samples are accepted only with paired gap durations",()=>{
  const sample=createStepLeaveEvent("44444444-5555-4666-8777-888899990000","worker-basic",0,{gaps:{idle:50000,hidden:0}});
  const parse=evt=>parseResearchTelemetryBodyV1({studyId:"service-handover",events:[evt]});
  assert.equal(parse(sample).events[0].activeDurationMs,0);
  assert.throws(()=>parse({...sample,hiddenDurationMs:undefined}));
  assert.throws(()=>parse({...sample,idleDurationMs:-1}));
  assert.throws(()=>parse({...sample,eventName:"net.offline",stepKey:null,activeDurationMs:null}));
});
test("training sets exclude tests, pending decisions, old clocks, names, quotes and future labels",()=>{
  const ep={caseAlias:"CASE-A",workerAlias:"SECRET",submissionRound:1,isLateShift:false,returned:false,reviewOutcome:"confirm",timingMethod:"split30s",fillActiveMinutes:2};
  const data={datasheet:{excludeTest:true},episodesPayload:[ep,{...ep,reviewOutcome:null},{...ep,timingMethod:"legacy"},{...ep,reviewOutcome:"withdraw"}]};
  assert.deepEqual(workflowExamples(data),[{group:"CASE-A",input:{submissionRound:1,isLateShift:false,fillActiveMinutes:2},target:"confirm"}]);
  assert.deepEqual(workflowExamples({...data,datasheet:{excludeTest:false}}),[]);
  const correction={caseAlias:"CASE-A",fieldKey:"model",reasonCode:"typoCleanup",humanVerifiedTheme:"missing",officeFinalRedacted:"SECRET"};
  assert.deepEqual(workflowExamples({datasheet:data.datasheet,correctionTriplesPayload:[correction,{...correction,humanVerifiedTheme:null}]}),[{group:"CASE-A",input:{fieldKey:"model",reasonCode:"typoCleanup"},target:"missing"}]);
  const event=(type,objectId="CASE-A")=>({type,relationships:[{objectId,qualifier:"subject"}]});
  assert.deepEqual(workflowExamples({datasheet:data.datasheet,ocel2Payload:{events:[event("case.submitted"),event("telemetry.form.stepLeave"),event("case.returned","CASE-B"),event("case.confirmed")]}}),[{group:"CASE-A",input:{previous:"case.submitted"},target:"case.confirmed"}]);
});
