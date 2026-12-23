import { expect, test } from "@playwright/test";
import pg from "pg";
import { completeFields, completeItem } from "../complete-fixture.mjs";

test("legacy opt-in records stay separate from the voluntary lab and anonymous exports",async({request})=>{
  test.setTimeout(120000);
  const origin=process.env.E2E_BASE_URL!;
  const login=async(phoneNumber:string)=>{
    const response=await request.post("/api/auth/sign-in/phone-number",{headers:{Origin:origin},
      data:{phoneNumber,password:process.env.E2E_PASSWORD}});
    expect(response.ok()).toBeTruthy();
    return {Authorization:`Bearer ${response.headers()["set-auth-token"]}`,Origin:origin};
  };
  const admin=await login("+85293456789"), office=await login("+85292345678"), worker=await login("+85291234567");
  async function post(path:string,headers:typeof admin,data:Record<string,unknown>){
    const response=await request.post(path,{headers,data});
    expect(response.ok(),await response.text()).toBeTruthy();
    return response.json();
  }
  const study=await post("/api/research",admin,{action:"create-study",title:"Automatic pilot",protocol:"Four alternating weeks of the maintenance form."});
  const research=(data:Record<string,unknown>)=>post("/api/research",admin,{...data,studyId:study.id});
  const config=async(id:string)=>(await request.get(`/api/research/field?case=${id}`,{headers:worker})).json();
  const report=async()=>(await request.get(`/api/research?field=1&study=${study.id}`,{headers:admin})).json();
  const sample={...completeFields,address:"Synthetic only",customer:"Sensitive synthetic value",
    items:[{...completeItem,id:"item",preset:0,qty:1}]};
  const create=()=>post("/api/cases",worker,sample);

  await research({action:"study-status",status:"collecting"});
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  await research({action:"auto-collection",consentReference:"TEST-AUTHORIZATION",permissionConfirmed:true});
  const outside=await create();
  expect((await report()).trial.tasks).toBe(0);


  const participant=async()=> {
    const response=await request.get('/api/v1/research/lab/participation',{headers:worker});
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  expect(await participant()).toBeNull();
  const denied=await request.post('/api/research/field',{headers:worker,data:{studyId:study.id,action:'join',agreed:false}});
  expect(denied.status()).toBe(400);
  await post('/api/research/field',worker,{studyId:study.id,action:'join',agreed:true,tenure:'1_to_3'});
  expect(await participant()).toBeNull();
  await expect.poll(async()=> (await config("none")).profile?.tenure).toBe("1_to_3");
  const routine=await create();
  expect((await config(routine.id)).assignment).toBe("OBS");
  expect((await config(routine.id)).assistant).toBe(false);
  await post("/api/research/field",worker,{studyId:study.id,action:"events",events:[{
    id:crypto.randomUUID(),caseId:routine.id,kind:"validation_error",field:"phone",surface:"worker-basic",at:Date.now(),
  }]});
  expect((await report()).usage.backlog).toEqual(expect.arrayContaining([expect.objectContaining({action:"validation_error",target:"phone"})]));
  await research({action:"trial-plan",startsOn:today,weeks:1});
  const baseline=await create();
  expect((await config(baseline.id)).assignment).toBe("A1");
  expect((await config(baseline.id)).assistant).toBe(false);
  expect((await config(outside.id)).caseId).toBeNull();

  // Advance the isolated calendar fixture to B1 without editing a live plan.
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  await client.connect();
  try {
    await client.query("UPDATE research_trial_plans SET starts_on=starts_on-7 WHERE study_id=$1",[study.id]);
    await client.query("UPDATE research_participation SET joined_at=joined_at-interval '7 days' WHERE study_id=$1",[study.id]);
  }
  finally {await client.end();}
  const task=await create();
  await post("/api/research/field",worker,{studyId:study.id,action:"workload",period:"A1",ratings:[30,40,50,60,70,80]});
  const workload=await request.get(`/api/research?field=1&study=${study.id}&csv=workload`,{headers:admin});
  expect(await workload.text()).toContain('"30","40","50","60","70","80","55"');
  expect((await config(task.id)).assignment).toBe("B1");
  expect((await config(baseline.id)).assistant).toBe(false);

  const event=async(headers:typeof worker,surface:string,kind:string)=>{
    const data={studyId:study.id,action:'events',events:[{
      id:crypto.randomUUID(),caseId:task.id,kind,field:'phone',surface,at:Date.now()
    }]};
    expect(await post('/api/research/field',headers,data)).toEqual({recorded:1});
    expect(await post('/api/research/field',headers,data)).toEqual({recorded:0});
  };
  await event(worker,'worker-basic','field_clear');
  const submitted=await post('/api/cases/'+task.id+'/actions',worker,{action:'submit',serverVersion:task.serverVersion});
  await post('/api/research/field',worker,{studyId:study.id,action:'pulse',caseId:task.id,ease:5,strain:6});
  await post('/api/research/field',office,{studyId:study.id,action:'join',agreed:true});
  await event(office,'office-0','validation_error');
  await expect.poll(async()=>{
    const result=await request.get(`/api/research?field=1&study=${study.id}&csv=events`,{headers:admin});
    return result.text();
  },{timeout:20000}).toMatch(/"office","improved","screen","validation_error","ok","","office-0","phone"/);
  await post(`/api/cases/${task.id}/actions`,office,{action:"return",serverVersion:submitted.serverVersion,
    payload:{field:"phone",reason:"equipment",text:"Synthetic review evidence"}});
  const summary=await report();
  expect(summary.trialSummary.comparisons[1]).toMatchObject({n:1,returned:1,pulse:1,strain:6});
  expect(summary.usage.backlog.some((row:{target:string})=>row.target==="phone")).toBeTruthy();
  expect(summary.usage.backlog).toEqual(expect.arrayContaining([
    expect.objectContaining({role:"worker",target:"phone",action:"field_clear"}),
    expect.objectContaining({role:"office",target:"phone",action:"validation_error"}),
  ]));
  expect(summary.trial.roster.find((row:{role:string})=>row.role==="worker").tenure).toBe("1_to_3");
  const csv=await request.get(`/api/research?field=1&study=${study.id}&csv=tasks`,{headers:admin});
  const contents=await csv.text();
  expect(contents).toContain("friction_score");
  expect(contents).toContain("strain");
  expect(contents).not.toContain("Sensitive synthetic value");
  expect(contents).not.toContain(task.id);
  expect(summary.assistant.evidence).toContain("B1");
  expect(summary.assistant.evidence).not.toContain("Sensitive synthetic value");
  expect(summary.assistant.evidence).not.toContain(task.id);
  const forbidden=await request.post("/api/research/diagnostics",{headers:worker,
    data:{studyId:study.id,fieldScope:{from:today,to:today}}});
  expect(forbidden.status()).toBe(403);
  const postTrialClient=new pg.Client({connectionString:process.env.DATABASE_URL});
  await postTrialClient.connect();
  try{await postTrialClient.query("UPDATE research_trial_plans SET starts_on=starts_on-28 WHERE study_id=$1",[study.id]);}
  finally{await postTrialClient.end();}
  const postTrial=await create();
  expect((await config(postTrial.id)).assignment).toBe("OBS");
  await post("/api/research/field",worker,{studyId:study.id,action:"leave"});
  const rejected=await request.post("/api/research/field",{headers:worker,data:{studyId:study.id,action:"events",events:[]}});
  expect(rejected.status()).toBe(403);
  await create();
  expect((await report()).trial.tasks).toBe(4);
  await research({action:"study-status",status:"closed"});
  expect((await config(task.id)).studyId).toBeNull();
  expect((await report()).trialSummary.comparisons[1].returned).toBe(1);
});
