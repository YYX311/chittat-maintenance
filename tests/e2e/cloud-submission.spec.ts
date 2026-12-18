import {completeFields,completeItem} from "../complete-fixture.mjs";
import {test,expect} from "@playwright/test";
import {makeRecord} from "../../src/workspace-model.js";
const base=process.env.E2E_BASE_URL||"http://localhost:3100";
async function login(page:any,role:string){
 await page.goto("/?screen=login&lang=zh-HK");
 await page.getByRole("textbox",{name:"公司已登記的手機號碼"}).fill(role==="worker"?"91234567":"92345678");
 await page.getByRole("textbox",{name:"密碼",exact:true}).fill(process.env.E2E_PASSWORD!);
 const response=page.waitForResponse((r:any)=>r.url().includes("/sign-in/phone-number"));
 await page.getByRole("button",{name:"登入",exact:true}).click();
 const token=(await response).headers()["set-auth-token"];
 await expect(page).toHaveURL(/screen=(worker-tasks|office-inbox)/);
 if(await page.locator('dialog.ct-sheet').count()) await page.locator('dialog.ct-sheet').getByText('跳過').click();
 await expect(page.getByRole("button",{name:role==="worker"?/新增現場記錄/:/建立任務/}).first()).toBeVisible();
 return {Origin:base,Authorization:`Bearer ${token}`};
}
test("signing in again recovers an unsynchronized local draft instead of clearing it",async({page})=>{
 const headers=await login(page,"worker");
 const account=await (await page.request.get("/api/me",{headers})).json();
 const draft={...makeRecord("worker"),customer:"OFFLINE-RECOVERY",address:"Saved locally",owner:account.email,localOnly:true};
 await page.evaluate(({account,draft})=>{
  localStorage.setItem("ct-emergency-drafts-v2:"+account.id,JSON.stringify([{record:draft,savedAt:new Date().toISOString()}]));
  sessionStorage.removeItem("ct-tab-session-v1");
 },{account,draft});
 await page.reload();
 const signedIn=await login(page,"worker");
 await expect.poll(async()=>{
  const data=await (await page.request.get("/api/workspace",{headers:signedIn})).json();
  return data.records.some((r:any)=>r.id===draft.id&&r.customer==="OFFLINE-RECOVERY");
 }).toBeTruthy();
});
test("same-browser tabs retain separate roles; typing submits without PDF and survives relogin",async({page,context})=>{
 const workerHeaders=await login(page,"worker");
 const office=await context.newPage();const officeHeaders=await login(office,"office");
 const create=await page.request.post("/api/cases",{headers:workerHeaders,data:{...completeFields,customer:"TAB-SYNC",address:"Site",phone:"12345678",notes:"Initial",startedAt:"2026-09-22T09:00",completedAt:"2026-09-22T10:00",items:[{...completeItem,id:"i",preset:0,qty:1,description:"Inspect"}]}});
 expect(create.ok(),await create.text()).toBeTruthy();const record=await create.json();expect(record.source).toBe("worker");
 await page.goto(`/?screen=worker-photo&lang=zh-HK&id=${record.id}`);
 const notes=page.getByRole("textbox",{name:"現場描述",exact:true});await expect(notes).toBeEditable();
 let saves=0,pdfs=0;
 page.on("request",r=>{if(r.method()==="PATCH")saves++;if(r.url().includes("/documents")||r.url().includes("/preview"))pdfs++});
 await notes.fill("");await notes.pressSequentially("Inspected every part of the outdoor unit.",{delay:15});
 await page.getByRole("button",{name:"下一步：確認提交",exact:true}).click();
 await page.getByRole("button",{name:"確認服務單並提交",exact:true}).click();
 await expect(page.getByRole("heading",{name:"已提交至維修部",exact:true})).toBeVisible({timeout:15000});
 expect(saves).toBeLessThan(8);expect(pdfs).toBe(0);
 await office.getByRole("button",{name:/待領單/}).click();
 await expect(office.getByRole("row").filter({hasText:"TAB-SYNC"})).toBeVisible({timeout:15000});
 await page.reload();await expect(page.getByRole("heading",{name:"已提交至維修部",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"帳戶選單",exact:true}).click();
 await page.getByRole("button",{name:"登出／切換帳戶",exact:true}).click();
 await page.getByRole("button",{name:"確認登出",exact:true}).click();
 await expect(page.getByRole('heading',{name:'員工登入'})).toBeVisible();
 await login(page,"worker");await expect(page.getByText("TAB-SYNC",{exact:true})).toBeVisible();
 const saved=await (await page.request.get("/api/workspace",{headers:workerHeaders})).json();
 // The old worker token was signed out; the office session remains valid.
 expect(saved.error).toBe("unauthorized");
 expect((await office.request.get("/api/me",{headers:officeHeaders})).ok()).toBeTruthy();
 await office.reload();await expect(office.getByRole("button",{name:/建立任務/}).first()).toBeVisible();
});

test("worker can enter a custom location and submit custom work without pricing or signatures", async ({page}) => {
 const headers = await login(page, "worker");
 await page.setViewportSize({width: 390, height: 844});
 const create = await page.request.post("/api/cases", {headers, data: {
  ...completeFields, customer: "自訂地點測試", address: "原有地點",
  items: [{...completeItem, id: "custom-item", preset: 14, qty: 1, description: "自訂設備維修"}],
 }});
 expect(create.ok(), await create.text()).toBeTruthy();
 const record = await create.json();
 await page.goto(`/?screen=worker-basic&lang=zh-HK&id=${record.id}`);
 const location = page.getByRole("textbox", {name: "地址／屋苑", exact: true});
 const registered = page.getByRole("button", {name: "已登記地點", exact: true});
 await expect(registered).toBeVisible();
 for (const width of [320, 390]) {
  await page.setViewportSize({width, height: 844});
  const first = (await location.boundingBox())!;
  const second = (await registered.boundingBox())!;
  expect(second.x - first.x - first.width).toBeGreaterThanOrEqual(8);
  expect(second.height).toBeGreaterThanOrEqual(44);
  expect(second.x + second.width).toBeLessThanOrEqual(width);
 }
 await registered.click();
 await expect(registered).toHaveAttribute("aria-expanded", "true");
 const suggestion = page.getByRole("group", {name: "地址／屋苑", exact: true}).getByRole("button").first();
 const registeredLocation = await suggestion.innerText();
 await suggestion.click();
 await expect(location).toHaveValue(registeredLocation);
 const customLocation = "自訂地點：新港工業樓頂層機房";
 await location.fill(customLocation);
 await expect.poll(async () => {
  const saved = await page.request.get(`/api/cases/${record.id}`, {headers});
  return (await saved.json()).address;
 }).toBe(customLocation);
 await page.reload();
 await expect(location).toHaveValue(customLocation);
 await page.getByRole("button", {name: "下一步：工作內容", exact: true}).click();
 const work = page.locator(".work-item-accordion").first();
 await work.getByRole("button", {name: /編輯/}).click();
 const item = page.getByRole("dialog", {name: "工作項目詳情"});
 await expect(item).toBeVisible();
 await expect(item.getByRole("textbox", {name: /單價|報價/})).toHaveCount(0);
 await item.getByRole("button", {name: "關閉", exact: true}).click();
 await page.getByRole("button", {name: "下一步：相片及描述", exact: true}).click();
 await page.getByRole("button", {name: "下一步：確認提交", exact: true}).click();
 await expect(page.getByText(/客戶.*簽名|現場.*報價/)).toHaveCount(0);
 for (const route of ["signature", "quote-approval"]) {
  const retired = await page.request.post(`/api/v1/cases/${record.id}/${route}`, {headers});
  expect(retired.status()).toBe(404);
 }
 await page.getByRole("button", {name: "確認服務單並提交", exact: true}).click();
 await expect(page.getByRole("heading", {name: "已提交至維修部", exact: true})).toBeVisible();
 const saved = await page.request.get(`/api/cases/${record.id}`, {headers});
 expect((await saved.json()).address).toBe(customLocation);
});
