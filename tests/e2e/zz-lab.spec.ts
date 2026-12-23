import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import JSZip from "jszip";
import { completeFields, completeItem } from "../complete-fixture.mjs";

test("Lab | worker → initial review → snapshot → export", async ({
  request,
  page,
  baseURL,
}) => {
  test.setTimeout(240000);
  async function login(phone: string) {
    const r = await request.post("/api/auth/sign-in/phone-number", {
      headers: { Origin: baseURL! },
      data: { phoneNumber: "+852" + phone, password: process.env.E2E_PASSWORD },
    });
    expect(r.ok()).toBeTruthy();
    return {
      Origin: baseURL!,
      Authorization: "Bearer " + r.headers()["set-auth-token"],
    };
  }
  expect((await request.get("/api/v1/research/lab/summary")).status()).toBe(
    401,
  );
  const admin = await login("93456789"),
    worker = await login("91234567"),
    office = await login("92345678");
  const root = "/api/v1/research/lab/";
  async function post(path: string, data: any, headers = admin) {
    const r = await request.post(path.startsWith("/") ? path : root + path, {
      data,
      headers,
    });
    expect(r.ok(), path + (await r.text())).toBeTruthy();
    return r.json();
  }
  const get = async (path: string, headers = admin) => {
    const r = await request.get(root + path, { headers });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };

  for (const headers of [worker, office])
    expect((await request.get(root + "snapshots", { headers })).status()).toBe(
      403,
    );
  const seed = await post(
    "/api/cases",
    { ...completeFields, customer: "seed", address: "Seed" },
    worker,
  );
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      "INSERT INTO case_feedback_items(id,case_id,submission_round,field_key,reason_code,instruction,created_by) SELECT $1,$2,1,'notes','unclearDescription','Fixture',user_id FROM employees WHERE staff_code='office'",
      [randomUUID(), seed.id],
    );
  } finally {
    await db.end();
  }
  const { id } = await post("protocols", {
    title: "模擬數據 · 核對提示與首次退回",
    hypothesis: "H1",
    reason: "test",
    ethics: "isolated",
    stop: "30",
  });
  await post("protocols/transition", {
    id,
    stage: "draft",
    next: "simulation",
  });
  expect(
    (
      await request.post(root + "protocols/transition", {
        headers: admin,
        data: { id, stage: "simulation", next: "pilot" },
      })
    ).status(),
  ).toBe(409);
  await post("protocols/transition", {
    id,
    stage: "simulation",
    next: "pilot",
    approved: true,
  });
  const settings = await page.context().newPage();
  await settings.addInitScript(
    (token) => sessionStorage.setItem("ct-tab-session-v1", token),
    worker.Authorization.slice(7),
  );
  for (const headers of [worker, office]) {
    expect((await get("participation", headers)).joined_at).toBeFalsy();
    if (headers === worker) {
      await settings.goto("/?screen=worker-profile&lang=zh-HK");
      const join = settings.getByRole("button", { name: "自願參與" });
      await expect(join).toBeDisabled({ timeout: 30000 });
      await settings.getByLabel("我已閱讀研究說明").check();
      await join.click();
      await expect(
        settings.getByRole("heading", { name: "已參與研究" }),
      ).toBeVisible({ timeout: 20000 });
    } else
      await post(
        "participation",
        { id, stage: "pilot", enabled: true, notice: "voluntary-v1" },
        headers,
      );
    expect((await get("participation", headers)).joined_at).toBeTruthy();
  }
  for (const customer of ["Sample", "Second", "Pending", "[TEST]"]) {
    const item = await post(
      "/api/cases",
      {
        ...completeFields,
        customer,
        address: "Sensitive Street",
        items: [{ ...completeItem, id: "sample", preset: 0, qty: 1 }],
      },
      worker,
    );
    const node = {
      caseId: item.id,
      protocol: id,
      scope: "pilot",
      point: "1",
      seq: customer === "Sample" ? 4 : 2,
      flags: 1,
      items: 1,
      id: randomUUID(),
      at: Date.now(),
    };
    expect(
      (
        await request.post(root + "decisions", { headers: office, data: node })
      ).status(),
    ).toBe(403);
    await post("decisions", node, worker);
    await post("decisions", node, worker);
    if (node.seq === 4) {
      const events = ["check.shown", "check.go_field", "check.edit"].map(
        (name) => ({
          id: randomUUID(),
          schema: "workflow-fatigue-v2",
          name,
          caseId: item.id,
          decisionId: node.id,
          at: Date.now(),
        }),
      );
      const data = {
        action: "events",
        studyId: "service-handover",
        labId: id,
        scope: "pilot",
        events,
      };
      expect(
        (await post("/api/research/v2/probe", data, worker)).recorded,
      ).toBe(3);
      expect(
        (await post("/api/research/v2/probe", data, worker)).recorded,
      ).toBe(0);
    }
    const url = "/api/cases/" + item.id + "/actions";
    const sent = await post(
      url,
      { action: "submit", serverVersion: item.serverVersion },
      worker,
    );
    if (["Sample", "Second"].includes(customer))
      await post(
        url,
        {
          action: "return",
          serverVersion: sent.serverVersion,
          payload: { field: "notes", text: "Check notes" },
        },
        office,
      );
  }
  const data = await get("summary");
  expect(data.flow).toMatchObject({
    submitted: 4,
    pending: 1,
    reviewed: 2,
    test: 1,
  });
  expect(data.rows[0]).toMatchObject({
    promptShown: true,
    promptResponse: "go_field",
    returned: 1,
    postPromptEdits: 1,
    effort: null,
  });
  expect(data.rows[1].promptShown).toBe(false);
  await post("snapshots", { id, stage: "pilot" });
  const snap = (await get("snapshots")).snapshots[0].id;
  // Exercise actual browser rendering after the threshold, including refresh and loss of research service.
  const field = await page.context().newPage();
  await field.addInitScript(
    (token) => sessionStorage.setItem("ct-tab-session-v1", token),
    worker.Authorization.slice(7),
  );
  const order = await post(
    "/api/cases",
    {
      ...completeFields,
      customer: "Fourth",
      address: "Site",
      items: [{ ...completeItem, id: "fourth", preset: 0, qty: 1 }],
    },
    worker,
  );
  const screen = "/?screen=worker-review&lang=zh-HK&id=" + order.id;
  const probe = () =>
    field.waitForResponse(
      (r) => r.url().endsWith("/v2/probe") && r.request().method() === "GET",
    );
  const loaded = probe();
  await field.goto(screen);
  expect((await (await loaded).json()).joined).toBe(true);
  const send = field.getByRole("button", {
    name: "確認服務單並提交",
    exact: true,
  });
  await send.click();
  await expect(field.getByRole("dialog", { name: "提交前核對" })).toBeVisible({
    timeout: 30000,
  });
  const second = probe();
  await field.reload();
  await second;
  await send.click();
  await field.getByRole("button", { name: "已核對，提交" }).click();
  await expect(
    field.getByRole("heading", { name: "已提交至維修部", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  const reviewer = await page.context().newPage();
  await reviewer.addInitScript(
    (token) => sessionStorage.setItem("ct-tab-session-v1", token),
    office.Authorization.slice(7),
  );
  await reviewer.goto("/?screen=office-case&lang=zh-HK&id=" + order.id);
  await reviewer.getByRole("button", { name: "領取任務", exact: true }).click();
  await expect(
    reviewer
      .getByTestId("case-review-header")
      .getByText("林晴", { exact: true }),
  ).toBeVisible({ timeout: 30000 });
  const saved = await (
    await request.get("/api/cases/" + order.id, { headers: office })
  ).json();
  await post(
    "/api/cases/" + order.id + "/actions",
    {
      action: "return",
      serverVersion: saved.serverVersion,
      payload: { field: "notes", text: "Check" },
    },
    office,
  );
  await expect
    .poll(async () => (await get("summary")).rows.at(-1)?.promptResponse, {
      timeout: 20000,
    })
    .toBe("confirmed");
  const broken = await post(
    "/api/cases",
    {
      ...completeFields,
      customer: "Offline probe",
      address: "Site",
      items: [{ ...completeItem, id: "other", preset: 0, qty: 1 }],
    },
    worker,
  );
  await field.route("**/api/research/v2/probe", (r) => r.abort());
  await field.goto("/?screen=worker-review&lang=zh-HK&id=" + broken.id);
  await send.click();
  await expect(
    field.getByRole("heading", { name: "已提交至維修部", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await field.close();
  await reviewer.close();
  const trace = (await get("behaviour")).at(-1);
  expect(trace.filter((n: string) => n === "check.shown")).toHaveLength(1);
  expect(trace.filter((n: string) => n === "decision")).toHaveLength(1);
  await settings.getByRole("button", { name: "退出研究" }).click();
  await expect(settings.getByText("目前未參與研究。")).toBeVisible({
    timeout: 20000,
  });
  expect((await get("participation", worker)).joined_at).toBeFalsy();
  expect((await get("summary")).rows).toHaveLength(0);
  expect((await get("summary?id=" + snap)).rows).toHaveLength(2);
  const zip = await JSZip.loadAsync(
    await (
      await request.get(root + "snapshots/export?id=" + snap, {
        headers: admin,
      })
    ).body(),
  );
  const raw = await zip.file("Research_Export/snapshot.json")!.async("string");
  expect(raw).not.toContain("Sensitive Street");
  expect(raw).not.toContain("91234567");
  expect(
    (
      await request.post(root + "mcda/export?id=" + snap, {
        headers: admin,
        data: {
          options: [
            { name: "ReturnRate", direction: "cost", weight: 1 },
            { name: "ReviewMinutes", direction: "cost", weight: 1 },
          ],
        },
      })
    ).ok(),
  ).toBeTruthy();
  const run = await post("mcda/calculate", {
    id: snap,
    save: true,
    options: ["ReturnRate", "ReviewMinutes"].map((name) => ({
      name,
      direction: "cost",
      weight: 1,
    })),
  });
  expect(run.result.methods.wsm).toHaveLength(2);
  expect(run.result.robustness.iterations).toBe(5000);
  await post("protocols/transition", { id, stage: "pilot", next: "locked" });
  expect(await get("summary")).toBeNull();
  await page.addInitScript(
    (token) => sessionStorage.setItem("ct-tab-session-v1", token),
    admin.Authorization.slice(7),
  );
  await page.goto("/research/lab");
  await expect(page.getByRole("heading", { name: "研究總覽" })).toBeVisible({
    timeout: 30000,
  });
  await page.locator("#snapshot").selectOption(snap);
  await expect(
    page.locator("svg[data-zr-dom-id],.lab-chart svg").first(),
  ).toBeVisible({ timeout: 30000 });
  await page.getByTestId("research-tab-analysis").click();
  await expect(page.locator("#snapshot")).toHaveValue(snap);
  await page.getByTestId("view-prompts").click();
  await expect(page.getByRole("heading", { name: "智能提示分析" })).toBeVisible(
    { timeout: 30000 },
  );
  await expect(page.locator(".lab-chart svg").nth(1)).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".lab-chart svg").nth(1)).toContainText("觸發");
  const rect = await page.locator(".lab-chart svg").nth(1).boundingBox();
  expect(rect?.height).toBeGreaterThan(200);
  expect(rect?.width).toBeGreaterThan(320);
  await page.screenshot({ path: "tmp/lab-smoke.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.body.scrollWidth <= innerWidth))
    .toBeTruthy();
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  for (const [group,keys] of Object.entries({
    overview:["pilot"], laboratory:["protocol","quality","participants"],
    reports:["export","health"], analysis:["effort","interaction","prompts","orders","statistics","mcda"]
  })) for (const key of keys) {
    await page.getByTestId("research-tab-"+group).click();
    await page.getByTestId("view-"+key).click();
    await expect(page.getByTestId("view-"+key)).toHaveAttribute("aria-current","page");
    await expect(page.locator(".lab h2").first()).toBeVisible({timeout:30000});
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  await expect(page.locator("#snapshot")).toHaveValue(snap);
  await page.locator("#snapshot").selectOption("");
  await expect(page.getByText("綜合得分", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.screenshot({ path: "tmp/mcda-preview.png", fullPage: true });
  expect(errors).toEqual([]);
});
