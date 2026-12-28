import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { dailyEffort, getDailyEffort } from "../lib/v1/daily-effort.ts";

test("worker-only daily effort validates the HK day, isolates accounts, stores one non-attributable row per day", async()=>{
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE domain_events_outbox(id text PRIMARY KEY, actor_user_id text, case_id text,
      actor_role text,event_type text,attributes jsonb,occurred_at timestamptz)`);
    const now=new Date("2026-10-02T15:59:59Z"), tomorrow = new Date(+now+1000);
    const run=(input, at=now,role="worker",userId="employee#1")=>dailyEffort(db,{role,userId},input,at,"test-only");
    const day="2026-10-02";
    for (const effort of [0,6,2.5,"3",null]) await assert.rejects(run({day,effort}),{status:400});
    await assert.rejects(run({day,effort:3,workerId:"other"}),{status:400});
    await assert.rejects(run({day,effort:3},tomorrow),{status:400});
    await assert.rejects(run(undefined,now,"office"),{status:403});
    assert.deepEqual(await run(),{day,answered:false});
    await run({day,effort:5});
    await run({day,effort:1});
    assert.deepEqual(await run(),{day,answered:true});
    assert.equal((await run(undefined,tomorrow)).answered,false);
    await run({day,effort:2},now,"worker","employee#2");
    await run({day:"2026-10-03",effort:1},tomorrow);
    const stored=(await db.query("SELECT * FROM domain_events_outbox")).rows;
    assert.equal(stored.length,3);
    assert.doesNotMatch(JSON.stringify(stored), /employee#/);
    assert.ok(stored.every(r=>r.actor_user_id===null && r.case_id===null && Object.keys(r.attributes).join()==="effort"));
    assert.deepEqual(await getDailyEffort(db,"2026-10-01T16:00:00Z","2026-10-02T16:00:00Z"),[{day,n:2,sum:7}]);
  } finally {await db.close();}
});
