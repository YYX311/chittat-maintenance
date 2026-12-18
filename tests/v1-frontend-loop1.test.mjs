import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  createCaseV1,
  fetchCaseDetailV1,
  fetchWorkspaceV1,
  getCachedWorkspaceV1Etag,
  resetWorkspaceV1Cache,
  setApiV1Transport,
} from "../src/api/v1/client";
import {
  MOCK_CASE_DETAIL_OFFICE,
  MOCK_ERROR_ENVELOPE,
  MOCK_OFFICE_WORKSPACE,
  MOCK_PRICE_CATALOG,
  MOCK_WORKER_WORKSPACE,
  createMockCaseDetailFromRequest,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks";
import {
  deriveFallbackBallState,
  formatWaitingMinutes,
} from "../src/features/handover-ball/ballState";
import { HandoverBallBadge } from "../src/features/handover-ball/HandoverBallBadge";
import {
  CaseListEmptyState,
  CaseListErrorState,
  CaseListLoadingState,
} from "../src/features/case-list/CaseStateViews";
import { OfficeTaskPanel } from "../src/features/case-list/OfficeTaskPanel";
import { WorkerTaskPanel } from "../src/features/case-list/WorkerTaskPanel";
import {
  sortOfficeCases,
  splitWorkerCases,
} from "../src/features/case-list/sorting";
import {
  fetchCaseDetailWithReviewFlag,
  shouldMarkReviewOpened,
} from "../src/features/case-form/useCaseDetailV1";
import {
  buildCreateCaseV1Payload,
  createDraftCaseV1,
  generateClientIdV4,
  isUuidV4,
} from "../src/features/case-form/createCaseV1";
import {
  getPriceCatalogItem,
  indexPriceCatalogByPreset,
  listActivePriceCatalog,
} from "../src/features/pricing/priceCatalog";

const EXPECTED_BALL_STATE_KEYS = [
  "ballOwnerName",
  "ballOwnerRole",
  "ballOwnerUserId",
  "nextActionCode",
  "nextActionLabel",
  "stageEnteredAt",
  "stageLabel",
  "waitingMinutes",
];

const EXPECTED_CASE_DETAIL_KEYS = [
  "address",
  "approvedAt",
  "ballState",
  "brand",
  "chargeAmount",
  "completedAt",
  "contact",
  "contractRef",
  "coverage",
  "coverageNotes",
  "createdAt",
  "createdById",
  "createdByName",
  "customer",
  "customerType",
  "date",
  "discountAmount",
  "entryNo",
  "feedbackItems",
  "flat",
  "floor",
  "id",
  "imported",
  "inPlaceCorrections",
  "invoiceDate",
  "invoiceRef",
  "issuedAt",
  "items",
  "lastConfirmedById",
  "lastConfirmedByName",
  "lastEditedById",
  "lastEditedByName",
  "ledger",
  "material",
  "notes",
  "occupant",
  "owner",
  "ownerUserId",
  "paymentTerms",
  "phone",
  "photos",
  "priceDrafts",
  "projectCode",
  "projectId",
  "projectName",
  "ref",
  "remark",
  "remarkTemplate",
  "rev",
  "serverVersion",
  "serviceNo",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "source",
  "startedAt",
  "status",
  "submittedAt",
  "technician",
  "timeConfirmed",
  "tower",
  "updatedAt",
  "versionMeta",
];

function collectAllObjectKeys(value, path = "$", acc = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectAllObjectKeys(item, `${path}[${index}]`, acc),
    );
    return acc;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      acc.push({ key, path: `${path}.${key}` });
      collectAllObjectKeys(nested, `${path}.${key}`, acc);
    }
  }
  return acc;
}

test("contract compliance: all mock payloads are 100% camelCase with zero SLA fields and exact schemas", () => {
  const createdMock = createMockCaseDetailFromRequest(
    {
      clientId: "9b2f7c10-3333-4444-8555-666677778888",
      date: "2026-11-27",
      customerType: "property",
      address: "嘉享灣",
    },
    "worker",
  );

  const payloads = [
    MOCK_OFFICE_WORKSPACE,
    MOCK_WORKER_WORKSPACE,
    MOCK_CASE_DETAIL_OFFICE,
    MOCK_ERROR_ENVELOPE,
    createdMock,
  ];

  const forbiddenSlaRe = /(sla|overdue|businessWaitingMinutes)/i;

  for (const payload of payloads) {
    const keys = collectAllObjectKeys(payload);
    for (const { key, path } of keys) {
      assert.equal(
        key.includes("_"),
        false,
        `Found non-camelCase snake_case key ${path}`,
      );
      assert.doesNotMatch(
        key,
        forbiddenSlaRe,
        `Found forbidden SLA key ${path}`,
      );
    }
  }

  for (const item of [
    ...MOCK_OFFICE_WORKSPACE.cases,
    ...MOCK_WORKER_WORKSPACE.cases,
    MOCK_CASE_DETAIL_OFFICE,
    createdMock,
  ]) {
    assert.deepEqual(
      Object.keys(item.ballState).sort(),
      EXPECTED_BALL_STATE_KEYS,
    );
  }

  assert.deepEqual(
    Object.keys(MOCK_CASE_DETAIL_OFFICE).sort(),
    EXPECTED_CASE_DETAIL_KEYS,
  );
  assert.deepEqual(Object.keys(createdMock).sort(), EXPECTED_CASE_DETAIL_KEYS);
  assert.equal(MOCK_OFFICE_WORKSPACE.schemaVersion, 5);
  assert.equal(MOCK_WORKER_WORKSPACE.schemaVersion, 5);
});

test("fetchWorkspaceV1 sends If-None-Match and reuses cached response cleanly on HTTP 304", async () => {
  resetWorkspaceV1Cache();
  const requests = [];
  const transport = createMockV1Transport({
    role: "office",
    scenario: "success",
    etag: 'W/"ws-office-test-v1"',
    onRequest: (path, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
        path,
        ifNoneMatch: headers.get("If-None-Match"),
      });
    },
  });

  const first = await fetchWorkspaceV1({
    statusFilter: "all",
    conditional: true,
    transport,
  });
  assert.equal(first.schemaVersion, 5);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, "/api/v1/workspace?statusFilter=all");
  assert.equal(requests[0].ifNoneMatch, null);
  assert.equal(getCachedWorkspaceV1Etag("all"), 'W/"ws-office-test-v1"');

  const second = await fetchWorkspaceV1({
    statusFilter: "all",
    conditional: true,
    transport,
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].ifNoneMatch, 'W/"ws-office-test-v1"');
  assert.deepEqual(second, first);

  resetWorkspaceV1Cache();
});

test("fetchWorkspaceV1 mock transport supports error scenario with typed ApiV1Error envelope", async () => {
  resetWorkspaceV1Cache();
  const transport = createMockV1Transport({
    role: "office",
    scenario: "error",
    errorStatus: 503,
    errorEnvelope: MOCK_ERROR_ENVELOPE,
  });

  await assert.rejects(
    () => fetchWorkspaceV1({ transport }),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 503);
      assert.equal(err.errorCode, "SERVICE_UNAVAILABLE");
      assert.equal(err.message, "系統暫時繁忙，請稍後重試。");
      assert.equal(err.requestId, "req-mock-503-0001");
      assert.deepEqual(err.details.invalidFields, []);
      return true;
    },
  );
});

test("fetchWorkspaceV1 mock transport supports empty scenario and loading abort", async () => {
  resetWorkspaceV1Cache();
  const emptyTransport = createMockV1Transport({
    role: "worker",
    scenario: "empty",
  });
  const emptyData = await fetchWorkspaceV1({ transport: emptyTransport });
  assert.equal(emptyData.cases.length, 0);
  assert.equal(emptyData.summaryCounts.submitted, 0);

  const loadingTransport = createMockV1Transport({
    role: "office",
    scenario: "loading",
    loadingDelayMs: 5_000,
  });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 15);
  await assert.rejects(
    () =>
      fetchWorkspaceV1({
        transport: loadingTransport,
        signal: controller.signal,
      }),
    (err) => err instanceof ApiV1Error,
  );
});

test("fetchCaseDetailV1 appends markReviewOpened=true only when office/manager opens submitted case", async () => {
  const seenPaths = [];
  const transport = createMockV1Transport({
    role: "office",
    scenario: "success",
    onRequest: (path) => seenPaths.push(path),
  });

  assert.equal(shouldMarkReviewOpened("office", "submitted"), true);
  assert.equal(shouldMarkReviewOpened("manager", "submitted"), true);
  assert.equal(shouldMarkReviewOpened("office", "draft"), false);
  assert.equal(shouldMarkReviewOpened("worker", "submitted"), false);

  const detailReviewed = await fetchCaseDetailWithReviewFlag(
    MOCK_CASE_DETAIL_OFFICE.id,
    "office",
    "submitted",
    { transport },
  );
  assert.equal(detailReviewed.id, MOCK_CASE_DETAIL_OFFICE.id);
  assert.equal(
    seenPaths[0],
    `/api/v1/cases/${MOCK_CASE_DETAIL_OFFICE.id}?markReviewOpened=true`,
  );

  await fetchCaseDetailWithReviewFlag(
    MOCK_CASE_DETAIL_OFFICE.id,
    "office",
    "draft",
    { transport },
  );
  assert.equal(seenPaths[1], `/api/v1/cases/${MOCK_CASE_DETAIL_OFFICE.id}`);

  await fetchCaseDetailV1(MOCK_CASE_DETAIL_OFFICE.id, {
    markReviewOpened: true,
    transport,
  });
  assert.equal(
    seenPaths[2],
    `/api/v1/cases/${MOCK_CASE_DETAIL_OFFICE.id}?markReviewOpened=true`,
  );
});

test("createCaseV1 and createDraftCaseV1 enforce UUID v4 clientId and worker project field stripping", async () => {
  const generatedId = generateClientIdV4();
  assert.equal(isUuidV4(generatedId), true);

  const workerPayload = buildCreateCaseV1Payload(
    {
      date: "2026-11-27",
      customerType: "property",
      address: "嘉享灣",
      projectId: "8e1c2f90-2222-4333-9444-555566667777",
      projectCode: "KHW-2026",
    },
    "worker",
  );
  assert.equal(isUuidV4(workerPayload.clientId), true);
  assert.equal(workerPayload.projectId, null);
  assert.equal(workerPayload.projectCode, "");

  const officePayload = buildCreateCaseV1Payload(
    {
      clientId: generatedId,
      date: "2026-11-27",
      customerType: "owner",
      projectId: "8e1c2f90-2222-4333-9444-555566667777",
      projectCode: "KHW-2026",
    },
    "office",
  );
  assert.equal(officePayload.clientId, generatedId);
  assert.equal(
    officePayload.projectId,
    "8e1c2f90-2222-4333-9444-555566667777",
  );
  assert.equal(officePayload.projectCode, "KHW-2026");

  const transport = createMockV1Transport({ role: "worker" });
  const created = await createDraftCaseV1(
    { date: "2026-11-27", customerType: "property", address: "嘉享灣" },
    "worker",
    { transport },
  );
  assert.equal(created.status, "editing");
  assert.equal(created.serverVersion, 0);
  assert.equal(created.ballState.ballOwnerRole, "worker");

  setApiV1Transport(transport);
  try {
    const viaDefault = await createCaseV1(workerPayload);
    assert.equal(viaDefault.id, workerPayload.clientId);
  } finally {
    setApiV1Transport(null);
  }
});

test("HandoverBallBadge formats natural waiting durations and renders role-specific non-SLA badges", () => {
  assert.equal(formatWaitingMinutes(0, "zh-HK"), "< 1 分鐘");
  assert.equal(formatWaitingMinutes(45, "zh-HK"), "45 分鐘");
  assert.equal(formatWaitingMinutes(310, "zh-HK"), "5 小時 10 分鐘");
  assert.equal(formatWaitingMinutes(51 * 60, "zh-HK"), "2 天 3 小時");
  assert.equal(formatWaitingMinutes(310, "en"), "5 hr 10 min");

  const workerHtml = renderToStaticMarkup(
    React.createElement(HandoverBallBadge, {
      ballState: MOCK_OFFICE_WORKSPACE.cases[4].ballState,
      lang: "zh-HK",
    }),
  );
  assert.match(workerHtml, /ball-role-worker/);
  assert.match(workerHtml, /待師傅處理 · 楊師傅/);
  assert.match(workerHtml, /已停留 8 小時 30 分鐘/);

  const officeHtml = renderToStaticMarkup(
    React.createElement(HandoverBallBadge, {
      ballState: MOCK_OFFICE_WORKSPACE.cases[0].ballState,
      lang: "zh-HK",
    }),
  );
  assert.match(officeHtml, /ball-role-office/);
  assert.match(officeHtml, /維修部處理中/);
  assert.match(officeHtml, /已停留 5 小時 10 分鐘/);

  const issuedHtml = renderToStaticMarkup(
    React.createElement(HandoverBallBadge, {
      ballState: MOCK_OFFICE_WORKSPACE.cases[5].ballState,
      lang: "zh-HK",
    }),
  );
  assert.match(issuedHtml, /ball-role-none/);
  assert.match(issuedHtml, /已完成單據簽發/);
  assert.doesNotMatch(issuedHtml, /已停留/);

  const fallback = deriveFallbackBallState(
    {
      id: "fallback-1",
      status: "submitted",
      updatedAt: "2026-11-27T05:30:00.000Z",
    },
    new Date("2026-11-27T06:30:00.000Z"),
  );
  assert.equal(fallback.ballOwnerRole, "office");
  assert.equal(fallback.waitingMinutes, 60);
  assert.equal(fallback.nextActionCode, "reviewCase");
});

test("Office and Worker sorting/grouping follow status priority and natural waitingMinutes descending", () => {
  const sortedOffice = sortOfficeCases(MOCK_OFFICE_WORKSPACE.cases);
  assert.deepEqual(
    sortedOffice.map((c) => `${c.status}:${c.ballState.waitingMinutes}`),
    [
      "submitted:720",
      "submitted:310",
      "revision:150",
      "draft:45",
      "needsInfo:510",
      "issued:0",
    ],
  );

  const workerGroups = splitWorkerCases(MOCK_WORKER_WORKSPACE.cases);
  assert.equal(workerGroups.needsInfo.length, 1);
  assert.equal(workerGroups.needsInfo[0].status, "needsInfo");
  assert.equal(workerGroups.drafts.length, 1);
  assert.equal(workerGroups.drafts[0].status, "editing");
  assert.deepEqual(
    workerGroups.inProgressAndCompleted.map((c) => c.status),
    ["submitted", "issued"],
  );
});

test("UI panels render all 4 explicit states: Loading, Empty, Error (with errorCode + message + Retry), and Success", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(OfficeTaskPanel, {
      isLoading: true,
      summaryCounts: MOCK_OFFICE_WORKSPACE.summaryCounts,
      cases: [],
      activeStatusFilter: "pending",
      onSelectStatus: () => {},
      onOpenCase: () => {},
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /aria-busy="true"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(OfficeTaskPanel, {
      isLoading: false,
      summaryCounts: {
        submitted: 0,
        revision: 0,
        draft: 0,
        needsInfo: 0,
        approvedPendingIssue: 0,
      },
      cases: [],
      activeStatusFilter: "pending",
      onSelectStatus: () => {},
      onOpenCase: () => {},
      onCreateCase: () => {},
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /建立任務/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(OfficeTaskPanel, {
      isLoading: false,
      error: new ApiV1Error(503, MOCK_ERROR_ENVELOPE),
      onRetry: () => {},
      summaryCounts: MOCK_OFFICE_WORKSPACE.summaryCounts,
      cases: [],
      activeStatusFilter: "pending",
      onSelectStatus: () => {},
      onOpenCase: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /SERVICE_UNAVAILABLE/);
  assert.match(errorHtml, /系統暫時繁忙，請稍後重試。/);
  assert.match(errorHtml, /重試/);

  const officeSuccessHtml = renderToStaticMarkup(
    React.createElement(OfficeTaskPanel, {
      isLoading: false,
      summaryCounts: MOCK_OFFICE_WORKSPACE.summaryCounts,
      cases: MOCK_OFFICE_WORKSPACE.cases,
      activeStatusFilter: "pending",
      onSelectStatus: () => {},
      onOpenCase: () => {},
    }),
  );
  assert.match(officeSuccessHtml, /data-ui-state="success"/);
  assert.match(officeSuccessHtml, /handover-ball-badge/);
  assert.match(officeSuccessHtml, /data-summary-card="submitted"/);
  assert.match(officeSuccessHtml, /data-summary-card="needsInfo"/);

  const workerSuccessHtml = renderToStaticMarkup(
    React.createElement(WorkerTaskPanel, {
      isLoading: false,
      cases: MOCK_WORKER_WORKSPACE.cases,
      onOpenCase: () => {},
    }),
  );
  assert.match(workerSuccessHtml, /data-worker-section="needsInfo"/);
  assert.match(workerSuccessHtml, /待改欄位：2 項/);
  assert.match(
    workerSuccessHtml,
    /data-worker-section="inProgressAndCompleted"/,
  );
  assert.match(workerSuccessHtml, /維修部覆核中 · 暫無需操作/);

  // Standalone state views sanity check
  assert.match(
    renderToStaticMarkup(React.createElement(CaseListLoadingState, {})),
    /aria-busy="true"/,
  );
  assert.match(
    renderToStaticMarkup(
      React.createElement(CaseListEmptyState, { title: "空列表" }),
    ),
    /空列表/,
  );
  assert.match(
    renderToStaticMarkup(
      React.createElement(CaseListErrorState, {
        error: MOCK_ERROR_ENVELOPE,
        onRetry: () => {},
      }),
    ),
    /SERVICE_UNAVAILABLE/,
  );
});

test("priceCatalog read-only helper indexes active presets from GET /api/v1/workspace", () => {
  const index = indexPriceCatalogByPreset(MOCK_PRICE_CATALOG);
  const cleanItem = getPriceCatalogItem(index, 8);
  assert.ok(cleanItem);
  assert.equal(cleanItem.defaultUnitPrice, "650.00");
  assert.equal(cleanItem.unit, "部");
  assert.equal(getPriceCatalogItem(index, 99), null);

  const cleanOnly = listActivePriceCatalog(MOCK_PRICE_CATALOG, "clean");
  assert.equal(cleanOnly.length, 1);
  assert.equal(cleanOnly[0].preset, 8);
});
