import {test,expect} from "@playwright/test";
test("first visit is guided, repeat visits are direct, and sign out can be cancelled",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto("/?screen=login&lang=zh-HK");
  const login=async(phone:string)=>{
    await page.getByLabel("公司已登記的手機號碼").fill(phone);
    await page.getByLabel("密碼",{exact:true}).fill(process.env.E2E_PASSWORD!);
    await page.getByRole("button",{name:"登入",exact:true}).click();
  };
  if(await page.evaluate(()=>CSS.supports("appearance","base-select"))){
    const style=await page.locator(".ux-lang option").nth(1).evaluate(el=>[
      getComputedStyle(el,"::checkmark").display,getComputedStyle(el).marginBlockStart]);
    expect(style).toEqual(["none","5px"]);
  }
  await login("123");
  await expect(page.getByText(/請輸入 8 位/).first()).toBeVisible();
  await login("91234567");
  const intro=page.getByRole("dialog",{name:"維修人員使用指引"});
  await expect(intro).toContainText("新增現場記錄");
  await page.screenshot({path:"tmp/worker-guide.png"});
  await intro.getByText("下一步").click();
  await expect(intro).toContainText("補交");
  await intro.getByText("下一步").click();
  await expect(intro).toContainText("下載服務單 PDF");
  await intro.getByText("開始使用").click();
  await page.getByRole("navigation").getByRole("button",{name:"我的",exact:true}).click();
  await expect(page.locator(".account-identity")).toContainText("維修人員");
  await page.screenshot({path:"tmp/account-12.png"});
  await page.getByText("加入主畫面",{exact:true}).click();
  await page.getByRole("button",{name:"iPhone / iPad"}).click();
  await expect(page.locator(".install-steps li")).toHaveCount(3);
  await expect(page.locator(".install-steps svg")).toHaveCount(2);
  await page.screenshot({path:"tmp/install.png"});
  await page.getByText("查看使用指引").click();
  await intro.getByText("跳過").click();
  const exit=page.getByRole("button",{name:"登出／切換帳戶",exact:true});
  await exit.click();
  await page.getByRole("dialog").getByText("取消").click();
  await exit.click();
  await page.getByText("確認登出",{exact:true}).click();
  await login("91234567");
  await expect(page.getByRole("heading",{name:"我的任務"})).toBeVisible();
  await expect(intro).toHaveCount(0);
});
test("research scenario preview, range controls and logout",async({page})=>{
  await page.goto("/research");
  await page.getByLabel("手機號碼").fill("93456789");
  await page.getByLabel("密碼",{exact:true}).fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button",{name:"登入",exact:true}).click();
  await page.getByTestId("research-tab-reports").click();
  await expect(page.getByTestId("handoff-evidence")).toContainText("首次退回預測");
  await expect(page.getByTestId("research-view")).toHaveCount(0);
  await page.goto("/research?tab=codings&view=coding");
  await expect(page.locator('input[type=date]')).toHaveCount(2);
  await page.getByRole("button",{name:/提交前防錯/}).click();
  await page.getByText("生成並預覽數據包").click();
  await expect(page.getByTestId("dataset-export-panel")).toHaveAttribute("data-ui-state",/success|empty/);
  await expect(page.getByTestId("double-blind-coding-panel")).toHaveAttribute("data-ui-state",/success|empty/);
  await page.screenshot({path:"tmp/scenarios.png"});
  await page.setViewportSize({width:365,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(365);
  await page.getByTestId("research-logout-btn").click();
  await page.getByText("確認登出").click();
  await expect(page.getByTestId("research-auth-gate")).toBeVisible();
});
test("worker draft clock is split by the browser, persisted, and available to research before submission",async({page,request,baseURL})=>{
  const auth=async(phone:string)=>{
    const res=await request.post('/api/auth/sign-in/phone-number',{headers:{Origin:baseURL!},data:{phoneNumber:'+852'+phone,password:process.env.E2E_PASSWORD}});
    expect(res.ok()).toBeTruthy();
    return res.headers()["set-auth-token"];
  };
  const token=await auth("91234567"), manager=await auth("93456789");
  const created=await request.post('/api/cases',{headers:{Origin:baseURL!,Authorization:'Bearer '+token},data:{customer:'On site',address:'Building 2'}});
  expect(created.ok()).toBeTruthy();
  const {id}=await created.json();
  await page.addInitScript(t=>sessionStorage.setItem('ct-tab-session-v1',t),token);
  await page.goto('/?screen=worker-basic&lang=zh-HK&id='+id);
  await expect(page.getByLabel(/客戶名稱/).first()).toBeEditable();
  // The form can be edited before the research probe is ready. Let the
  // asynchronous membership check and the subsequent render finish first.
  await page.waitForFunction(() => Object.keys(localStorage).some(k => k.startsWith('ct-submission-count-v1:')));
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const first=page.waitForResponse(r=>r.url().endsWith('/api/v1/research/telemetry'));
  await page.evaluate(()=>{
    const start=Date.now();
    Date.now=()=>start+40000;
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await first).ok()).toBeTruthy();
  const second=page.waitForResponse(r=>r.url().endsWith('/api/v1/research/telemetry'));
  await page.evaluate(()=>{
    const start=Date.now();
    Date.now=()=>start+8000;
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await second).ok()).toBeTruthy();
  const day=(n:number)=>new Date(Date.now()+8*3600000+n*86400000).toISOString().slice(0,10);
  const overview=await request.get('/api/v1/research/overview?from='+day(0)+'&to='+day(1)+'&excludeTest=1',{headers:{Authorization:'Bearer '+manager}});
  expect(overview.ok()).toBeTruthy();
  const time=(await overview.json()).dataHealth.stepTime.find((row:any)=>row.role==='worker');
  expect(time.activeMs).toBeGreaterThanOrEqual(30000);
  expect(time.idleMs).toBeGreaterThanOrEqual(10000);
  expect(time.hiddenMs).toBeGreaterThanOrEqual(8000);
});
