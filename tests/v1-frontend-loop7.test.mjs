import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  exportResearchDatasetV1,
  postHandoverCodingV1,
  postResearchTelemetryV1,
} from "../src/api/v1/client.ts";
import { v1QueryKeys } from "../src/api/v1/queries.ts";
import {
  MOCK_CODING_SAMPLES,
  MOCK_CORRECTION_TRIPLES_EXPORT_RESPONSE,
  MOCK_EPISODES_EXPORT_RESPONSE,
  MOCK_INITIAL_AGREEMENT_STATS,
  MOCK_INVALID_EXPORT_RANGE_ERROR,
  MOCK_OCEL2_EXPORT_RESPONSE,
  MOCK_RESEARCH_ADMIN_ONLY_ERROR,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks.ts";
import {
  TELEMETRY_EVENT_NAMES,
  TELEMETRY_MAX_BATCH_SIZE,
  TELEMETRY_SCHEMA_VERSION,
  TELEMETRY_STUDY_ID,
  createApiErrorEvent,
  createFieldRefillEvent,
  createMrtCheckEvent,
  createOfflineEvent,
  createQueuedOfflineEvent,
  createReconnectEvent,
  createSlowRequestEvent,
  createStepLeaveEvent,
  createSurveyEffortEvent,
  createSurveyFatigueEvent,
  createSurveyShownEvent,
  createSurveySkippedEvent,
  createTelemetryCollector,
  createValidationBlockEvent,
} from "../src/features/research-events/telemetryCollector.ts";
import { DoubleBlindCodingPanel } from "../src/features/research-events/DoubleBlindCodingPanel.tsx";
import {
  DatasetExportPanel,
  formatDatasheetMarkdown,
  validateExportRange,
} from "../src/features/research-events/DatasetExportPanel.tsx";

const root = new URL("../", import.meta.url);
const FORBIDDEN_SLA_KEY_RE = /(^sla|Sla|businessWaitingMinutes|Overdue$)/;
const SAMPLE_CASE_ID = "3fa85f64-5717-4562-b3fc-2c963f66afa6";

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

test("telemetryCollector supports exact 16 event names, schemaVersion 2, batching <=40, and graceful 429 budget stop", async () => {
  assert.equal(TELEMETRY_STUDY_ID, "service-handover");
  assert.equal(TELEMETRY_SCHEMA_VERSION, 2);
  assert.equal(TELEMETRY_MAX_BATCH_SIZE, 40);
  assert.equal(TELEMETRY_EVENT_NAMES.length, 16);

  // Verify helper constructors & thresholds
  assert.equal(createStepLeaveEvent(SAMPLE_CASE_ID, "worker-basic", 500), null);
  const stepEvt = createStepLeaveEvent(SAMPLE_CASE_ID, "worker-basic", 2400);
  assert.equal(stepEvt?.schemaVersion, 2);
  assert.equal(stepEvt?.eventName, "form.stepLeave");
  assert.equal(stepEvt?.activeDurationMs, 2400);
  assert.equal(Object.keys(stepEvt).length, 11);

  assert.equal(createSlowRequestEvent(SAMPLE_CASE_ID, 1499), null);
  const slowEvt = createSlowRequestEvent(SAMPLE_CASE_ID, 1850);
  assert.equal(slowEvt?.eventName, "net.slowRequest");
  assert.equal(slowEvt?.activeDurationMs, 1850);

  assert.equal(createSurveyEffortEvent(SAMPLE_CASE_ID, 1, 10), null);
  assert.equal(createSurveyEffortEvent(SAMPLE_CASE_ID, 1, 5)?.ratingValue, 5);
  assert.equal(createSurveyFatigueEvent(SAMPLE_CASE_ID, 1, 8), null);
  assert.equal(createSurveyFatigueEvent(SAMPLE_CASE_ID, 1, 4)?.ratingValue, 4);
  assert.equal(createSurveyShownEvent(SAMPLE_CASE_ID, 1)?.eventName, "survey.shown");
  assert.equal(createSurveySkippedEvent(SAMPLE_CASE_ID, 1)?.eventName, "survey.skipped");
  assert.equal(createValidationBlockEvent(SAMPLE_CASE_ID, "worker-basic", "phone")?.eventName, "form.validationBlock");
  assert.equal(createFieldRefillEvent(SAMPLE_CASE_ID, "worker-work", "model")?.eventName, "form.fieldRefill");
  assert.equal(createOfflineEvent(SAMPLE_CASE_ID)?.eventName, "net.offline");
  assert.equal(createReconnectEvent(SAMPLE_CASE_ID)?.eventName, "net.reconnect");
  assert.equal(createApiErrorEvent(SAMPLE_CASE_ID, "VERSION_CONFLICT")?.errorCode, "VERSION_CONFLICT");
  assert.equal(createQueuedOfflineEvent(SAMPLE_CASE_ID)?.eventName, "pwa.queuedOffline");
  assert.equal(
    createMrtCheckEvent(SAMPLE_CASE_ID, "check.assigned", {
      stepKey: "check",
      riskCount: 3,
    })?.ratingValue,
    3,
  );

  // Batching > 40 events splits into chunks of 40 + 5
  const requestSizes = [];
  const transport = createMockV1Transport({
    role: "worker",
    onRequest: (path, init) => {
      if (path === "/api/v1/research/telemetry" && init?.body) {
        const parsed = JSON.parse(String(init.body));
        requestSizes.push(parsed.events.length);
      }
    },
  });

  const collector = createTelemetryCollector({
    workspaceRole: "worker",
    transport,
    flushDelayMs: 60_000,
  });
  for (let i = 0; i < 45; i += 1) {
    collector.enqueue(
      createOfflineEvent(SAMPLE_CASE_ID, {
        id: `batch-evt-${String(i).padStart(4, "0")}`,
      }),
    );
  }
  await collector.flush();
  collector.dispose();
  assert.deepEqual(requestSizes, [40, 5]);
  assert.equal(collector.getSnapshot().flushedCount, 45);
  assert.equal(collector.getSnapshot().budgetExhausted, false);

  // 429 TELEMETRY_DAILY_BUDGET_EXCEEDED stops flushing gracefully
  let budgetCallbackCalled = false;
  const limitedTransport = createMockV1Transport({
    role: "worker",
    telemetryBudgetRemaining: 0,
  });
  const limitedCollector = createTelemetryCollector({
    workspaceRole: "worker",
    transport: limitedTransport,
    flushDelayMs: 60_000,
    onBudgetExceeded: () => {
      budgetCallbackCalled = true;
    },
  });
  limitedCollector.enqueue(
    createOfflineEvent(SAMPLE_CASE_ID, { id: "budget-evt-0001" }),
  );
  const res = await limitedCollector.flush();
  limitedCollector.dispose();
  assert.deepEqual(res, []);
  assert.equal(budgetCallbackCalled, true);
  assert.equal(limitedCollector.getSnapshot().budgetExhausted, true);
  assert.equal(limitedCollector.getSnapshot().pendingCount, 0);
  // Subsequent enqueues are ignored once budget is exhausted
  assert.equal(
    limitedCollector.enqueue(
      createOfflineEvent(SAMPLE_CASE_ID, { id: "budget-evt-0002" }),
    ),
    false,
  );
});

test("§7.1 POST /api/v1/research/telemetry contract, deduplication, 400 and 429 errors", async () => {
  const transport = createMockV1Transport({
    role: "worker",
    telemetryPhase: "mrt",
  });
  const evt = createStepLeaveEvent(SAMPLE_CASE_ID, "worker-work", 3500, {
    id: "dedup-evt-1001",
  });
  assert.ok(evt);

  const first = await postResearchTelemetryV1(
    { studyId: "service-handover", events: [evt] },
    { workspaceRole: "worker", transport },
  );
  assert.deepEqual(Object.keys(first).sort(), [
    "collectionActive",
    "deduplicatedCount",
    "phase",
    "recordedCount",
    "studyId",
  ]);
  assert.equal(first.recordedCount, 1);
  assert.equal(first.deduplicatedCount, 0);
  assertNoSlaOrSnakeKeys(first, "telemetryResponse");

  const second = await postResearchTelemetryV1(
    { studyId: "service-handover", events: [evt] },
    { workspaceRole: "worker", transport },
  );
  assert.equal(second.recordedCount, 0);
  assert.equal(second.deduplicatedCount, 1);

  // 400 INVALID_TELEMETRY_EVENTS (timestamp older than 7 days)
  await assert.rejects(
    () =>
      postResearchTelemetryV1(
        {
          studyId: "service-handover",
          events: [
            {
              ...evt,
              id: "stale-evt-9999",
              occurredAtMs: Date.now() - 10 * 24 * 60 * 60 * 1000,
            },
          ],
        },
        { workspaceRole: "worker", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_TELEMETRY_EVENTS");
      return true;
    },
  );

  // 429 TELEMETRY_DAILY_BUDGET_EXCEEDED
  const zeroBudgetTransport = createMockV1Transport({
    telemetryBudgetRemaining: 0,
  });
  await assert.rejects(
    () =>
      postResearchTelemetryV1(
        { studyId: "service-handover", events: [evt] },
        { workspaceRole: "worker", transport: zeroBudgetTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 429);
      assert.equal(err.errorCode, "TELEMETRY_DAILY_BUDGET_EXCEEDED");
      return true;
    },
  );
});

test("§7.2 POST /api/v1/research/handover/codings contract, live Cohen's kappa, 403 and 404 errors", async () => {
  const adminTransport = createMockV1Transport({ researchAdmin: true });
  const returnSample = MOCK_CODING_SAMPLES[0];
  const correctionSample = MOCK_CODING_SAMPLES[1];

  const res1 = await postHandoverCodingV1(
    {
      targetId: returnSample.targetId,
      targetKind: "returnItem",
      humanTheme: "missing",
      humanReasonCode: "missingPhoto",
      aiQuoteVerified: true,
    },
    { transport: adminTransport },
  );
  assert.deepEqual(Object.keys(res1).sort(), [
    "agreementStats",
    "codedAt",
    "targetId",
  ]);
  assert.deepEqual(Object.keys(res1.agreementStats).sort(), [
    "cohensKappa",
    "doubleCodedCount",
    "exactMatchRate",
    "quoteVerificationRate",
  ]);
  assert.equal(
    res1.agreementStats.doubleCodedCount,
    MOCK_INITIAL_AGREEMENT_STATS.doubleCodedCount + 1,
  );
  assertNoSlaOrSnakeKeys(res1, "handoverCodingResponse");

  const res2 = await postHandoverCodingV1(
    {
      targetId: correctionSample.targetId,
      targetKind: "correctionTriple",
      humanTheme: "missing",
      humanReasonCode: "inferredFromPhoto",
      aiQuoteVerified: true,
    },
    { transport: adminTransport },
  );
  assert.equal(
    res2.agreementStats.doubleCodedCount,
    MOCK_INITIAL_AGREEMENT_STATS.doubleCodedCount + 2,
  );

  // 404 CODING_TARGET_NOT_FOUND
  await assert.rejects(
    () =>
      postHandoverCodingV1(
        {
          targetId: "00000000-0000-4000-8000-000000000404",
          targetKind: "returnItem",
          humanTheme: "unknown",
          humanReasonCode: "other",
          aiQuoteVerified: null,
        },
        { transport: adminTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 404);
      assert.equal(err.errorCode, "CODING_TARGET_NOT_FOUND");
      return true;
    },
  );

  // 403 RESEARCH_ADMIN_ONLY
  const nonAdminTransport = createMockV1Transport({ researchAdmin: false });
  await assert.rejects(
    () =>
      postHandoverCodingV1(
        {
          targetId: returnSample.targetId,
          targetKind: "returnItem",
          humanTheme: "missing",
          humanReasonCode: "missingPhoto",
          aiQuoteVerified: true,
        },
        { transport: nonAdminTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 403);
      assert.equal(err.errorCode, "RESEARCH_ADMIN_ONLY");
      return true;
    },
  );
});

test("§7.3 GET /api/v1/research/datasets/export supports all 3 datasetKinds, exact camelCase keys, 400 and 403 errors", async () => {
  const adminTransport = createMockV1Transport({ researchAdmin: true });
  const baseQuery = {
    from: "2026-10-29",
    to: "2026-11-27",
    excludeTest: "1",
  };

  assert.equal(
    v1QueryKeys.researchDatasetExport({ ...baseQuery, datasetKind: "ocel2" })[0],
    "v1",
  );

  const ocel2 = await exportResearchDatasetV1(
    { ...baseQuery, datasetKind: "ocel2" },
    { transport: adminTransport },
  );
  assert.deepEqual(Object.keys(ocel2).sort(), [
    "correctionTriplesPayload",
    "datasheet",
    "episodesPayload",
    "ocel2Payload",
  ]);
  assert.equal(Object.keys(ocel2.datasheet).length, 12);
  assert.ok(ocel2.ocel2Payload);
  assert.equal(ocel2.correctionTriplesPayload, null);
  assert.equal(ocel2.episodesPayload, null);
  assertNoSlaOrSnakeKeys(ocel2, "ocel2Export");

  const triples = await exportResearchDatasetV1(
    { ...baseQuery, datasetKind: "correctionTriples" },
    { transport: adminTransport },
  );
  assert.ok(Array.isArray(triples.correctionTriplesPayload));
  assert.equal(Object.keys(triples.correctionTriplesPayload[0]).length, 14);
  assert.equal(triples.ocel2Payload, null);
  assert.equal(triples.episodesPayload, null);
  assertNoSlaOrSnakeKeys(triples, "correctionTriplesExport");

  const episodes = await exportResearchDatasetV1(
    { ...baseQuery, datasetKind: "episodes" },
    { transport: adminTransport },
  );
  assert.ok(Array.isArray(episodes.episodesPayload));
  assert.equal(Object.keys(episodes.episodesPayload[0]).length, 16);
  assert.equal(episodes.ocel2Payload, null);
  assert.equal(episodes.correctionTriplesPayload, null);
  assertNoSlaOrSnakeKeys(episodes, "episodesExport");

  // 400 INVALID_EXPORT_RANGE (> 366 days)
  await assert.rejects(
    () =>
      exportResearchDatasetV1(
        { datasetKind: "ocel2", from: "2025-01-01", to: "2026-11-27" },
        { transport: adminTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_EXPORT_RANGE");
      return true;
    },
  );

  // 403 RESEARCH_ADMIN_ONLY
  const nonAdminTransport = createMockV1Transport({ researchAdmin: false });
  await assert.rejects(
    () =>
      exportResearchDatasetV1(
        { ...baseQuery, datasetKind: "episodes" },
        { transport: nonAdminTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 403);
      assert.equal(err.errorCode, "RESEARCH_ADMIN_ONLY");
      return true;
    },
  );
});

test("DoubleBlindCodingPanel renders all 4 UI states and enforces blind coding before AI reveal", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(DoubleBlindCodingPanel, { isLoading: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(DoubleBlindCodingPanel, { samples: [] }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(DoubleBlindCodingPanel, {
      error: MOCK_RESEARCH_ADMIN_ONLY_ERROR,
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /RESEARCH_ADMIN_ONLY/);
  assert.match(errorHtml, /重試/);

  // Step 1 (Blind): AI evidence quote MUST NOT be rendered yet
  const blindSuccessHtml = renderToStaticMarkup(
    React.createElement(DoubleBlindCodingPanel, {
      samples: MOCK_CODING_SAMPLES, initialStats: MOCK_INITIAL_AGREEMENT_STATS,
    }),
  );
  assert.match(blindSuccessHtml, /data-ui-state="success"/);
  assert.match(blindSuccessHtml, /blind-coding-step1/);
  assert.match(blindSuccessHtml, /0\.7896/);
  assert.doesNotMatch(blindSuccessHtml, /ai-reveal-step2/);
  assert.doesNotMatch(blindSuccessHtml, /aiQuoteVerified/);

  // Step 2 (Revealed): AI classification & quote & aiQuoteVerified ARE rendered
  const revealedHtml = renderToStaticMarkup(
    React.createElement(DoubleBlindCodingPanel, {
      samples: MOCK_CODING_SAMPLES, initialStats: MOCK_INITIAL_AGREEMENT_STATS,
      initialRevealedTargetIds: [MOCK_CODING_SAMPLES[0].targetId],
    }),
  );
  assert.match(revealedHtml, /data-ui-state="success"/);
  assert.match(revealedHtml, /ai-reveal-step2/);
  assert.match(revealedHtml, /ai-evidence-quote/);
  assert.match(revealedHtml, /我已核對原文/);
  assert.match(revealedHtml, /規則分類/);
});

test("DatasetExportPanel renders all 4 UI states, validates range 1..366 days, and formats Markdown Datasheet", () => {
  assert.equal(validateExportRange("2026-10-29", "2026-11-27").valid, true);
  assert.equal(validateExportRange("2026-11-28", "2026-11-27").valid, false);
  assert.equal(validateExportRange("2025-01-01", "2026-11-27").valid, false);

  const md = formatDatasheetMarkdown(
    MOCK_CORRECTION_TRIPLES_EXPORT_RESPONSE.datasheet,
  );
  assert.match(md, /# Dataset Datasheet — correctionTriples/);
  assert.match(md, /HMAC-SHA256 study-scoped alias/);
  assert.match(md, /0\.7912/);
  assert.match(md, /`customerSignature`/);

  const loadingHtml = renderToStaticMarkup(
    React.createElement(DatasetExportPanel, { isLoading: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(DatasetExportPanel, { initialResult: null }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(DatasetExportPanel, {
      error: MOCK_INVALID_EXPORT_RANGE_ERROR,
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /INVALID_EXPORT_RANGE/);
  assert.match(errorHtml, /重試匯出/);

  const successHtml = renderToStaticMarkup(
    React.createElement(DatasetExportPanel, {
      initialResult: MOCK_OCEL2_EXPORT_RESPONSE,
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /export-datasheet-card/);
  assert.match(successHtml, /HMAC-SHA256 study-scoped alias/);
  assert.match(successHtml, /下載 JSON 數據包/);
  assert.match(successHtml, /下載 Markdown Datasheet/);
  assert.ok(MOCK_EPISODES_EXPORT_RESPONSE.episodesPayload?.length === 1);
});

test("Workspace.jsx telemetry integration and research handover route wiring stay intact", async () => {
  const workspaceSource = await readFile(
    new URL("src/Workspace.jsx", root),
    "utf8",
  );
  assert.match(workspaceSource, /createTelemetryCollector/);
  assert.match(workspaceSource, /createOfflineEvent/);
  assert.match(workspaceSource, /createReconnectEvent/);
  assert.match(workspaceSource, /createQueuedOfflineEvent/);
  assert.match(workspaceSource, /createStepLeaveEvent/);
  assert.match(workspaceSource, /createValidationBlockEvent/);

  const handoverPageSource = await readFile(
    new URL("app/research/handover/page.tsx", root),
    "utf8",
  );
  assert.match(handoverPageSource, /ResearchCodingExportWorkbench/);

  const handoverPanelSource = await readFile(
    new URL("app/research/handover/panel.tsx", root),
    "utf8",
  );
  assert.match(handoverPanelSource, /雙盲編碼與數據集匯出/);
  assert.match(handoverPanelSource, /ResearchCodingExportWorkbench/);
});
