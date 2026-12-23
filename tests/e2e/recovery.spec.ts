import {readFile} from 'node:fs/promises';
import {test,expect} from '@playwright/test';
import pg from 'pg';
import {completeFields,completeItem} from '../complete-fixture.mjs';
test('phone correction and historical recovery uploads preserve role separation',async({page,request})=>{
 test.setTimeout(120000);
 const origin=process.env.E2E_BASE_URL!;
 async function login(phoneNumber:string){const r=await request.post('/api/auth/sign-in/phone-number',{headers:{Origin:origin},data:{phoneNumber,password:process.env.E2E_PASSWORD}});expect(r.ok()).toBeTruthy();return {Origin:origin,Authorization:`Bearer ${r.headers()['set-auth-token']}`};}
 const admin=await login('+85293456789'),worker=await login('+85291234567'),office=await login('+85292345678');
 async function post(path:string,headers:typeof admin,data:Record<string,unknown>){const r=await request.post(path,{headers,data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();}
 const study=await post('/api/research',admin,{action:'create-study',title:'Recovery focused pilot',protocol:'Synthetic local acceptance, missing phone only.'});
 const rpost=(data:Record<string,unknown>)=>post('/api/research',admin,{studyId:study.id,...data});
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const client=new pg.Client({connectionString:process.env.DATABASE_URL});await client.connect();
 try{
 await rpost({action:'study-status',status:'collecting'});
 await rpost({action:'auto-collection',consentReference:'TEST-RECOVERY-ONLY',permissionConfirmed:true});
 await rpost({action:'trial-plan',startsOn:today,weeks:1});
 await post('/api/research/field',worker,{action:'join',studyId:study.id,agreed:true});
 await post('/api/research/field',office,{action:'join',studyId:study.id,agreed:true});
 await post('/api/research/recovery',admin,{action:'configure',studyId:study.id,enabled:true});
 expect((await request.post('/api/research/recovery',{headers:admin,data:{action:'configure',studyId:crypto.randomUUID(),enabled:true}})).status()).toBe(400);
 expect((await request.post('/api/research/recovery',{headers:worker,data:{action:'configure',studyId:study.id,enabled:false}})).status()).toBe(403);
 expect((await request.get(`/api/research/recovery?study=${study.id}`,{headers:worker})).status()).toBe(403);
 expect((await request.get('/api/research/recovery?view=interface',{headers:worker})).status()).toBe(403);
 await page.addInitScript(token=>sessionStorage.setItem('ct-tab-session-v1',token),worker.Authorization.slice(7));
 const rows=async(role='worker')=>(await (await request.get(`/api/research/recovery?study=${study.id}&role=${role}`,{headers:admin})).json());
 for(const variant of ['A','B']){
  if(variant==='B')await client.query('UPDATE research_trial_plans SET starts_on=starts_on-7 WHERE study_id=$1',[study.id]);
  const task=await post('/api/cases',worker,{...completeFields,address:'Local recovery test',phone:'',customer:'Never export this customer',items:[{...completeItem,id:'item',preset:0,qty:1}]});
  await page.goto(`/?screen=worker-basic&lang=zh-HK&role=worker&id=${task.id}`);

  const phone=page.getByLabel('客戶聯絡電話');
  await page.getByRole('button',{name:'下一步：工作內容',exact:true}).click();
  await expect(phone).toBeFocused();
  await expect(page.getByRole('region',{name:'補填助手'})).toHaveCount(0);
  await phone.fill('91234567');
  await page.getByRole('button',{name:'下一步：工作內容',exact:true}).click();
  await expect(page).toHaveURL(/screen=worker-work/);
  await expect.poll(async()=> (await (await request.get('/api/cases/'+task.id,{headers:worker})).json()).phone,{timeout:20000}).toBe('91234567');
  // The retired client is no longer mounted. Replay its queued upload through
  // the retained endpoint, including a retry after the simulated reconnect.
  const episode=crypto.randomUUID(), at=Date.now();
  const events=['shown','focus','offline','resolved','rating','reconnect'].map((kind,i)=>({
    id:crypto.randomUUID(),episode,kind,caseId:task.id,at:at+i,activeMs:1,rating:variant==='A'?5:2
  }));
  const send=()=>post('/api/research/recovery',worker,{studyId:study.id,events});
  expect(await send()).toMatchObject({recorded:events.length});
  expect(await send()).toMatchObject({recorded:0});
 }
 const summary=await rows();expect(summary.total).toMatchObject({n:2,resolved:2,rated:2});expect(summary.pairs).toHaveLength(1);expect((await rows('office')).total.n).toBe(0);
 expect(summary.episodes.find((r:any)=>r.variant==='B').focused).toBe(true);
 const csv=await request.get(`/api/research/recovery?study=${study.id}&csv=1`,{headers:admin});expect(csv.ok()).toBeTruthy();expect(await csv.text()).not.toContain('91234567');expect(await csv.text()).not.toContain('Never export');

 expect(summary.total.offline).toBe(2);
 expect(summary.episodes.find((r:any)=>r.variant==='A').frustration).toBe(5);
 expect(summary.episodes.find((r:any)=>r.variant==='B').frustration).toBe(2);
 expect((await request.get('/api/research/recovery?view=interface',{headers:office})).status()).toBe(403);
 const supplied = await request.get('/api/research/recovery?view=interface',{headers:admin});
 expect(supplied.ok()).toBeTruthy();
 const html = await supplied.text();
 // The frame's existing security metadata is the only addition to the supplied document.
 expect(html).toContain('http-equiv="Content-Security-Policy"');
 expect(html.replace(/<head><meta name="recovery-mode" content="system"><meta http-equiv="Content-Security-Policy" content="[^"]*">/, '<head>'))
  .toBe(await readFile('docs/recovery-study-supplied.html','utf8'));

 await page.setContent(html);
 await expect(page.getByRole('heading',{name:'補填體驗研究',exact:true})).toBeVisible();
 await expect(page.getByText('Error Recovery UI: A Pilot Study on Field Completion')).toBeVisible();
 await page.getByText('樣本量估算（兩個獨立組）',{exact:true}).click();
 await expect(page.getByRole('button',{name:'計算樣本量'})).toBeVisible();
 await post('/api/research/recovery',admin,{action:'configure',studyId:study.id,enabled:false});
 const denied=await request.post('/api/research/recovery',{headers:worker,data:{studyId:study.id,events:[{id:crypto.randomUUID(),episode:crypto.randomUUID(),caseId:crypto.randomUUID(),kind:'shown',at:Date.now()}]}});expect(denied.status()).toBe(403);

 await rpost({action:'study-status',status:'closed'});
 }finally{await client.end();}
});
