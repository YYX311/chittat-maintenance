import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  getResearchLaboratoryV1,
  getResearchOverviewV1,
  getResearchProcessMapV1,
  postResearchSnapshotRefreshV1,
} from "../src/api/v1/client.ts";
import { v1QueryKeys } from "../src/api/v1/queries.ts";
import {
  MOCK_RESEARCH_LABORATORY_EMPTY_RESPONSE,
  MOCK_RESEARCH_LABORATORY_MRT_ARM_RESPONSE,
  MOCK_RESEARCH_LABORATORY_PENDING_RESPONSE,
  MOCK_RESEARCH_LABORATORY_READY_RESPONSE,
  MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE,
  MOCK_RESEARCH_OVERVIEW_RESPONSE,
  MOCK_RESEARCH_PROCESS_MAP_EMPTY_RESPONSE,
  MOCK_RESEARCH_PROCESS_MAP_RESPONSE,
  MOCK_RESEARCH_SNAPSHOT_REFRESH_RESPONSE,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks.ts";
import { ResearchOverviewPanel, weeklyOverviewCsv } from "../src/features/research-workbench/ResearchOverviewPanel.tsx";
import { ResearchProcessMapPanel } from "../src/features/research-workbench/ResearchProcessMapPanel.tsx";
import { ResearchLaboratoryPanel } from "../src/features/research-workbench/ResearchLaboratoryPanel.tsx";

const root = new URL("../", import.meta.url);
const FORBIDDEN_SLA_KEY_RE = /(^sla|Sla|businessWaitingMinutes|Overdue$)/;

test("overview single-week and missing data are distinguished, and CSV retains counts and week dates", () => {
  const data = structuredClone(MOCK_RESEARCH_OVERVIEW_RESPONSE);
  data.northStarKpis.firstPassYield.weeklySparkline = [{ weekStart: "2026-11-23", value: 1, n: 1 }];
  data.northStarKpis.submitToConfirmMinutes.weeklySparkline = [{ weekStart: "2026-11-23", value: null, n: 0 }];
  data.northStarKpis.firstPassYield.label = '=HYPERLINK("external")';
  const html = renderToStaticMarkup(React.createElement(ResearchOverviewPanel, { data }));
  assert.match(html, /stroke-dasharray="4 4"/);
  assert.match(html, /資料累積中（n=1）/);
  assert.match(html, /資料累積中（n=0）/);
  assert.match(html, /2026-11-23 至 2026-11-29.*\(n=1\)/);
  assert.match(html, /data-testid="overview-weekly-csv"/);
  const csv = weeklyOverviewCsv(data);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes(`"'=HYPERLINK(""external"")","ratio",1,1\r\n`));
  assert.ok(csv.includes('"2026-11-23","2026-11-29"'));
  assert.ok(csv.includes('"minutes",,0\r\n'));
});

function collectObjectKeys(value, acc = new Set()) {
  if (!value || typeof value !== "object") return acc;
  if (Array.isArray(value)) {
    for (const item of value) collectObjectKeys(item, acc);
    return acc;
  }
  for (const [k, v] of Object.entries(value)) {
    acc.add(k);
    collectObjectKeys(v, acc);
  }
  return acc;
}

function assertNoSlaOrSnakeKeys(payload, label) {
  const keys = collectObjectKeys(payload);
  for (const key of keys) {
    assert.equal(
      FORBIDDEN_SLA_KEY_RE.test(key),
      false,
      `${label} must not contain SLA key: ${key}`,
    );
    assert.equal(
      key.includes("_"),
      false,
      `${label} must be 100% camelCase (found ${key})`,
    );
  }
}

test("Loop 8 v1 API clients (8.1-8.4) adhere strictly to camelCase contract, query params, and error codes", async () => {
  const requests = [];
  const transport = createMockV1Transport({
    onRequest: (path, init) => {
      requests.push({ path, method: init?.method ?? "GET", body: init?.body });
    },
  });

  // 8.1 Overview
  const overview = await getResearchOverviewV1(
    { from: "2026-10-29", to: "2026-11-27", excludeTest: "1" },
    { transport },
  );
  assert.equal(overview.rangeFrom, "2026-10-29");
  assert.equal(overview.rangeTo, "2026-11-27");
  assert.equal(overview.dataHealth.totalEpisodes, 48);
  assert.equal(overview.northStarKpis.firstPassYield.unit, "ratio");
  assert.equal(overview.weeklyInsights.length, 3);
  assertNoSlaOrSnakeKeys(overview, "GET /api/v1/research/overview");
  assert.match(
    requests[0].path,
    /^\/api\/v1\/research\/overview\?from=2026-10-29&to=2026-11-27&excludeTest=1$/,
  );

  // 8.2 Process Map
  const processMap = await getResearchProcessMapV1(
    { from: "2026-10-29", to: "2026-11-27", excludeTest: "1" },
    { transport },
  );
  assert.equal(processMap.dfgNodes.length, 5);
  assert.equal(processMap.dfgEdges.some((e) => e.isBottleneck), true);
  assert.equal(processMap.dfgEdges.some((e) => e.isReturnLoop), true);
  assert.equal(processMap.spcControlChart.points.length, 6);
  assert.equal(processMap.survivalCurve.rightCensoredCount, 7);
  assertNoSlaOrSnakeKeys(processMap, "GET /api/v1/research/process-map");
  assert.match(
    requests[1].path,
    /^\/api\/v1\/research\/process-map\?from=2026-10-29&to=2026-11-27&excludeTest=1$/,
  );

  // 8.3 Laboratory (ready & pendingBatch)
  const labReady = await getResearchLaboratoryV1(
    { from: "2026-10-01", to: "2026-11-27", excludeTest: "1" },
    { transport },
  );
  assert.equal(labReady.snapshotStatus, "ready");
  assert.equal(labReady.hypotheses.length, 4);
  assert.equal(labReady.shadowRiskModel.deploymentMode, "shadowOnly");
  assertNoSlaOrSnakeKeys(labReady, "GET /api/v1/research/laboratory (ready)");

  const pendingTransport = createMockV1Transport({
    laboratorySnapshotStatus: "pendingBatch",
  });
  const labPending = await getResearchLaboratoryV1(
    { from: "2026-10-01", to: "2026-11-27" },
    { transport: pendingTransport },
  );
  assert.equal(labPending.snapshotStatus, "pendingBatch");
  assert.equal(labPending.computedAt, null);
  assertNoSlaOrSnakeKeys(labPending, "GET /api/v1/research/laboratory (pending)");

  // 8.4 Snapshot Refresh
  const refreshBody = {
    rangeFrom: "2026-10-01",
    rangeTo: "2026-11-27",
    excludeTest: true,
  };
  const refreshRes = await postResearchSnapshotRefreshV1(refreshBody, {
    transport,
  });
  assert.equal(refreshRes.status, "queued");
  assert.equal(refreshRes.dispatchMode, "webhookDispatched");
  assertNoSlaOrSnakeKeys(refreshBody, "POST /api/v1/research/snapshots/refresh req");
  assertNoSlaOrSnakeKeys(refreshRes, "POST /api/v1/research/snapshots/refresh res");

  // Error handling: 400 (>93 days on overview), 403 (non-admin), 429 (refresh in progress)
  await assert.rejects(
    () =>
      getResearchOverviewV1(
        { from: "2026-01-01", to: "2026-06-01" },
        { transport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 400 &&
      err.errorCode === "INVALID_DATE_RANGE",
  );

  const nonAdminTransport = createMockV1Transport({ researchAdmin: false });
  await assert.rejects(
    () =>
      getResearchProcessMapV1(
        { from: "2026-10-29", to: "2026-11-27" },
        { transport: nonAdminTransport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 403 &&
      err.errorCode === "RESEARCH_ADMIN_ONLY",
  );

  const rateLimitedTransport = createMockV1Transport({
    refreshAlreadyInProgress: true,
  });
  await assert.rejects(
    () =>
      postResearchSnapshotRefreshV1(refreshBody, {
        transport: rateLimitedTransport,
      }),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 429 &&
      err.errorCode === "REFRESH_ALREADY_IN_PROGRESS",
  );

  // Query keys
  assert.deepEqual(
    v1QueryKeys.researchOverview({ from: "2026-10-29", to: "2026-11-27" }).slice(0, 3),
    ["v1", "research", "overview"],
  );
  assert.deepEqual(
    v1QueryKeys.researchProcessMap({ from: "2026-10-29", to: "2026-11-27" }).slice(0, 3),
    ["v1", "research", "processMap"],
  );
  assert.deepEqual(
    v1QueryKeys.researchLaboratory({ from: "2026-10-29", to: "2026-11-27" }).slice(0, 3),
    ["v1", "research", "laboratory"],
  );
});

test("L1 ResearchOverviewPanel renders all 4 UI states, Data Health Bar, 4 KPI sparklines, and 3 insights with tab jumps", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(ResearchOverviewPanel, { isLoading: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(ResearchOverviewPanel, {
      data: MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE,
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(ResearchOverviewPanel, {
      error: {
        errorCode: "INVALID_DATE_RANGE",
        message: "請選擇 1 至 93 日的期間。",
      },
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /INVALID_DATE_RANGE/);
  assert.match(errorHtml, /請選擇 1 至 93 日的期間/);
  assert.match(errorHtml, /overview-retry-btn/);

  const successHtml = renderToStaticMarkup(
    React.createElement(ResearchOverviewPanel, {
      data: MOCK_RESEARCH_OVERVIEW_RESPONSE,
      onNavigateTab: () => {},
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /overview-data-health-bar/);
  assert.match(successHtml, /93\.8%/);
  assert.match(successHtml, /overview-health-warnings/);
  assert.match(successHtml, /kpi-card-firstPassYield/);
  assert.match(successHtml, /kpi-card-submitToConfirmMinutes/);
  assert.match(successHtml, /kpi-card-fieldToInvoiceHours/);
  assert.match(successHtml, /kpi-card-returnedEpisodeCount/);
  assert.equal((successHtml.match(/kpi-sparkline-svg/g) ?? []).length, 4);
  assert.match(successHtml, /insight-jump-processMap/);
  assert.match(successHtml, /insight-jump-codings/);
  assert.match(successHtml, /insight-jump-laboratory/);
});

test("L2 ResearchProcessMapPanel renders all 4 UI states, SVG DFG with edge drawer, variants, SPC p-chart, and KM survival curve", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(ResearchProcessMapPanel, { isLoading: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(ResearchProcessMapPanel, {
      data: MOCK_RESEARCH_PROCESS_MAP_EMPTY_RESPONSE,
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(ResearchProcessMapPanel, {
      error: {
        errorCode: "RESEARCH_ADMIN_ONLY",
        message: "此功能僅限授權研究管理員存取。",
      },
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /RESEARCH_ADMIN_ONLY/);
  assert.match(errorHtml, /process-map-retry-btn/);

  const successHtml = renderToStaticMarkup(
    React.createElement(ResearchProcessMapPanel, {
      data: MOCK_RESEARCH_PROCESS_MAP_RESPONSE,
      initialSelectedEdgeId: "submitted->returned",
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /dfg-node-fieldFill/);
  assert.match(successHtml, /dfg-node-issued/);
  assert.match(successHtml, /data-bottleneck="true"/);
  assert.match(successHtml, /data-return-loop="true"/);
  // Slide-over edge drawer with Top 3 reasons, fields, and pseudonymized aliases
  assert.match(successHtml, /data-testid="dfg-edge-drawer"/);
  assert.match(successHtml, /blurryPhoto/);
  assert.match(successHtml, /completedAt/);
  assert.match(successHtml, /CASE-0018/);
  // Variants
  assert.match(successHtml, /理想直通路徑/);
  // SPC p-chart with exactBinomial dashed badge and red outOfControl point
  assert.match(successHtml, /spc-p-chart/);
  assert.match(successHtml, /spc-exact-binomial-badge/);
  assert.match(successHtml, /data-out-of-control="true"/);
  // KM survival curve with right-censored ticks
  assert.match(successHtml, /km-survival-curve/);
  assert.match(successHtml, /2\.75h/);
  assert.match(successHtml, /km-censored-tick/);
});

test("L3 ResearchLaboratoryPanel renders all 4 UI states, ready/pendingBatch, H1-H4 progress & Bayesian details, MRT summary, and shadow model cold-start & mrtArm", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, { isLoading: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, {
      data: MOCK_RESEARCH_LABORATORY_EMPTY_RESPONSE,
      onRequestRefresh: () => {},
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, {
      error: {
        errorCode: "SERVICE_UNAVAILABLE",
        message: "系統暫時繁忙，請稍後重試。",
      },
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /SERVICE_UNAVAILABLE/);

  // Ready + shadowOnly cold-start + 429 refresh notice
  const readyHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, {
      data: MOCK_RESEARCH_LABORATORY_READY_RESPONSE,
      onRequestRefresh: () => {},
      refreshResult: MOCK_RESEARCH_SNAPSHOT_REFRESH_RESPONSE,
      refreshError: {
        errorCode: "REFRESH_ALREADY_IN_PROGRESS",
        message: "相同期間的分析任務正在計算中，請稍候刷新查看。",
      },
    }),
  );
  assert.match(readyHtml, /data-ui-state="success"/);
  assert.match(readyHtml, /data-snapshot-status="ready"/);
  assert.match(readyHtml, /hypothesis-card-H1/);
  assert.match(readyHtml, /hypothesis-card-H4/);
  assert.match(readyHtml, /bayesian-details-H4/);
  assert.match(readyHtml, /role="progressbar"/);
  assert.match(readyHtml, /shadowOnly/);
  assert.match(readyHtml, /48 \/ 200/);
  assert.match(readyHtml, /laboratory-mrt-card/);
  assert.match(readyHtml, /shadow-shap-list/);
  assert.match(readyHtml, /laboratory-refresh-status/);
  assert.match(readyHtml, /REFRESH_ALREADY_IN_PROGRESS/);

  // pendingBatch state
  const pendingHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, {
      data: MOCK_RESEARCH_LABORATORY_PENDING_RESPONSE,
      onRequestRefresh: () => {},
    }),
  );
  assert.match(pendingHtml, /data-snapshot-status="pendingBatch"/);

  const exploratoryHtml = renderToStaticMarkup(React.createElement(ResearchLaboratoryPanel, {
    data: {
      ...MOCK_RESEARCH_LABORATORY_READY_RESPONSE,
      algoVersion: "beta-binomial-exploratory-v1",
    },
  }));
  assert.match(exploratoryHtml, /Beta–Binomial 兩組探索性比較/);
  assert.match(exploratoryHtml, /95% 等尾可信區間/);
  assert.doesNotMatch(exploratoryHtml, /貝葉斯分層|95% HDI/);

  // mrtArm promoted shadow model with calibration SVG
  const mrtArmHtml = renderToStaticMarkup(
    React.createElement(ResearchLaboratoryPanel, {
      data: MOCK_RESEARCH_LABORATORY_MRT_ARM_RESPONSE,
    }),
  );
  assert.match(mrtArmHtml, /mrtArm/);
  assert.match(mrtArmHtml, /0\.784/);
  assert.match(mrtArmHtml, /0\.142/);
  assert.match(mrtArmHtml, /shadow-calibration-svg/);
});

test("ResearchWorkbenchShell wires three primary behavioral views, auth gate, and studio.module.css fixes >900px grey background cutoff", async () => {
  const shellSource = await readFile(
    new URL("src/features/research-workbench/ResearchWorkbenchShell.tsx", root),
    "utf8",
  );
  assert.match(shellSource, /label: "行為觀察"/);
  assert.match(shellSource, /label: "因素分析"/);
  assert.match(shellSource, /label: "AI 訓練資料"/);
  assert.doesNotMatch(shellSource, />MCDA<|label: "研究實驗室"|label: "流程監測"/);
  assert.match(shellSource, /ResearchCodingExportWorkbench/);
  assert.match(shellSource, /useResearchOverviewV1/);
  assert.match(shellSource, /useResearchProcessMapV1/);
  assert.match(shellSource, /useResearchLaboratoryV1/);
  assert.match(shellSource, /useRefreshResearchSnapshotV1/);
  assert.match(shellSource, /data-testid="research-auth-gate"/);
  assert.match(shellSource, /返回業務系統/);
  assert.match(shellSource, /signInPhone/);

  // Verify studio.module.css >900px background cutoff fix
  const studioCss = await readFile(
    new URL("app/research/studio.module.css", root),
    "utf8",
  );
  assert.match(studioCss, /min-height:\s*100vh/);
  assert.match(studioCss, /background-size:\s*100% 100%/);
  assert.match(studioCss, /background-attachment:\s*scroll/);

  // Verify app/research/page.tsx mounts ResearchWorkbenchShell
  const pageTsx = await readFile(
    new URL("app/research/page.tsx", root),
    "utf8",
  );
  assert.match(pageTsx, /ResearchWorkbenchShell/);
});
