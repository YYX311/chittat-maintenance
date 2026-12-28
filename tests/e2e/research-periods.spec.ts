import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { completeFields, completeItem } from "../complete-fixture.mjs";

test("research periods preserve history and split same-day events at the cutover", async ({ page, request, baseURL }) => {
  async function login(phone: string) {
    const response = await request.post("/api/auth/sign-in/phone-number", {
      headers: { Origin: baseURL! },
      data: { phoneNumber: "+852" + phone, password: process.env.E2E_PASSWORD },
    });
    expect(response.ok()).toBeTruthy();
    return { Origin: baseURL!, Authorization: "Bearer " + response.headers()["set-auth-token"] };
  }
  const admin = await login("93456789");
  const worker = await login("91234567");
  const path = "/api/v1/research/periods";
  expect((await request.get(path, { headers: worker })).status()).toBe(403);
  expect((await request.post(path, {headers:worker, data:{}})).status()).toBe(403);
  const created = await request.post("/api/cases", {
    headers: worker, data: { customer: "Period test", address: "Example building" },
  });
  expect(created.ok()).toBeTruthy();
  const { id: caseId } = await created.json();
  async function recordTime(activeDurationMs: number) {
    const response = await request.post("/api/v1/research/telemetry", {
      headers:worker,
      data:{ studyId:"service-handover", events:[{
        id:randomUUID(), schemaVersion:2, caseId, eventName:"form.stepLeave", occurredAtMs:Date.now(),
        stepKey:"worker-basic", fieldKey:null, activeDurationMs, idleDurationMs:0, hiddenDurationMs:0,
        ratingValue:null, caseVersion:null, errorCode:null,
      }] },
    });
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).recordedCount).toBe(1);
  }
  await recordTime(5000);
  const first = { id:randomUUID(), previousId:null, title:"第一輪" };
  const start = await request.post(path, {headers:admin, data:first});
  expect(start.ok()).toBeTruthy();
  await recordTime(9000);
  const office = await login("92345678");
  for (const customer of ["Sample","Pending","[TEST]"]) {
    const item = await (await request.post("/api/cases",{headers:worker,data:{
      ...completeFields,customer,address:"Sample building",items:[{...completeItem,id:"sample",preset:0,qty:1}],
    }})).json();
    const actionUrl = "/api/cases/"+item.id+"/actions";
    const sent = await request.post(actionUrl,{headers:worker,data:{action:"submit",serverVersion:item.serverVersion}});
    expect(sent.ok(),await sent.text()).toBeTruthy();
    if(customer==="Sample") {
      const decision = await request.post(actionUrl,{headers:office,data:{
        action:"return",serverVersion:(await sent.json()).serverVersion,payload:{field:"notes",text:"Check notes"},
      }});
      expect(decision.ok(),await decision.text()).toBeTruthy();
    }
  }
  const labExport = "/api/v1/research/lab/export";
  for (const [headers,status] of [[worker,403],[office,403],[admin,404]] as const) {
    expect((await request.post(labExport,{headers,data:{id:first.id}})).status()).toBe(status);
  }
  expect((await request.post(labExport,{headers:admin,data:{id:"demo"}})).status()).toBe(400);
  const live = await (await request.get(path+"?sample="+first.id,{headers:admin})).json();
  expect(live).toMatchObject({submitted:3,test:1,pending:1,rows:[{result:"return",workerCluster:1}]});
  expect((await request.post(path, { headers:admin, data:{...first,id:randomUUID()} })).status()).toBe(409);
  expect((await (await request.post(path,{headers:admin,data:first})).json()).periods).toHaveLength(1);

  await page.addInitScript((token) => sessionStorage.setItem("ct-tab-session-v1",token), admin.Authorization.slice(7));
  await page.goto("/research");
  await page.getByTestId("research-tab-reports").click();
  await page.goto("/research?tab=reports&view=history");
  await page.getByRole("button",{name:"查看模擬數據"}).click();
  await expect(page.getByText("22.7%")).toBeVisible();
  await expect(page.getByRole("button",{name:/匯出研究檔案/})).toHaveCount(0);
  await page.getByLabel("評分量表").selectOption("fatigue");
  await page.screenshot({path:"tmp/lab-demo.png",fullPage:true});
  await page.getByTestId("research-parent").click();
  await page.getByTestId("research-tab-overview").click();
  await page.getByText("查看交接明細").click();
  await page.getByRole("button",{name:"今天"}).click();
  const picker = page.getByLabel("回看時段");
  const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
  await expect(picker).toHaveValue("all");
  await expect(page.locator('input[type=date]').first()).toHaveValue(day);
  await expect(page.locator('input[type=date]').last()).toHaveValue(day);
  async function assertActiveTime(value: number) {
    const response = await page.waitForResponse(r => r.url().includes("/research/overview?") && r.ok() && r.url().includes("periodId="));
    const {dataHealth} = await response.json();
    expect(dataHealth.stepTime.find((row: {role: string}) => row.role === "worker")?.activeMs ?? 0).toBe(value);
  }
  const before = assertActiveTime(5000);
  await picker.selectOption("before");
  await before;
  const firstAgain = assertActiveTime(9000);
  await picker.selectOption(first.id);
  await firstAgain;
  await page.getByRole("button",{name:"近 7 天"}).click();
  await expect(picker).toHaveValue("all");
  await expect(page.locator('input[type=date]').first()).toHaveValue(new Date(Date.parse(day)-6*86400000).toISOString().slice(0,10));
  expect((await request.post(path,{headers:admin,data:{...first,id:randomUUID(),previousId:first.id}})).status()).toBe(409);
  expect((await request.get(path+"?sample="+first.id,{headers:worker})).status()).toBe(403);
  expect((await request.post(path,{headers:worker,data:{finishId:first.id}})).status()).toBe(403);
  await page.goto("/research?tab=laboratory&view=sampling");
  await expect(page.locator("input[type=date]")).toHaveCount(0);
  await expect(page.getByText("即時預覽")).toBeVisible();
  await page.getByRole("button",{name:"結束取樣"}).click();
  await page.getByRole("button",{name:"結束並鎖定"}).click();
  await expect(page.getByText("已鎖定")).toBeVisible();
  const csv = page.waitForEvent("download");
  await page.getByRole("button",{name:"下載樣本 CSV"}).click();
  expect((await csv).suggestedFilename()).toContain(".csv");
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:"下載篩選記錄 JSON"}).click();
  expect((await download).suggestedFilename()).toContain(first.id);
  await recordTime(3000);
  await page.getByRole("button",{name:"開始取樣",exact:true}).click();
  await page.getByLabel("取樣名稱").fill("第二輪");
  await page.getByRole("button",{name:"確認開始"}).click();
  await expect(page.getByText("即時預覽")).toBeVisible();
  await page.getByRole("button",{name:/第一輪/}).click();
  await expect(page.getByText("已鎖定")).toBeVisible();
  await page.getByRole("button",{name:/第二輪/}).click();
  await expect(page.getByText("即時預覽")).toBeVisible();
  await page.getByRole("button",{name:/第一輪/}).click();
  await expect(page.getByText("100.0%")).toBeVisible();
  await expect(page.getByRole("button",{name:"結束取樣"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"查看目前取樣"})).toBeVisible();
  await page.screenshot({path:"tmp/research-sampling.png",fullPage:true});
  await page.setViewportSize({width:375,height:812});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByTestId("research-tab-overview").click();
  await page.goto("/research?tab=laboratory&view=calendar");
  await expect(page.getByTestId("research-laboratory-panel")).toHaveAttribute("data-ui-state","success");
  await page.getByTestId("research-tab-overview").click();
  await page.getByText("查看交接明細").click();
  await page.reload();
  await expect(page.getByRole("button",{name:"近 30 天"})).toHaveAttribute("aria-pressed","true");
  const latest = await (await request.get(path,{headers:admin})).json();
  const empty = assertActiveTime(0);
  await picker.selectOption(latest.periods[0].id);
  await empty;
  const again = assertActiveTime(9000);
  await picker.selectOption(first.id);
  await again;
  const exportUrl = "/api/v1/research/datasets/export?datasetKind=ocel2&from="+day+"&to="+day+"&periodId=";
  const previous = await request.get(exportUrl+first.id, {headers:admin});
  expect(previous.ok()).toBeTruthy();
  const dataset = await previous.json();
  expect(dataset.ocel2Payload.events.filter((event:{type:string}) => event.type === "telemetry.form.stepLeave")).toHaveLength(1);
  expect(dataset.datasheet.knownLimitations.join(" ")).toContain("第一輪");
  for (const tab of ["process-map", "laboratory", "handover/codings"]) {
    const response = await request.get(
      `/api/v1/research/${tab}?from=${day}&to=${day}&periodId=${first.id}`, {headers:admin},
    );
    expect(response.ok(), tab).toBeTruthy();
  }
  await page.goto("/research/lab/history");
  await expect(page.getByText("100.0%",{exact:true})).toBeVisible();
  await expect(page.getByText(/3 次提交 ＝ 1 已覆核/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const archive = page.waitForEvent("download");
  await page.getByRole("button",{name:/匯出研究檔案/}).click();
  await (await archive).saveAs("tmp/lab.zip");
  await page.getByLabel("研究資料來源").selectOption("demo");
  await expect(page.getByText("22.7%")).toBeVisible();
  await expect(page.getByRole("button",{name:/匯出研究檔案/})).toHaveCount(0);
  expect((await request.get(exportUrl+randomUUID(), {headers:admin})).status()).toBe(404);
});
