import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { digest, observe, schema, summarize } from "../lib/v1/lab-data.ts";
import { trainingSummary, candidateData } from "../lib/v1/lab-training.ts";
import { behaviorFactors, behaviorSensitivity } from "../lib/v1/behavior-factors.ts";
import { bundle, trainingBundle } from "../lib/v1/lab-export.ts";

const hash = "c".repeat(64);
const source = {
  sent: "2026-11-01T08:00:00Z", result: "return",
  actor_user_id: "private-actor", reviewer: "private-reviewer",
  consent: true, reviewed_consent: true, review_minutes: 5,
  nodes: [{ at: "2026-11-01T07:59:00Z", items: 23, flags: 0, triggered: false, seq: 2, offline: false }],
  logs: [{ at: "2026-11-01T08:00:01Z", name: "survey.effort", rating: 9 }],
};
function sample(rows) {
  const data = observe(rows);
  return {
    ...data, summary: summarize(data.rows), schema,
    protocol: { id: "private-protocol", stage: "pilot", config: { notice: "voluntary-v1" } },
  };
}

test("candidate package contains only allowed pre-submit inputs and an auditable, reconciled binary target", async () => {
  const s = sample([
    source, { ...source, result: "confirm", active: 60000 },
    { ...source, nodes: [] }, { ...source, consent: false },
    { ...source, reviewed_consent: false }, { ...source, result: "pending" },
    { ...source, result: "repeat" }, { ...source, result: "test" },
  ]);
  s.rows[0].freeText = "private-note";
  s.rows[0].mcdaScore = 999;
  s.flow.private = "private-extra";
  const zip = await JSZip.loadAsync(await trainingBundle(s, hash));
  const read = name => zip.file(name).async("string");
  assert.deepEqual(Object.keys(zip.files).sort(), ["candidates.jsonl", "checksums.sha256", "manifest.json"]);
  const jsonl = await read("candidates.jsonl");
  const manifest = await read("manifest.json");
  assert.doesNotMatch(jsonl + manifest, /private-|2026-11|caseKey|workerCluster|reviewerCluster|mcdaScore|invitationProbability|fieldsCorrected/);
  const lines = jsonl.trim().split("\n").map(JSON.parse);
  assert.deepEqual(lines[0], {input: {
    itemCount: 10, flagCount: 0, validationBlocks: null, refillCount: null,
    activeTimeBand: null, offline: false,
  }, target: 1});
  assert.equal(lines[1].input.activeTimeBand, 1);
  assert.equal(lines[1].target, 0);
  const m = JSON.parse(manifest);
  assert.deepEqual(m.summary, trainingSummary(s));
  const expected = process.env.LAB_MCDA_ENABLED === "false" ? null : behaviorFactors(s, "balanced");
  assert.deepEqual(m.aggregateContext.mcda, JSON.parse(JSON.stringify(expected)));
  assert.doesNotMatch(jsonl, /mcda|aggregateContext/i);
  assert.equal(m.summary.missing.activeTimeBand, 1);
  assert.equal(m.summary.excluded.noSignals, 1);
  assert.equal(m.sourceFlow.excluded, 2);
  assert.equal(m.sourceFlow.reviewed, 3);
  assert.equal(m.sourceFlow.submitted, 8);
  assert.equal(m.sourceFlow.test, 1);
  assert.equal(m.evaluation.status, "need_more_days");
  for (const line of (await read("checksums.sha256")).trim().split("\n")) {
    const [checksum, file] = line.split("  ");
    assert.equal(checksum, await digest(await read(file)));
  }
});

test("only the research archive adds the aggregate handoff sensitivity, linked to the frozen snapshot", async () => {
  const s=sample(Array.from({length:10},()=>source));
  s.rows.forEach((row,i)=>Object.assign(row,{
    workerCluster:1+i%2,eligible:true,promptShown:i>=5,flagCount:1,
    effort:i>=5?1:5,fatigue:i>=5?1:4,validationBlocks:1,refillCount:i>=5?1:0,
  }));
  s.summary=summarize(s.rows);
  const file="mcda/handoff-sensitivity.json";
  const archive=async()=>{
    const payload=JSON.stringify(s), sha=await digest(payload);
    const zip=await JSZip.loadAsync(await bundle(s,payload,sha,"snapshot"));
    return {sha,read:name=>zip.file("Research_Export/"+name)};
  };
  const was=process.env.LAB_MCDA_ENABLED;
  try{
    process.env.LAB_MCDA_ENABLED="true";
    const {read,sha}=await archive();
    const text=await read(file).async("string");
    const data=JSON.parse(text);
    assert.equal(data.hash,sha);
    assert.equal(data.stability,"reversal");
    assert.deepEqual(data.profiles,behaviorSensitivity(s).profiles);
    assert.doesNotMatch(text,/private-|workerCluster|caseKey|reviewerCluster/);
    assert.ok((await read("checksums.sha256").async("string")).includes(await digest(text)+"  "+file));
    process.env.LAB_MCDA_ENABLED="false";
    assert.equal((await archive()).read(file),null);
    process.env.LAB_MCDA_ENABLED="true";
    s.protocol.config.notice="automatic-v1";
    assert.equal((await archive()).read(file),null);
  }finally{
    if(was===undefined)delete process.env.LAB_MCDA_ENABLED;
    else process.env.LAB_MCDA_ENABLED=was;
  }
});

test("missing predictors and invalid observations cannot become invented training examples", async () => {
  const s = sample([{ ...source, nodes: [] }, { ...source, active: -5 }]);
  assert.deepEqual(trainingSummary(s).excluded, { noSignals: 1, invalid: 1 });
  await assert.rejects(trainingBundle(s, hash), /沒有具備/);
  const v = sample([source, source]);
  v.rows[1].caseKey = v.rows[0].caseKey;
  await assert.rejects(trainingBundle(v, hash), /工單重複/);
  for (const stage of ["simulation", "draft", "locked", "archive"]) {
    const x = sample([source]);
    x.protocol.stage = stage;
    await assert.rejects(trainingBundle(x, hash), /快照版本/);
  }
  const legacy = sample([source]);
  legacy.protocol.config.notice = "automatic-v1";
  await assert.rejects(trainingBundle(legacy, hash), /自願參與/);
});

test("temporal holdout keeps days together and purges uncertain labels without exposing identity", () => {
  const s = sample([source, source, source, source, source, source]);
  const days = ["04","01","01","03","04","02"];
  s.rows.forEach((r,i) => {
    r.day = "2026-11-" + days[i];
    r.returned = i % 2;
    r.itemCount = Number(days[i]);
  });
  s.rows[4].returned = 1;
  s.rows[5].reviewMinutes = null;
  const { jsonl, evaluation } = candidateData(s);
  assert.deepEqual(jsonl.trim().split("\n").map(x=>JSON.parse(x).input.itemCount), [1,1,2,3,4,4]);
  assert.deepEqual(evaluation.purgeFromEarlierLines, [3,4]);
  assert.equal(evaluation.holdoutFromLine, 5);
  assert.equal(evaluation.sharedReviewers, 1);
  assert.equal(evaluation.sharedWorkers, 1);
  assert.equal(evaluation.trainingRows, 2);
  assert.equal(evaluation.holdoutRows, 2);
  assert.equal(evaluation.status, "candidate_split");
  s.rows.forEach(r=>r.returned = 0);
  assert.equal(candidateData(s).evaluation.status, "single_class_partition");
});

test("post-submission measures and office-side edits do not affect predictive inputs", () => {
  const s = sample([source]);
  const before = candidateData(s).jsonl;
  Object.assign(s.rows[0], { effort: 2, fatigue: 6, fieldsCorrected: 5, reviewMinutes: 123, surveyStatus: "answered", promptResponse: "confirmed" });
  assert.equal(candidateData(s).jsonl, before);
  Object.assign(s.rows[0], { refillCount: 9, validationBlocks: 6, activeMs: 600000 });
  const { input } = JSON.parse(candidateData(s).jsonl);
  assert.equal(input.activeTimeBand, 3);
  assert.equal(input.refillCount, 5);
  assert.equal(input.validationBlocks, 5);
});
