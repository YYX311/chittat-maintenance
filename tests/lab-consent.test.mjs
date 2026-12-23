import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readdir,readFile} from "node:fs/promises";
import {changeLab, recordNode} from "../lib/v1/lab-service.ts";
import {member,submissionCount} from "../lib/v1/lab-membership.ts";
import {probeConfig,mutateProbe} from "../lib/research-probe.ts";

test("opt-in is scoped to an approved stage, can be withdrawn even while paused, and applies to delayed events", async t => {
  const d = new PGlite();
  t.after(()=>d.close());
  for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort())
    await d.exec(await readFile('migrations/'+name,'utf8'));
  const worker={userId:"w",role:"worker"};
  const office={userId:"o",role:"office"};
  for(const actor of [worker,office]){
    await d.query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)', [actor.userId,actor.userId+'@test.invalid']);
    await d.query("INSERT INTO employees(user_id,staff_code,role) VALUES($1,$1,$2)",[actor.userId,actor.role]);
  }
  const opts = {RESEARCH_PHASE:"adaptive",LAB_STAGE:"pilot",LAB_CONTACT:"Research",LAB_RETENTION:"90 days",
    LAB_ENABLED:"true",LAB_BUILD_ID:"test",LAB_COLLECTION_ENABLED:"false",LAB_SURVEY_RATE:"0.4",LAB_LEGACY_FIXTURE:"false"};
  const previous = {...process.env};
  Object.assign(process.env,opts);
  t.after(()=>{for (const name in opts) if (name in previous) process.env[name]=previous[name]; else delete process.env[name];});
  const events = {studyId:"service-handover",action:"events",events:[]};
  const upload = () => d.transaction(tx=>mutateProbe(tx,worker,events));
  assert.equal((await probeConfig(d,worker)).joined,false);
  assert.equal((await upload()).recorded,0);
  const post = (path, body, actor=worker) => d.transaction(tx=>changeLab(tx,path,body,actor));
  const {id} = await post("protocols",{title:"study",ethics:"approved",reason:"first",hypothesis:"test",stop:"30"});
  await post("protocols/transition",{id,stage:"draft",next:"simulation"});
  const launch = () => post("protocols/transition",{id,stage:"simulation",next:"pilot",approved:true});
  await assert.rejects(launch(),{status:409});
  process.env.LAB_COLLECTION_ENABLED="true";
  await launch();
  const choice = {id,stage:"pilot",enabled:true};
  assert.equal((await member(d,'w')).joined_at,null);
  await assert.rejects(post("participation",choice),{status:409});
  const join = () => post("participation",{...choice,notice:"voluntary-v1"});
  const leave = () => post("participation",{...choice,enabled:false});
  assert.equal((await leave()).declined,true);
  assert.equal((await join()).collecting,true);
  assert.equal((await join()).collecting,true);
  assert.equal((await member(d,'o')).collecting,false);
  await d.exec("INSERT INTO cases(id,owner_user_id,source,status,data) VALUES ('first','w','worker','editing','{}'),('other','o','worker','editing','{}')");
  const node={id:crypto.randomUUID(),protocol:id,scope:"pilot",caseId:"first",point:"1",at:Date.now()+1,seq:4,items:1,flags:1};
  const record = (data) => d.transaction(tx=>recordNode(tx,worker,data));
  await assert.rejects(record({...node,caseId:"other"}),{status:403});
  await record(node);
  await record(node);
  assert.deepEqual((await d.query("SELECT expected_seq FROM research_lab_decisions")).rows,[{expected_seq:1}]);
  events.events.push({id:"seen",caseId:"first",name:"check.shown",decisionId:node.id,schema:"workflow-fatigue-v2",at:Date.now()+1});
  assert.equal((await upload()).recorded,0);
  Object.assign(events,{labId:id,scope:"pilot"});
  assert.equal((await upload()).recorded,1);
  assert.equal((await upload()).recorded,0);
  events.events[0].id="later";
  process.env.LAB_COLLECTION_ENABLED="false";
  assert.equal((await probeConfig(d,worker)).joined,false);
  assert.ok((await leave()).left_at);
  process.env.LAB_COLLECTION_ENABLED="true";
  assert.equal((await upload()).recorded,0);
  await assert.rejects(record(node),{status:403});
  await join();
  assert.equal((await upload()).recorded,0);
  await d.exec("INSERT INTO audit_events(case_id,actor_user_id,action,created_at) VALUES ('first','w','submit','2026-04-15 15:59:59Z'),('first','w','submit','2026-04-15 16:00:01Z')");
  assert.equal(await submissionCount(d,'w',new Date("2026-04-15T15:59:59.999Z")),1);
  assert.equal(await submissionCount(d,'w',new Date("2026-04-15T16:00:05Z")),0);
});
