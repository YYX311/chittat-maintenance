import {test, expect, type APIRequestContext} from "@playwright/test";
import {completeFields, completeItem} from "../complete-fixture.mjs";

const staffPath = "/api/admin/staff";

function signIn(request:APIRequestContext, origin:string, phoneNumber:string, password=process.env.E2E_PASSWORD!) {
  return request.post("/api/auth/sign-in/phone-number", {headers:{Origin:origin},data:{phoneNumber,password}});
}

test("staff admin manages access and resets credentials separately from research and office accounts", async ({page, request, baseURL}) => {
  for (const phone of ["+85291234567","+85292345678","+85293456789"]) {
    const login = await signIn(request,baseURL!,phone);
    expect(login.ok()).toBeTruthy();
    const headers = {Origin:baseURL!,Authorization:"Bearer "+login.headers()["set-auth-token"]};
    expect((await request.get(staffPath,{headers})).status()).toBe(403);
    expect((await request.post(staffPath,{headers,data:{}})).status()).toBe(403);
  }

  await page.goto("/?screen=login&switchAccount=1&lang=zh-HK");
  await page.getByRole("link",{name:"員工管理員登入"}).click();
  await page.getByLabel("手機號碼").fill("90000000");
  await page.getByLabel("密碼",{exact:true}).fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button",{name:"登入",exact:true}).click();
  await expect(page.getByRole("heading",{name:"員工管理",exact:true})).toBeVisible();

  const adminToken = await page.evaluate(() => sessionStorage.getItem("ct-tab-session-v1"));
  const adminHeaders = {Origin:baseURL!,Authorization:"Bearer "+adminToken};
  expect((await request.get("/api/workspace",{headers:adminHeaders})).status()).toBe(401);
  expect((await request.get("/api/research",{headers:adminHeaders})).status()).toBe(401);
  expect((await request.post(staffPath,{headers:{...adminHeaders,Origin:"https://example.invalid"},data:{}})).status()).toBe(403);
  expect((await request.post(staffPath,{headers:adminHeaders,data:{role:"staff_admin"}})).status()).toBe(400);

  const testPhone = "+85290000001";
  const firstPassword = "Sample-work-405";
  const nextPassword = "Sample-next-406";
  await page.getByRole("button",{name:"新增員工",exact:true}).click();
  const form = page.getByRole("region",{name:"新增員工",exact:true});
  await form.getByLabel("員工編號").fill("E2E-STAFF-01");
  await form.getByLabel("姓名").fill("測試員工");
  await form.getByLabel("手機號碼").fill(testPhone);
  await form.getByLabel(/新密碼/).fill(firstPassword);
  await form.getByRole("button",{name:"儲存",exact:true}).click();
  const employee = page.getByRole("listitem").filter({hasText:"E2E-STAFF-01"});
  await expect(employee).toContainText("維修人員");
  const workerLogin = await signIn(request,baseURL!,testPhone,firstPassword);
  expect(workerLogin.ok()).toBeTruthy();
  const old = {Authorization:"Bearer "+workerLogin.headers()["set-auth-token"]};
  expect((await request.get("/api/me",{headers:old})).ok()).toBeTruthy();

  await employee.getByRole("button",{name:/變更權限/}).click();
  await page.getByLabel("角色").selectOption("office");
  await page.getByRole("button",{name:"儲存",exact:true}).click();
  await expect(employee).toContainText("維修部");
  expect((await request.get("/api/me",{headers:old})).status()).toBe(401);

  await employee.getByRole("button",{name:/重設密碼/}).click();
  await page.getByLabel(/新密碼/).fill(nextPassword);
  await page.getByRole("button",{name:"儲存",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("密碼已重設");
  expect((await signIn(request,baseURL!,testPhone,firstPassword)).ok()).toBeFalsy();
  const newLogin = await signIn(request,baseURL!,testPhone,nextPassword);
  expect(newLogin.ok()).toBeTruthy();
  const current = {Authorization:"Bearer "+newLogin.headers()["set-auth-token"]};
  expect((await (await request.get("/api/me",{headers:current})).json()).role).toBe("office");

  await employee.getByRole("button",{name:/停用帳戶/}).click();
  await page.getByRole("button",{name:"停用帳戶",exact:true}).click();
  await expect(employee).toContainText("已停用");
  expect((await signIn(request,baseURL!,testPhone,nextPassword)).ok()).toBeFalsy();
  expect((await request.get("/api/me",{headers:current})).status()).toBe(401);
  await employee.getByRole("button",{name:/重新啟用/}).click();
  await page.getByRole("region",{name:/重新啟用/}).getByRole("button",{name:"重新啟用",exact:true}).click();
  await expect(employee).toContainText("已啟用");
  if (process.env.STAFF_PREVIEW_DIR) await page.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/staff-admin.png"});
  expect((await signIn(request,baseURL!,testPhone,nextPassword)).ok()).toBeTruthy();
});

test("office return list collapses, preserves unfinished input and batches two fields", async ({page, browser, request, baseURL}) => {
  const worker = await signIn(request,baseURL!,"+85291234567");
  const headers = {Origin:baseURL!,Authorization:"Bearer "+worker.headers()["set-auth-token"]};
  const created = await request.post("/api/cases",{headers,data:{...completeFields,customer:"示範客戶",address:"示範地點",items:[{...completeItem,id:"a",preset:0,qty:1}]}});
  expect(created.ok()).toBeTruthy();
  const {id,serverVersion} = await created.json();
  expect((await request.post("/api/cases/"+id+"/actions",{headers,data:{action:"submit",serverVersion}})).ok()).toBeTruthy();
  const office = await signIn(request,baseURL!,"+85292345678");
  await page.addInitScript(token => sessionStorage.setItem("ct-tab-session-v1",token),office.headers()["set-auth-token"]);
  await page.goto("/?screen=office-case&lang=zh-HK&id="+id);
  await page.getByRole("button",{name:"領取任務",exact:true}).click();
  await expect(page.getByTestId("case-review-header").getByText("林晴",{exact:true})).toBeVisible();
  const steps = page.getByRole("list",{name:"填寫進度"});
  await expect(steps.locator("[aria-current=step]")).toHaveText("1 客戶及物業");
  await steps.getByRole("button",{name:"2 工作項目及定價",exact:true}).click();
  await expect(page.locator(".work-item-return-head").getByRole("button",{name:/標記退回.*第 1 項型號/})).toBeVisible();
  await page.getByRole("button",{name:/相片及現場描述/}).click();
  const photoTitle = page.locator(".return-section-title");
  await expect(photoTitle.getByRole("heading",{name:"相片",exact:true})).toBeVisible();
  await expect(photoTitle.getByRole("button",{name:/標記退回/})).toBeVisible();
  await page.getByRole("button",{name:/服務資料及報價備註/}).click();
  const heading = page.locator(".ux-field-head").filter({hasText:"完工時間"});
  const mark = heading.getByRole("button",{name:/標記退回.*完工時間/});
  await expect(mark).toBeVisible();
  await expect(page.locator("[data-return-trigger='completedAt']")).toHaveCount(1);
  await expect(page.locator("[data-l0-quick-return='completedAt']")).toHaveCount(0);
  if (process.env.STAFF_PREVIEW_DIR) await page.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/office-return.png"});
  await mark.click();
  await expect(mark).toHaveAttribute("aria-pressed","true");
  const drawer = page.getByRole("dialog",{name:"字段級結構化退回面板"});
  const draft = drawer.getByLabel("具體補充指引");
  await expect(drawer.getByLabel("退回欄位")).toHaveValue("completedAt");
  await draft.fill("請核對完工日期");
  await expect(drawer.locator(".office-return-bar")).toBeHidden();
  if (process.env.STAFF_PREVIEW_DIR) await page.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/mark.png"});
  await page.keyboard.press("Escape");
  await expect(mark).toBeFocused();
  await expect(drawer).toBeHidden();
  await expect(draft).toBeHidden();
  await expect(page.getByRole("button",{name:/已標記.*檢視並退回/})).toBeHidden();
  await mark.click();
  await expect(draft).toHaveValue("請核對完工日期");
  await drawer.getByRole("button",{name:"加入退回清單"}).click();
  const queue = page.locator(".office-return-queue-toggle");
  await expect(queue).toHaveAttribute("aria-expanded","false");
  await expect(queue).toContainText("已標記 1 項");

  await page.locator("[data-return-trigger='startedAt']").click();
  await expect(queue).toHaveAttribute("aria-expanded","true");
  await expect(drawer.getByLabel("退回欄位")).toHaveValue("startedAt");
  await draft.fill("請同時核對開工日期");
  await drawer.getByRole("button",{name:"加入退回清單"}).click();
  await expect(queue).toContainText("已標記 2 項");
  await queue.click();
  await expect(drawer.getByRole("listitem")).toHaveCount(2);
  await expect(drawer.getByText("請核對完工日期",{exact:true})).toBeVisible();
  await expect(drawer.getByText("請同時核對開工日期",{exact:true})).toBeVisible();
  await expect(drawer.getByText("確認退回後，維修人員才會收到補交提示。")).toBeVisible();
  const workerPage = await browser.newPage({
    baseURL, viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
  });
  await workerPage.addInitScript(token=>sessionStorage.setItem("ct-tab-session-v1",token),worker.headers()["set-auth-token"]);
  await workerPage.goto("/?screen=worker-tasks&lang=zh-HK");
  const workerCard = workerPage.locator(`article[data-case-id="${id}"]`);
  await expect(workerCard).toBeVisible();
  await expect(workerCard.getByText("待維修部覆核", {exact:true}).filter({visible:true})).toBeVisible();
  await expect(workerCard.getByText("待改欄位：2 項")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(queue).toHaveAttribute("aria-expanded","false");
  await expect(queue).toBeFocused();
  await queue.press("Enter");
  const sent = page.waitForResponse(response =>
    response.url().endsWith("/api/v1/cases/"+id+"/return") && response.request().method() === "POST");
  await drawer.getByRole("button",{name:"確認退回師傅",exact:true}).click();
  const returned = await sent;
  expect(returned.ok()).toBeTruthy();
  const payload = await returned.json();
  expect(payload.feedbackItems.map((item:{fieldKey:string}) => item.fieldKey).sort()).toEqual(["completedAt","startedAt"]);
  await expect(page).toHaveURL(/screen=office-inbox/);
  await expect(page.getByRole("row").filter({hasText:"示範客戶"}).getByRole("cell",{name:"待維修人員確認",exact:true})).toBeVisible();
  await workerPage.bringToFront();
  await expect(workerCard.getByText("待改欄位：2 項")).toBeVisible({timeout:15000});
  await expect(workerCard.getByText("請修改後補交", {exact:true}).filter({visible:true})).toBeVisible();
  await workerPage.getByTestId("notification-bell-btn").tap();
  const notification = workerPage.getByRole("dialog",{name:"站內通知中心"});
  await expect(notification.getByText(/需補充 2 項現場資料/)).toBeVisible();
  await notification.getByText(/需補充 2 項現場資料/).tap();
  const navigator = workerPage.getByRole("region",{name:"退回欄位修復導航"});
  await expect(navigator.locator("[data-return-pill]")).toHaveCount(2);
  await expect(navigator.getByText("請核對完工日期",{exact:true})).toBeVisible();
  await expect(navigator.getByRole("button",{name:"重新提交服務單"})).toBeDisabled();
  await navigator.locator('[data-return-target-anchor="field:completedAt"]').tap();
  await expect(workerPage.getByRole("region",{name:"完工時間 退回說明"})).toContainText("請核對完工日期");
  await expect(workerPage.locator(".inline-return-reply-label")).toHaveCount(0);
  if (process.env.STAFF_PREVIEW_DIR) await workerPage.screenshot({path:process.env.STAFF_PREVIEW_DIR+"/mobile-field.png"});
  await workerPage.getByRole("button",{name:/返回修改清單/}).tap();
  await expect(navigator).toBeVisible();
  await workerPage.close();
});
