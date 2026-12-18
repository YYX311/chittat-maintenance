import {test,expect} from '@playwright/test';
import pg from 'pg';
import {completeFields,completeItem} from '../complete-fixture.mjs';
test('dual-role staff choose a workspace per tab without granting research access',async({request})=>{
 const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();
 try{
 await c.query("UPDATE employees SET can_work=true WHERE staff_code='office'");
 const login=await request.post('/api/auth/sign-in/phone-number',{headers:{Origin:process.env.E2E_BASE_URL!},data:{phoneNumber:'+85292345678',password:process.env.E2E_PASSWORD}});
 expect(login.ok()).toBeTruthy();
 const headers={Authorization:'Bearer '+login.headers()['set-auth-token']};
 const [office,worker]=await Promise.all(['office','worker'].map(role=>request.get('/api/me',{headers:{...headers,'X-Workspace-Role':role}})));
 expect(await office.json()).toMatchObject({role:'office',canWork:true,canResearch:false});
 expect(await worker.json()).toMatchObject({role:'worker',canWork:true,canResearch:false});
 expect((await request.get('/api/research',{headers})).status()).toBe(403);
 }finally{await c.query("UPDATE employees SET can_work=false WHERE staff_code='office'");await c.end();}
});

test('the sign-in page prompts for a workspace only after authenticating dual-role staff', async ({context, page}) => {
  const db = new pg.Client({connectionString:process.env.DATABASE_URL});
  await db.connect();
  async function signIn(tab: typeof page, phone: string) {
    await tab.goto('/?screen=login&lang=zh-HK');
    await expect(tab.locator('.ux-lang option[value="zh-HK"]')).toHaveText('繁體中文');
    await expect(tab.getByRole('heading', {level:1, name:'員工登入'})).toBeVisible();
    await expect(tab.locator('main form')).toHaveCount(1);
    await expect(tab.getByRole('dialog', {name:'選擇工作台'})).toHaveCount(0);
    await expect(tab.locator('form select')).toHaveCount(0);
    await tab.getByLabel('公司已登記的手機號碼').fill(phone);
    await tab.getByLabel('密碼', {exact:true}).fill(process.env.E2E_PASSWORD!);
    await tab.getByRole('button', {name:'登入', exact:true}).click();
  }
  const officeTab = await context.newPage();
  try {
    await signIn(page, '91234567');
    await page.getByRole('dialog',{name:'維修人員使用指引'}).getByText('跳過').click();
    await expect(page).toHaveURL(/screen=worker-tasks/);
    await signIn(officeTab, '92345678');
    await officeTab.getByRole('dialog',{name:'維修部使用指引'}).getByText('跳過').click();
    await expect(officeTab).toHaveURL(/screen=office-inbox/);
    const filters = officeTab.locator('.task-filter-options > summary');
    const source = officeTab.getByRole('combobox',{name:'建單來源',exact:true});
    await expect(source).toBeHidden();
    await filters.focus();
    await filters.press('Enter');
    await expect(source).toBeVisible();
    await source.selectOption('worker');
    await filters.press('Space');
    await expect(source).toBeHidden();
    await expect(filters).toContainText('1');
    await officeTab.getByRole('button',{name:'清除篩選'}).click();
    await expect(filters).not.toContainText('1');
    await expect(officeTab.getByRole('button',{name:'清除篩選'})).toBeHidden();
    await expect(officeTab.locator('details.task-help')).toHaveCount(0);
    await db.query("UPDATE employees SET can_work=true WHERE staff_code='office'");

    await page.close();
    await officeTab.close();
    const workerSide = await context.newPage();
    const officeSide = await context.newPage();
    await signIn(workerSide, '92345678');
    await workerSide.getByRole('dialog', {name:'選擇工作台'}).getByRole('button', {name:/^維修人員/}).click();
    await workerSide.getByRole('dialog',{name:'維修人員使用指引'}).getByText('跳過').click();
    await expect(workerSide).toHaveURL(/screen=worker-tasks/);
    await signIn(officeSide, '92345678');
    await officeSide.getByRole('dialog', {name:'選擇工作台'}).getByRole('button', {name:/^維修部/}).click();
    await expect(officeSide).toHaveURL(/screen=office-inbox/);
    await expect(officeSide.locator('dialog.ct-sheet')).toHaveCount(0);
    await workerSide.reload();
    await expect(workerSide.getByRole('button', {name:/新增現場記錄/}).first()).toBeVisible();
    await expect(officeSide.getByRole('button', {name:/建立任務/}).first()).toBeVisible();

    await workerSide.goto('/?screen=office-index&role=office&lang=zh-HK');
    await expect(workerSide).toHaveURL(/screen=worker-tasks.*role=worker/);
    await expect(workerSide.getByRole('heading',{name:'我的任務',exact:true})).toBeVisible();
    await officeSide.goto('/?screen=worker-tasks&role=worker&lang=zh-HK');
    await expect(officeSide).toHaveURL(/screen=office-inbox.*role=office/);
    await expect(officeSide.getByRole('heading',{name:'任務',exact:true})).toBeVisible();

    const token = await officeSide.evaluate(() => sessionStorage.getItem('ct-tab-session-v1'));
    const officeHeaders = {Origin:process.env.E2E_BASE_URL!,Authorization:'Bearer '+ token,'X-Workspace-Role':'office'};
    const workerHeaders = {...officeHeaders,'X-Workspace-Role':'worker'};
    const draftResponse = await officeSide.request.post('/api/cases',{
      headers:officeHeaders,data:{customer:'維修部自建測試單',address:'測試地點'},
    });
    expect(draftResponse.ok()).toBeTruthy();
    const draft = await draftResponse.json();
    expect(draft).toMatchObject({source:'office',status:'draft'});
    for (const [path, key] of [['/api/workspace','records'],['/api/v1/workspace','cases']]) {
      const response = await workerSide.request.get(path,{headers:workerHeaders});
      expect(response.ok()).toBeTruthy();
      expect((await response.json())[key].some((row:{id:string})=>row.id===draft.id)).toBe(false);
    }
    expect((await workerSide.request.get('/api/v1/cases/'+draft.id,{headers:workerHeaders})).status()).toBe(404);
    const invalidReturn = await officeSide.request.post('/api/v1/cases/'+draft.id+'/return',{
      headers:officeHeaders,
      data:{serverVersion:draft.serverVersion,items:[{fieldKey:'notes',itemId:null,photoId:null,reasonCode:'unclearDescription',instruction:'測試退回'}]},
    });
    expect(invalidReturn.status()).toBe(403);
    const officeDraft = await officeSide.request.get('/api/cases/'+draft.id,{headers:officeHeaders});
    expect(await officeDraft.json()).toMatchObject({status:'draft'});
  } finally {
    await db.query("UPDATE employees SET can_work=false WHERE staff_code='office'");
    await db.end();
  }
});

test('office task rows remain readable in the default workspace', async ({page, baseURL}) => {
  const auth = await page.request.post('/api/auth/sign-in/phone-number', {
    headers:{Origin:baseURL!}, data:{phoneNumber:'+85292345678',password:process.env.E2E_PASSWORD},
  });
  const token = auth.headers()['set-auth-token'];
  const created = await page.request.post('/api/cases', {
    headers:{Origin:baseURL!,Authorization:'Bearer '+token},
    data:{customer:'示範物業管理處', address:'示範大廈 · 地下泵房', notes:'檢查水泵', items:[]},
  });
  expect(created.ok()).toBeTruthy();
  await page.addInitScript(token => sessionStorage.setItem('ct-tab-session-v1',token),token);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/?screen=office-inbox&lang=zh-HK');
  const row = page.getByRole('row').filter({hasText:'示範物業管理處'});
  await expect(row).toBeVisible();
  await expect(row).toContainText('示範大廈');
  let failedReads = 0;
  await page.route('**/api/workspace', async route => {
    failedReads++;
    await route.fulfill({status:503,json:{error:'service-unavailable'}});
  });
  const refreshHint = page.getByRole('status').filter({hasText:'未能更新任務'});
  await expect(refreshHint).toBeVisible({timeout:15000});
  expect(failedReads).toBeGreaterThanOrEqual(1);
  await expect(row).toBeVisible();
  await page.unroute('**/api/workspace');
  await refreshHint.getByRole('button',{name:'重新載入'}).click();
  await expect(refreshHint).toHaveCount(0,{timeout:10000});
  await expect(row).toBeVisible();
  if (process.env.OFFICE_PREVIEW_SCREENSHOT) await page.screenshot({path:process.env.OFFICE_PREVIEW_SCREENSHOT});
});

test('public submissions have one claimant and can be transferred', async ({page, request, baseURL}) => {
  const login = async (phoneNumber:string) => {
    const response = await request.post('/api/auth/sign-in/phone-number', {
      headers:{Origin:baseURL!}, data:{phoneNumber,password:process.env.E2E_PASSWORD},
    });
    expect(response.ok()).toBeTruthy();
    const token = response.headers()['set-auth-token'];
    return {token, headers:{Origin:baseURL!,Authorization:'Bearer '+token}};
  };
  const worker = await login('+85291234567');
  const office = await login('+85292345678');
  const manager = await login('+85293456789');
  const created = await request.post('/api/cases', {headers:worker.headers,data:{
    ...completeFields, address:'山景苑 · 2 座', customer:'山景物業管理處',
    items:[{...completeItem,id:'claim-item',preset:0,qty:1}],
  }});
  expect(created.ok(),await created.text()).toBeTruthy();
  const task = await created.json();
  const submitted = await request.post(`/api/cases/${task.id}/actions`, {headers:worker.headers,
    data:{action:'submit',serverVersion:task.serverVersion}});
  expect(submitted.ok()).toBeTruthy();
  const publicCase = await submitted.json();
  expect(publicCase.officeAssigneeCode).toBeNull();
  await page.addInitScript(token=>sessionStorage.setItem('ct-tab-session-v1',token),office.token);
  await page.goto('/?screen=office-inbox&lang=zh-HK');
  const row = page.getByRole('row').filter({hasText:'山景苑 · 2 座'});
  await expect(row).toHaveCount(0);
  await page.getByRole('button',{name:/待領單/}).click();
  await expect(row.getByRole('button',{name:'領取並覆核'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'推薦跟進人'})).toHaveCount(0);
  const table = page.locator('.office-task-table[data-pickup]');
  expect(await table.evaluate(el=>el.clientWidth >= el.parentElement!.clientWidth - 2)).toBeTruthy();
  await expect(row.locator('.office-followup-cell .handover-ball-badge')).toHaveCount(0);
  await expect(page.locator('.intake-team,.task-history,.task-filter-options')).toHaveCount(0);
  if (process.env.STAFF_PREVIEW_DIR) await page.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/intake.png"});
  await expect(row.getByRole('button',{name:'領取並覆核'})).toHaveCount(1);
  await page.getByRole('button',{name:'帳戶選單'}).click();
  await expect(page.getByRole('button',{name:/新單推薦/})).toHaveCount(0);
  await page.getByRole('button',{name:'帳戶選單'}).click();
  const claim = (headers:typeof office.headers) => request.post('/api/assignments',{headers,
    data:{action:'assign',caseId:task.id,serverVersion:publicCase.serverVersion}});
  const results = await Promise.all([claim(office.headers),claim(manager.headers)]);
  expect(results.map(r=>r.status()).sort()).toEqual([200,409]);
  const winnerIndex = results.findIndex(r=>r.ok());
  const winner = winnerIndex===0 ? office : manager;
  const other = winnerIndex===0 ? manager : office;
  const assigned = await results[winnerIndex].json();
  const unwanted = await request.patch(`/api/cases/${task.id}`, {headers:other.headers,
    data:{serverVersion:assigned.serverVersion,notes:'Not the assignee'}});
  expect(unwanted.status()).toBe(403);
  const transferred = await request.post('/api/assignments', {headers:winner.headers,data:{
    action:'assign',caseId:task.id,serverVersion:assigned.serverVersion,staffCode:winnerIndex===0 ? 'manager' : 'office',
  }});
  expect(transferred.ok()).toBeTruthy();
  expect((await transferred.json()).officeAssigneeCode).toBe(winnerIndex===0 ? 'manager' : 'office');
  const workerCopy = await request.get(`/api/cases/${task.id}`,{headers:worker.headers});
  expect((await workerCopy.json()).officeAssigneeCode).toBe(winnerIndex===0 ? 'manager' : 'office');
  const phone = await page.context().newPage();
  await phone.setViewportSize({width:390,height:844});
  await phone.addInitScript(token=>{
    sessionStorage.setItem('ct-tab-session-v1',token);
    sessionStorage.setItem('ct-workspace-role','worker');
  },worker.token);
  await phone.goto('/?screen=worker-task-detail&lang=zh-HK&role=worker&id='+task.id);
  await expect(phone.locator('.worker-handoff')).toContainText((await workerCopy.json()).officeAssigneeName);
  await expect(phone.getByText('維修部正式確認後，即可在這裡下載服務單 PDF。')).toBeVisible();
  await expect(phone.getByRole('button',{name:'下載服務單 PDF'})).toHaveCount(0);
  await expect(phone.locator('.worker-report-progress')).toHaveCount(0);
  await expect(phone.locator('.formal-doc-panel .loop3-empty-note')).toHaveCount(0);
  await phone.close();
  const second = await request.post('/api/cases',{headers:worker.headers,data:{
    ...completeFields, address:'下一宗測試',customer:'下一宗測試',items:[{...completeItem,id:'next-item',preset:0,qty:1}],
  }});
  const nextTask = await second.json();
  expect((await request.post(`/api/cases/${nextTask.id}/actions`,{headers:worker.headers,
    data:{action:'submit',serverVersion:nextTask.serverVersion}})).ok()).toBeTruthy();
  const nextClaim = await request.post('/api/assignments',{headers:winner.headers,data:{action:'claim-next'}});
  expect(nextClaim.ok()).toBeTruthy();
  expect((await nextClaim.json()).record.officeAssigneeCode).toBe(winnerIndex===0 ? 'office' : 'manager');
  const incoming = await (await request.post('/api/cases',{headers:worker.headers,data:{
    ...completeFields, address:'海灣中心 · 1 樓', customer:'港灣物業管理處',
    items:[{...completeItem,id:'suggested-item',preset:0,qty:1}],
  }})).json();
  const sent = await request.post('/api/cases/'+incoming.id+'/actions',{headers:worker.headers,
    data:{action:'submit',serverVersion:incoming.serverVersion}});
  expect(sent.ok()).toBeTruthy();
  const reviewer = await page.context().newPage();
  await reviewer.addInitScript(token=>sessionStorage.setItem('ct-tab-session-v1',token), office.token);
  await reviewer.goto('/?screen=office-inbox&lang=zh-HK');
  await expect(reviewer.getByRole('region',{name:'我的領單提示'})).toHaveCount(0);
  await reviewer.getByRole('button',{name:/待領單/}).click();
  const offer = reviewer.getByRole('row').filter({hasText:'海灣中心 · 1 樓'});
  await expect(offer).toBeVisible();
  const assignment = async ()=>(await (await request.get('/api/cases/'+incoming.id,{headers:worker.headers})).json()).officeAssigneeCode;
  expect(await assignment()).toBeNull();
  await offer.getByRole('button',{name:'領取並覆核'}).click();
  await expect(reviewer).toHaveURL(/screen=office-case/);
  expect(await assignment()).toBe('office');
  const transfer = reviewer.getByRole('button',{name:'轉交同事'});
  await expect(reviewer.locator('.ux-message').filter({hasText:'已領取工單'})).toHaveCount(0);
  await transfer.click();
  const dialog = reviewer.getByRole('dialog',{name:'轉交工單'});
  const confirm = dialog.getByRole('button',{name:'確認轉交'});
  await expect(confirm).toBeDisabled();
  const target = dialog.getByRole('radio').first();
  const code = await target.getAttribute('value');
  await expect(dialog.getByText(/宗待覆核/)).toBeVisible();
  await target.check();
  if (process.env.STAFF_PREVIEW_DIR) await reviewer.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/transfer.png"});
  await confirm.click();
  await expect(dialog).toBeHidden();
  expect(await assignment()).toBe(code);
  const revoked = await request.post('/api/auth/sign-out', {headers:office.headers,data:{}});
  expect(revoked.ok()).toBeTruthy();
  await reviewer.bringToFront();
  await reviewer.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(reviewer).toHaveURL(/screen=login/,{timeout:12000});
  await reviewer.close();
});
