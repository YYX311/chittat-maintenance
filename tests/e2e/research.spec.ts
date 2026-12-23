import {test,expect} from '@playwright/test';
test('research rejects ordinary employees and persists an administrator study across reload',async({page,request})=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const unauth=await request.get('/api/research');expect(unauth.status()).toBe(401);
  const login=await request.post('/api/auth/sign-in/phone-number',{data:{phoneNumber:'+85291234567',password:process.env.E2E_PASSWORD}});
  expect(login.ok()).toBeTruthy();
  const token=login.headers()['set-auth-token'];expect(token).toBeTruthy();
  const headers={Authorization:`Bearer ${token}`,Origin:process.env.E2E_BASE_URL!};
  expect((await (await request.get('/api/me',{headers})).json()).canResearch).toBe(false);
  expect((await request.get('/api/research',{headers})).status()).toBe(403);
  expect((await request.get('/api/research/diagnostics?study=anything',{headers})).status()).toBe(403);
  expect((await request.post('/api/research/diagnostics',{headers,data:{studyId:'anything'}})).status()).toBe(403);
  expect((await request.get('/api/research?export=1&study=anything',{headers})).status()).toBe(403);
  expect((await request.post('/api/research',{headers,data:{action:'create-study',title:'Denied',protocol:'Denied operation'}})).status()).toBe(403);
  expect((await request.post('/api/research/ai',{headers,data:{observationId:'x',deidentifiedConfirmed:true}})).status()).toBe(403);
  await page.goto('/?screen=login&lang=zh-HK');
  await expect(page.getByLabel('登入目的地')).toHaveCount(0);
  await expect(page.getByText('私人研究后台',{exact:true})).toHaveCount(0);
  await page.getByLabel('公司已登記的手機號碼').fill('93456789');
  await page.getByLabel('密碼',{exact:true}).fill(process.env.E2E_PASSWORD!);
  const researchLogin=page.waitForResponse(response=>response.url().endsWith('/sign-in/phone-number'));
  await page.getByRole('button',{name:'登入',exact:true}).click();
  const researchHeaders={Authorization:`Bearer ${(await researchLogin).headers()['set-auth-token']}`,Origin:process.env.E2E_BASE_URL!};
  await expect(page).toHaveURL(/\/research$/);

  const shell=page.getByTestId('research-workbench-shell');
  await expect(shell).toBeVisible({timeout:20000});
  const preset=async()=>{
    const result=await request.post('/api/research',{headers:researchHeaders,data:{action:'create-preset'}});
    expect(result.ok(),await result.text()).toBeTruthy();
    return (await result.json()).id;
  };
  const studyId=await preset();
  expect(studyId).toBeTruthy();
  await page.reload();
  await expect(shell).toBeVisible({timeout:20000});
  expect(await preset()).toBe(studyId);
  const overview=await request.get('/api/research',{headers:researchHeaders});
  expect(overview.ok()).toBeTruthy();
  expect(overview.headers()['cache-control']).toContain('no-store');
  const studies=(await overview.json()).studies;
  expect(studies.filter((s:{id:string})=>s.id===studyId)).toEqual([
    expect.objectContaining({status:'collecting',title:'維修協作改善'})
  ]);
  const officeLogin=await request.post('/api/auth/sign-in/phone-number',{headers:{Origin:process.env.E2E_BASE_URL!},data:{phoneNumber:'+85292345678',password:process.env.E2E_PASSWORD}});
  expect(officeLogin.ok()).toBeTruthy();expect(officeLogin.headers()['set-auth-token']).toBeTruthy();
  const officeHeaders={Authorization:`Bearer ${officeLogin.headers()['set-auth-token']}`,Origin:process.env.E2E_BASE_URL!};
  const created=await request.post('/api/cases',{headers:officeHeaders,data:{clientId:crypto.randomUUID(),customer:'Synthetic research test'}});
  expect(created.ok(),await created.text()).toBeTruthy();const business=await created.json();
  const legacy=await request.post('/api/research',{headers:researchHeaders,data:{action:'enroll',studyId,entryNo:business.entryNo,phase:'baseline',difficulty:'low',consentReference:'SYNTHETIC-ONLY',permissionConfirmed:true}});
  expect(legacy.ok(),await legacy.text()).toBeTruthy();

  const detail=await request.get('/api/research?study='+studyId,{headers:researchHeaders});
  expect(detail.ok(),await detail.text()).toBeTruthy();
  expect(await detail.json()).toMatchObject({total:1,metrics:[{phase:'baseline',enrolled:1}]});
  const exported=await request.get('/api/research?export=1&study='+studyId,{headers:researchHeaders});
  expect(exported.ok()).toBeTruthy();
  expect(await exported.json()).toMatchObject({schemaVersion:4});
  expect(await exported.text()).not.toContain('Synthetic research test');
  expect(await exported.text()).not.toContain(business.id);
  expect(errors).toEqual([]);
});
