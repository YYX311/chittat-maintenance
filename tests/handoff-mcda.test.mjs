import test from "node:test";
import assert from "node:assert/strict";
import {fieldPriority,fieldPriorityCsv} from "../src/features/research-workbench/field-priority.ts";
import {effortByDay,effortCsv} from "../src/features/research-workbench/effort-by-day.ts";

const evidence={reviewed:20,returned:8,codedReturns:8,correctedOrders:6,
  fields:[{key:"qty",returned:2,corrected:6},{key:"phone",returned:8,corrected:0}]};

test("one field matrix, exact competition ranks across weights, consistent denominators and no hidden assumptions",()=>{
  const result=fieldPriority(evidence);
  assert.equal(result.status,"changed");
  const [a,b,c]=result.scenarios;
  assert.deepEqual(a.rows.map(r=>[r.rank,r.score]),[[1,20],[1,20]]);
  assert.deepEqual(b.leaders,["phone"]);
  assert.deepEqual(c.leaders,["qty"]);
  assert.equal(c.rows[0].score,25);
  assert.equal(c.rows[0].fromReturn,2.5);
  assert.equal(fieldPriority({...evidence,returned:9}).status,"partial");
  assert.equal(fieldPriority({...evidence,reviewed:0}),null);
  const zero=fieldPriority({reviewed:0,returned:0,codedReturns:0,correctedOrders:0,fields:[]});
  assert.equal(zero.status,"empty");
  assert.deepEqual(zero.scenarios[0].rows,[]);
  const data={dataHealth:{fieldEvidence:evidence},rangeFrom:"2026-12-01",rangeTo:"2026-12-03",computedAt:"2026-12-03T12:00:00Z"};
  assert.equal(fieldPriorityCsv(data).trim().split("\n").length,7);
  assert.equal(fieldPriorityCsv({...data,dataHealth:{fieldEvidence:{...evidence,fields:[{key:"=bad",returned:8,corrected:6}]}}}),null);
});

test("day-level exploratory check uses averaged tied ranks, no unreviewed or sparse days, and no per-case ratings",()=>{
  const days=[1,1,2,2,3].map((n,i)=>({day:"2026-10-0"+(i+1),mean:n,n:4,reviewed:10,returned:n,correctedOrders:6-n}));
  const report={days:[...days,{...days[2],n:2,day:"2026-10-07"},{...days[0],reviewed:0,returned:0,correctedOrders:0,day:"2026-10-08"}]};
  const r=effortByDay(report);
  assert.equal(r.n,5);
  assert.equal(r.visible,24);
  assert.deepEqual(r.profiles.map(p=>p.rho),[null,1,-1]);
  assert.equal(r.direction,"constant");
  assert.equal(r.profiles[0].days.at(-1).score,null);
  assert.equal(effortByDay({days:days.slice(0,4)}).profiles[1].rho,null);
  assert.equal(effortByDay({days:days.map(d=>({...d,correctedOrders:0}))}).direction,"positive");
  const csv=effortCsv(report);
  assert.doesNotMatch(csv,/2026-10-07|workerCluster|caseId|NaN/);
  assert.equal(csv.trim().split("\n").length,19);
});
