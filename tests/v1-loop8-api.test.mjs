import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { createProject } from "../lib/project-service.ts";
import { confirmCaseV1, patchCaseV1 } from "../lib/v1/correction-confirm-service.ts";
import { v1ErrorResponse } from "../lib/v1/http.ts";
import { recordResearchTelemetryV1 } from "../lib/v1/research-events-service.ts";
import {
  computeKaplanMeierSurvivalV1,
  computeSpcControlLimitsV1,
  enforceShadowRiskColdStartGateV1,
  getResearchLaboratoryV1,
  getResearchOverviewV1,
  getResearchProcessMapV1,
  requestResearchSnapshotRefreshV1,
} from "../lib/v1/research-workbench-service.ts";
import { returnCaseV1, submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseResearchLaboratoryQueryV1,
  parseResearchOverviewQueryV1,
  parseResearchProcessMapQueryV1,
  parseResearchSnapshotRefreshBodyV1,
} from "../lib/v1/schemas.ts";
import { createCaseV1 } from "../lib/v1/workspace-service.ts";

const OVERVIEW_KEYS = [
  "officeIntake",
  "rangeFrom",
  "rangeTo",
  "computedAt",
  "dataHealth",
  "northStarKpis",
  "weeklyInsights",
].sort();

const DATA_HEALTH_KEYS = [
  "firstReview",
  "dailyEffort",
  "fieldEvidence",
  "officeCorrections",
  "stepTime",
  "telemetryCoverageRate",
  "totalEpisodes",
  "activeWorkerCount",
  "surveyResponseRate",
  "missingTimingCount",
  "warnings",
].sort();

const NORTH_STAR_KEYS = [
  "firstPassYield",
  "submitToConfirmMinutes",
  "fieldToInvoiceHours",
  "returnedEpisodeCount",
].sort();

const KPI_CARD_KEYS = [
  "label",
  "unit",
  "currentValue",
  "previousPeriodValue",
  "deltaValue",
  "deltaDirection",
  "isImprovement",
  "sampleSize",
  "weeklySparkline",
].sort();

const SPARKLINE_KEYS = ["weekStart", "value", "n"].sort();

const INSIGHT_KEYS = [
  "id",
  "headline",
  "plainDetail",
  "sampleSize",
  "evidenceLevel",
  "targetTab",
].sort();

const PROCESS_MAP_KEYS = [
  "dfgNodes",
  "dfgEdges",
  "variants",
  "spcControlChart",
  "survivalCurve",
].sort();

const DFG_NODE_KEYS = ["nodeId", "label", "caseCount", "activeStayingCount"].sort();

const DFG_EDGE_KEYS = [
  "edgeId",
  "sourceNodeId",
  "targetNodeId",
  "transitionCount",
  "medianMinutes",
  "p90Minutes",
  "isBottleneck",
  "isReturnLoop",
  "topReasons",
  "topFields",
  "sampleCaseAliases",
].sort();

const VARIANT_KEYS = [
  "pathLabels",
  "caseCount",
  "shareRatio",
  "isConformingIdealPath",
].sort();

const SPC_CHART_KEYS = ["metricName", "centerLine", "points"].sort();

const SPC_POINT_KEYS = [
  "weekStart",
  "totalSubmissions",
  "returnedCount",
  "returnRate",
  "lowerControlLimit",
  "upperControlLimit",
  "limitMethod",
  "lowSampleWarning",
  "outOfControl",
].sort();

const SURVIVAL_CURVE_KEYS = [
  "totalSubmittedCases",
  "confirmedEventCount",
  "rightCensoredCount",
  "medianSurvivalHours",
  "steps",
].sort();

const SURVIVAL_STEP_KEYS = [
  "elapsedHours",
  "unconfirmedProbability",
  "atRiskCount",
  "censoredAtStepCount",
].sort();

const LABORATORY_KEYS = [
  "snapshotStatus",
  "algoVersion",
  "computedAt",
  "hypotheses",
  "mrtSummary",
  "shadowRiskModel",
].sort();

const HYPOTHESIS_KEYS = [
  "hypothesisCode",
  "title",
  "currentSampleSize",
  "targetSampleSize",
  "evidenceLevel",
  "plainSummary",
  "posteriorMeanEffect",
  "hdi95Lower",
  "hdi95Upper",
  "posteriorDirectionProb",
].sort();

const MRT_SUMMARY_KEYS = [
  "controlCount",
  "controlReturnRate",
  "checkCardCount",
  "checkCardReturnRate",
].sort();

const SHADOW_MODEL_KEYS = [
  "deploymentMode",
  "modelVersion",
  "evaluatedCaseCount",
  "promotionThresholdCases",
  "aucRoc",
  "brierScore",
  "readyForMrtPromotion",
  "calibrationBins",
  "topShapFeatures",
].sort();

const REFRESH_RESPONSE_KEYS = ["jobId", "status", "requestedAt", "dispatchMode"].sort();

const ERROR_ENVELOPE_KEYS = ["errorCode", "message", "requestId", "details"].sort();
const ERROR_DETAILS_KEYS = [
  "caseId",
  "expectedServerVersion",
  "currentServerVersion",
  "invalidFields",
].sort();

const FORBIDDEN_SLA_PATTERNS = [
  /^sla/i,
  /overdue$/i,
  /businessWaitingMinutes/i,
  /slaLimitMinutes/i,
  /slaStatus/i,
  /slaOnly/i,
];

function assertNoSlaKeys(obj, path = "") {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => assertNoSlaKeys(item, `${path}[${i}]`));
    return;
  }
  for (const key of Object.keys(obj)) {
    for (const pattern of FORBIDDEN_SLA_PATTERNS) {
      assert.equal(
        pattern.test(key),
        false,
        `Forbidden SLA key detected at ${path}.${key}`,
      );
    }
    assertNoSlaKeys(obj[key], `${path}.${key}`);
  }
}

function assertErrorEnvelopeShape(envelope) {
  assert.deepEqual(Object.keys(envelope).sort(), ERROR_ENVELOPE_KEYS);
  assert.deepEqual(Object.keys(envelope.details).sort(), ERROR_DETAILS_KEYS);
  assert.equal(typeof envelope.requestId, "string");
  assert.ok(envelope.requestId.length > 0);
}

async function setupDb() {
  const pglite = new PGlite();
  const files = (await readdir("migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = await readFile(`migrations/${file}`, "utf8");
    await pglite.exec(sql);
  }

  const client = {
    query: (text, params) => pglite.query(text, params),
  };

  const users = [
    { id: "u-worker", name: "張師傅", phone: "+85291112222", code: "W01", role: "worker" },
    { id: "u-office", name: "陳文員", phone: "+85293334444", code: "O01", role: "office" },
    { id: "u-admin", name: "林研究", phone: "+85298887777", code: "M01", role: "manager" },
  ];

  for (const u of users) {
    await client.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "phoneNumber", "phoneNumberVerified")
       VALUES ($1, $2, $3, true, $4, true)`,
      [u.id, u.name, `${u.id}@example.test`, u.phone],
    );
    await client.query(
      `INSERT INTO employees (user_id, staff_code, role, active, office_intake_member)
       VALUES ($1, $2, $3, true, $3 IN ('office','manager'))`,
      [u.id, u.code, u.role],
    );
  }

  const workerStaff = {
    userId: "u-worker",
    name: "張師傅",
    phone: "+85291112222",
    staffCode: "W01",
    role: "worker",
    active: true,
  };
  const officeStaff = {
    userId: "u-office",
    name: "陳文員",
    phone: "+85293334444",
    staffCode: "O01",
    role: "office",
    active: true,
  };
  const researchAdminStaff = {
    userId: "u-admin",
    name: "林研究",
    phone: "+85298887777",
    staffCode: "M01",
    role: "manager",
    active: true,
  };

  const project = await createProject(client, officeStaff, {
    code: "P-LOOP8",
    name: "海濱大廈",
    property: "九龍海濱道 88 號 · 海濱物業管理有限公司",
  });

  return {
    pglite,
    client,
    project,
    workerStaff,
    officeStaff,
    researchAdminStaff,
    adminOpts: {
      researchAdminPhone: "+85298887777",
      pseudonymSecret: "loop8-test-secret",
    },
  };
}

// ============================================================================
// 1. Pure Statistical & Cold-Start Gate Unit Tests
// ============================================================================

test("SPC p-chart limits switch cleanly between exactBinomial (n < 20) and normal3Sigma (n >= 20)", () => {
  const lowSample = computeSpcControlLimitsV1(11, 0.2083);
  assert.equal(lowSample.limitMethod, "exactBinomial");
  assert.equal(lowSample.lowSampleWarning, true);
  assert.equal(lowSample.lowerControlLimit, 0);
  assert.ok(lowSample.upperControlLimit !== null && lowSample.upperControlLimit > 0.5);

  const highSample = computeSpcControlLimitsV1(25, 0.2);
  assert.equal(highSample.limitMethod, "normal3Sigma");
  assert.equal(highSample.lowSampleWarning, false);
  // 0.2 +/- 3 * sqrt(0.2 * 0.8 / 25) = 0.2 +/- 0.24 => [0, 0.44]
  assert.equal(highSample.lowerControlLimit, 0);
  assert.equal(highSample.upperControlLimit, 0.44);

  const emptySample = computeSpcControlLimitsV1(0, 0.2);
  assert.equal(emptySample.limitMethod, "none");
  assert.equal(emptySample.lowSampleWarning, true);
  assert.equal(emptySample.lowerControlLimit, null);
  assert.equal(emptySample.upperControlLimit, null);
});

test("Kaplan-Meier survival curve tracks right-censored cases and median survival hours", () => {
  const curve = computeKaplanMeierSurvivalV1([
    { elapsedHours: 1.0, confirmed: true },
    { elapsedHours: 2.0, confirmed: true },
    { elapsedHours: 2.0, confirmed: false }, // right-censored at 2h
    { elapsedHours: 4.0, confirmed: true },
    { elapsedHours: 5.0, confirmed: false }, // right-censored at 5h
  ]);

  assert.equal(curve.totalSubmittedCases, 5);
  assert.equal(curve.confirmedEventCount, 3);
  assert.equal(curve.rightCensoredCount, 2);
  // t=0: S=1.0, atRisk=5
  // t=1: 1 event / 5 => S=0.8, atRisk=4
  // t=2: 1 event / 4 => S=0.6, 1 censored => atRisk=2
  // t=4: 1 event / 2 => S=0.3, atRisk=1 -> crosses 0.5 here!
  // t=5: 0 events, 1 censored => S=0.3, atRisk=0
  assert.equal(curve.medianSurvivalHours, 4);
  assert.equal(curve.steps[0].elapsedHours, 0);
  assert.equal(curve.steps[0].unconfirmedProbability, 1);
  assert.equal(curve.steps[2].censoredAtStepCount, 1);
  assert.equal(curve.steps[3].unconfirmedProbability, 0.3);
  assert.equal(curve.steps[4].atRiskCount, 0);
  assert.equal(curve.steps[4].censoredAtStepCount, 1);
});

test("Shadow risk cold-start gate hard-locks deploymentMode to shadowOnly when any threshold fails", () => {
  // 1. evaluatedCaseCount < 200
  const lowCases = enforceShadowRiskColdStartGateV1({
    deploymentMode: "mrtArm",
    evaluatedCaseCount: 199,
    aucRoc: 0.85,
    brierScore: 0.12,
    readyForMrtPromotion: true,
  });
  assert.equal(lowCases.deploymentMode, "shadowOnly");
  assert.equal(lowCases.readyForMrtPromotion, false);

  // 2. brierScore > 0.20
  const highBrier = enforceShadowRiskColdStartGateV1({
    deploymentMode: "mrtArm",
    evaluatedCaseCount: 250,
    aucRoc: 0.85,
    brierScore: 0.205,
    readyForMrtPromotion: true,
  });
  assert.equal(highBrier.deploymentMode, "shadowOnly");
  assert.equal(highBrier.readyForMrtPromotion, false);

  // 3. aucRoc < 0.70
  const lowAuc = enforceShadowRiskColdStartGateV1({
    deploymentMode: "mrtArm",
    evaluatedCaseCount: 250,
    aucRoc: 0.6999,
    brierScore: 0.15,
    readyForMrtPromotion: true,
  });
  assert.equal(lowAuc.deploymentMode, "shadowOnly");
  assert.equal(lowAuc.readyForMrtPromotion, false);

  // 4. All thresholds met -> allows mrtArm
  const promoted = enforceShadowRiskColdStartGateV1({
    deploymentMode: "mrtArm",
    evaluatedCaseCount: 250,
    aucRoc: 0.78,
    brierScore: 0.15,
    readyForMrtPromotion: true,
  });
  assert.equal(promoted.deploymentMode, "mrtArm");
  assert.equal(promoted.readyForMrtPromotion, true);
});

// ============================================================================
// 2. Strict Zod Validation & Auth Error Envelope Tests
// ============================================================================

test("Zod query & body validators enforce strict camelCase, date spans, and exact error codes", async () => {
  // 8.1/8.2 > 93 days -> 400 INVALID_DATE_RANGE
  await assert.rejects(
    async () =>
      parseResearchOverviewQueryV1(
        new URLSearchParams({ from: "2026-01-01", to: "2026-06-01" }),
      ),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_DATE_RANGE");
      assert.equal(err.message, "請選擇 1 至 93 日的期間。");
      return true;
    },
  );

  // 8.2 unknown param -> 400 INVALID_DATE_RANGE (additionalProperties: false)
  await assert.rejects(
    async () =>
      parseResearchProcessMapQueryV1(
        new URLSearchParams({ from: "2026-11-01", to: "2026-11-10", extraKey: "1" }),
      ),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_DATE_RANGE");
      return true;
    },
  );

  // 8.3 > 366 days -> 400 INVALID_DATE_RANGE
  await assert.rejects(
    async () =>
      parseResearchLaboratoryQueryV1(
        new URLSearchParams({ from: "2025-01-01", to: "2026-06-01" }),
      ),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_DATE_RANGE");
      assert.equal(err.message, "請選擇 1 至 366 日的有效期間。");
      return true;
    },
  );

  // 8.4 invalid body (unknown key or to < from) -> 400 INVALID_DATE_RANGE
  await assert.rejects(
    async () =>
      parseResearchSnapshotRefreshBodyV1({
        rangeFrom: "2026-11-20",
        rangeTo: "2026-11-10",
        excludeTest: true,
      }),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_DATE_RANGE");
      assert.equal(err.message, "請選擇 1 至 366 日的有效期間。");
      return true;
    },
  );

  await assert.rejects(
    async () =>
      parseResearchSnapshotRefreshBodyV1({
        rangeFrom: "2026-11-01",
        rangeTo: "2026-11-20",
        excludeTest: true,
        unexpected: "x",
      }),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_DATE_RANGE");
      return true;
    },
  );
});

// ============================================================================
// 3. Full PGlite Integration Tests for §8.1 - §8.4 + Migration 029
// ============================================================================

test("Loop 8 end-to-end: §8.1 overview, §8.2 process-map, §8.3 laboratory, §8.4 refresh", async () => {
  const { client, project, workerStaff, officeStaff, researchAdminStaff, adminOpts, pglite } =
    await setupDb();

  try {
    // Non-researchAdmin receives 403 RESEARCH_ADMIN_ONLY
    let authErr = null;
    try {
      await getResearchOverviewV1(
        client,
        officeStaff,
        { from: "2026-11-01", to: "2026-11-28", excludeTest: true },
        adminOpts,
      );
    } catch (err) {
      authErr = err;
    }
    assert.ok(authErr, "Expected 403 error for non-researchAdmin");
    {
      const res = v1ErrorResponse(authErr);
      assert.equal(res.status, 403);
      const body = await res.json();
      assertErrorEnvelopeShape(body);
      assert.equal(body.errorCode, "RESEARCH_ADMIN_ONLY");
    }

    const now = new Date();
    const todayYmd = new Date(now.getTime()+8*3600000).toISOString().slice(0, 10);
    const submitTime = new Date(now.getTime() - 4 * 3_600_000);
    const confirmTime = new Date(now.getTime() - 3 * 3_600_000);
    const invoiceTime = new Date(now.getTime() - 1 * 3_600_000);

    const makeItem = (id) => ({
      ...completeItem,
      id,
      preset: 8,
      description: "更換冷氣主板",
      model: "FXAQ25PVE",
      brand: "Daikin",
      qty: 1,
      unit: "部",
      reference: "RM-101",
      customReferenceUnitPrice: null,
      price: null,
    });

    // Case A: submitted -> confirmed -> issued (first pass!)
    const createdA = await createCaseV1(
      client,
      workerStaff,
      {
        clientId: "11111111-1111-4111-8111-111111111111",
        date: todayYmd,
        customerType: "property",
        address: "九龍海濱道 88 號",
        tower: completeFields.tower,
        floor: completeFields.floor,
        flat: completeFields.flat,
        customer: "王大明物業",
        contact: completeFields.contact,
        occupant: completeFields.occupant,
        phone: "91234567",
      },
      submitTime,
    );
    const itemA = makeItem("item-a-1");
    const patchedA = await patchCaseV1(
      client,
      workerStaff,
      createdA.id,
      {
        serverVersion: createdA.serverVersion,
        fields: {
          date: todayYmd,
          address: "九龍海濱道 88 號",
          tower: completeFields.tower,
          floor: completeFields.floor,
          flat: completeFields.flat,
          customerType: "property",
          customer: "王大明物業",
          contact: completeFields.contact,
          occupant: completeFields.occupant,
          phone: "91234567",
          brand: "Daikin",
          material: "R32",
          notes: "現場完成",
          startedAt: `${todayYmd}T09:00`,
          completedAt: `${todayYmd}T10:00`,
          timeConfirmed: { startedAt: true, completedAt: true },
          items: [itemA],
        },
      },
      { now: submitTime },
    );
    const subA = await submitCaseV1(
      client,
      workerStaff,
      createdA.id,
      { serverVersion: patchedA.serverVersion, resolutions: [] },
      { now: submitTime },
    );
    const officePatchA = await patchCaseV1(
      client,
      officeStaff,
      createdA.id,
      {
        serverVersion: subA.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          coverage: "expired",
          items: [{ ...itemA, model: "FXAQ25PVE-NEW", price: "800" }],
        },
        correctionReasons: [
          { fieldKey: "model", itemId: itemA.id, reasonCode: "inferredFromPhoto" },
        ],
      },
      { now: confirmTime },
    );
    await confirmCaseV1(
      client,
      officeStaff,
      createdA.id,
      { serverVersion: officePatchA.serverVersion },
      { now: confirmTime },
    );
    // Record an invoice version 2 hours after confirmation
    await client.query(
      `INSERT INTO case_versions (id, case_id, kind, revision, snapshot, created_by, created_at)
       VALUES ('cv-inv-a', $1, 'invoice', 1, '{}'::jsonb, $2, $3::timestamptz)`,
      [createdA.id, officeStaff.userId, invoiceTime.toISOString()],
    );
    await client.query(`UPDATE cases SET status = 'issued' WHERE id = $1`, [createdA.id]);

    // Case B: submitted -> returned (blurryPhoto on photos) -> still needsInfo (right-censored in KM!)
    const createdB = await createCaseV1(
      client,
      workerStaff,
      {
        clientId: "12222222-2222-4222-8222-222222222222",
        date: todayYmd,
        customerType: "property",
        address: "九龍海濱道 89 號",
        tower: completeFields.tower,
        floor: completeFields.floor,
        flat: completeFields.flat,
        customer: "陳小花物業",
        contact: completeFields.contact,
        occupant: completeFields.occupant,
        phone: "92223333",
      },
      submitTime,
    );
    const patchedB = await patchCaseV1(
      client,
      workerStaff,
      createdB.id,
      {
        serverVersion: createdB.serverVersion,
        fields: {
          date: todayYmd,
          address: "九龍海濱道 89 號",
          tower: completeFields.tower,
          floor: completeFields.floor,
          flat: completeFields.flat,
          customerType: "property",
          customer: "陳小花物業",
          contact: completeFields.contact,
          occupant: completeFields.occupant,
          phone: "92223333",
          brand: "Daikin",
          material: "R32",
          notes: "待覆核",
          startedAt: `${todayYmd}T09:00`,
          completedAt: `${todayYmd}T10:00`,
          timeConfirmed: { startedAt: true, completedAt: true },
          items: [makeItem("item-b-1")],
        },
      },
      { now: submitTime },
    );
    const subB = await submitCaseV1(
      client,
      workerStaff,
      createdB.id,
      { serverVersion: patchedB.serverVersion, resolutions: [] },
      { now: submitTime },
    );
    await returnCaseV1(
      client,
      officeStaff,
      createdB.id,
      {
        serverVersion: subB.serverVersion,
        summaryNote: "銘牌相片模糊，請補拍清晰相片。",
        items: [
          {
            fieldKey: "photos",
            itemId: null,
            photoId: null,
            reasonCode: "blurryPhoto",
            instruction: "請近距離拍攝機身銘牌。",
          },
        ],
      },
      { now: confirmTime },
    );

    // Case C: [TEST] case that should be excluded when excludeTest=true
    const createdTest = await createCaseV1(
      client,
      workerStaff,
      {
        clientId: "13333333-3333-4333-8333-333333333333",
        date: todayYmd,
        customerType: "property",
        address: "測試地址",
        tower: completeFields.tower,
        floor: completeFields.floor,
        flat: completeFields.flat,
        customer: "[TEST] 測試客戶",
        contact: completeFields.contact,
        occupant: completeFields.occupant,
        phone: "93334444",
      },
      submitTime,
    );
    const patchedTest = await patchCaseV1(
      client,
      workerStaff,
      createdTest.id,
      {
        serverVersion: createdTest.serverVersion,
        fields: {
          date: todayYmd,
          address: "測試地址",
          tower: completeFields.tower,
          floor: completeFields.floor,
          flat: completeFields.flat,
          customerType: "property",
          customer: "[TEST] 測試客戶",
          contact: completeFields.contact,
          occupant: completeFields.occupant,
          phone: "93334444",
          brand: "Daikin",
          material: "R32",
          notes: "[TEST]",
          startedAt: `${todayYmd}T09:00`,
          completedAt: `${todayYmd}T10:00`,
          timeConfirmed: { startedAt: true, completedAt: true },
          items: [makeItem("item-t-1")],
        },
      },
      { now: submitTime },
    );
    await submitCaseV1(
      client,
      workerStaff,
      createdTest.id,
      { serverVersion: patchedTest.serverVersion, resolutions: [] },
      { now: submitTime },
    );

    // Record telemetry for Case A (stepLeave + survey + check.assigned) & Case B (check.assigned)
    const nowMs = now.getTime();
    await recordResearchTelemetryV1(
      client,
      workerStaff,
      {
        studyId: "service-handover",
        events: [
          {
            id: "evt-loop8-step-a",
            schemaVersion: 2,
            caseId: createdA.id,
            eventName: "form.stepLeave",
            occurredAtMs: nowMs - 5000,
            stepKey: "worker-work",
            fieldKey: null,
            activeDurationMs: 45000, idleDurationMs: 120000, hiddenDurationMs: 540000,
            ratingValue: null,
            caseVersion: null,
            errorCode: null,
          },
          {
            id: "evt-loop8-survey-a",
            schemaVersion: 2,
            caseId: createdA.id,
            eventName: "survey.effort",
            occurredAtMs: nowMs - 4000,
            stepKey: null,
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: 4,
            caseVersion: 1,
            errorCode: null,
          },
          {
            id: "evt-loop8-arm-a",
            schemaVersion: 2,
            caseId: createdA.id,
            eventName: "check.assigned",
            occurredAtMs: nowMs - 3000,
            stepKey: "check",
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: null,
            caseVersion: null,
            errorCode: null,
          },
          {
            id: "evt-loop8-arm-b",
            schemaVersion: 2,
            caseId: createdB.id,
            eventName: "check.assigned",
            occurredAtMs: nowMs - 2000,
            stepKey: "control",
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: null,
            caseVersion: null,
            errorCode: null,
          },
        ],
      },
      { now },
    );

    const fromYmd = new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);

    // ---- Test §8.1 GET /api/v1/research/overview ----
    const overview = await getResearchOverviewV1(
      client,
      researchAdminStaff,
      { from: fromYmd, to: todayYmd, excludeTest: true },
      { ...adminOpts, now },
    );

    assert.deepEqual(Object.keys(overview).sort(), OVERVIEW_KEYS);
    assert.deepEqual(Object.keys(overview.dataHealth).sort(), DATA_HEALTH_KEYS);
    assert.deepEqual(Object.keys(overview.northStarKpis).sort(), NORTH_STAR_KEYS);
    assertNoSlaKeys(overview);

    // Test case excluded => 2 episodes (Case A & Case B)
    assert.deepEqual(overview.dataHealth.stepTime,[{role:"worker",activeMs:45000,idleMs:120000,hiddenMs:540000,segments:1,legacy:0}]);
    assert.equal(overview.dataHealth.totalEpisodes, 2);
    assert.deepEqual(overview.dataHealth.firstReview, {passed:1,returned:1});
    assert.deepEqual(overview.dataHealth.dailyEffort, { responses: 0, mean: null, days: [] });
    assert.deepEqual(overview.dataHealth.fieldEvidence, {
      reviewed: 2, returned: 1, codedReturns: 1, correctedOrders: 1,
      fields: [
        { key: "model", returned: 0, corrected: 1 },
        { key: "photos", returned: 1, corrected: 0 },
      ],
    });
    assert.equal(overview.dataHealth.officeCorrections,1); // Office corrected Case A's model field.
    assert.equal(overview.dataHealth.activeWorkerCount, 1);
    assert.equal(overview.dataHealth.missingTimingCount, 1);
    assert.equal(overview.dataHealth.telemetryCoverageRate, 0.5);
    assert.equal(overview.dataHealth.surveyResponseRate, 0.5);

    assert.equal(overview.northStarKpis.firstPassYield.currentValue, 0.5);
    assert.equal(overview.northStarKpis.returnedEpisodeCount.currentValue, 1);

    for (const kpi of Object.values(overview.northStarKpis)) {
      assert.deepEqual(Object.keys(kpi).sort(), KPI_CARD_KEYS);
      assert.equal(kpi.weeklySparkline.length, 8);
      for (const pt of kpi.weeklySparkline) {
        assert.deepEqual(Object.keys(pt).sort(), SPARKLINE_KEYS);
      }
    }

    assert.ok(overview.weeklyInsights.length >= 1 && overview.weeklyInsights.length <= 3);
    for (const insight of overview.weeklyInsights) {
      assert.deepEqual(Object.keys(insight).sort(), INSIGHT_KEYS);
    }

    // Verify excludeTest=false includes the [TEST] case (3 episodes)
    const overviewWithTest = await getResearchOverviewV1(
      client,
      researchAdminStaff,
      { from: fromYmd, to: todayYmd, excludeTest: false },
      { ...adminOpts, now },
    );
    assert.equal(overviewWithTest.dataHealth.totalEpisodes, 3);
    assert.equal(overviewWithTest.northStarKpis.firstPassYield.currentValue, 0.5);
    assert.equal(overviewWithTest.northStarKpis.firstPassYield.sampleSize, 2);

    // ---- Test §8.2 GET /api/v1/research/process-map ----
    const processMap = await getResearchProcessMapV1(
      client,
      researchAdminStaff,
      { from: fromYmd, to: todayYmd, excludeTest: true },
      { ...adminOpts, now },
    );

    assert.deepEqual(Object.keys(processMap).sort(), PROCESS_MAP_KEYS);
    assertNoSlaKeys(processMap);

    assert.equal(processMap.dfgNodes.length, 5);
    for (const node of processMap.dfgNodes) {
      assert.deepEqual(Object.keys(node).sort(), DFG_NODE_KEYS);
    }
    const returnedNode = processMap.dfgNodes.find((n) => n.nodeId === "returned");
    assert.equal(returnedNode.caseCount, 1);
    assert.equal(returnedNode.activeStayingCount, 1);

    const returnEdge = processMap.dfgEdges.find((e) => e.edgeId === "submitted->returned");
    assert.ok(returnEdge, "submitted->returned edge must exist");
    assert.deepEqual(Object.keys(returnEdge).sort(), DFG_EDGE_KEYS);
    assert.equal(returnEdge.isReturnLoop, true);
    assert.equal(returnEdge.isBottleneck, false);
    assert.equal(returnEdge.topReasons[0].reasonCode, "blurryPhoto");
    assert.equal(returnEdge.topFields[0].fieldKey, "photos");
    assert.equal(returnEdge.sampleCaseAliases.length, 1);
    assert.match(returnEdge.sampleCaseAliases[0], /^CASE-[0-9A-F]{8}$/);

    // Verify zero PII in entire processMap JSON
    const pmJson = JSON.stringify(processMap);
    assert.equal(pmJson.includes("王大明"), false);
    assert.equal(pmJson.includes("91234567"), false);
    assert.equal(pmJson.includes(createdA.id), false);
    assert.equal(pmJson.includes(createdB.id), false);

    // Variants
    assert.ok(processMap.variants.length >= 2);
    for (const v of processMap.variants) {
      assert.deepEqual(Object.keys(v).sort(), VARIANT_KEYS);
    }
    assert.ok(processMap.variants.some((v) => v.isConformingIdealPath === true));
    assert.ok(processMap.variants.some((v) => v.isConformingIdealPath === false));

    // SPC p-chart (n=2 < 20 => exactBinomial + lowSampleWarning)
    assert.deepEqual(Object.keys(processMap.spcControlChart).sort(), SPC_CHART_KEYS);
    assert.equal(processMap.spcControlChart.centerLine, 0.5);
    assert.equal(processMap.spcControlChart.points.length, 1);
    const spcPt = processMap.spcControlChart.points[0];
    assert.deepEqual(Object.keys(spcPt).sort(), SPC_POINT_KEYS);
    assert.equal(spcPt.limitMethod, "exactBinomial");
    assert.equal(spcPt.lowSampleWarning, true);

    // Kaplan-Meier survival curve (Case A confirmed, Case B right-censored)
    assert.deepEqual(Object.keys(processMap.survivalCurve).sort(), SURVIVAL_CURVE_KEYS);
    assert.equal(processMap.survivalCurve.totalSubmittedCases, 2);
    assert.equal(processMap.survivalCurve.confirmedEventCount, 1);
    assert.equal(processMap.survivalCurve.rightCensoredCount, 1);
    for (const step of processMap.survivalCurve.steps) {
      assert.deepEqual(Object.keys(step).sort(), SURVIVAL_STEP_KEYS);
    }

    // ---- Test §8.3 GET /api/v1/research/laboratory (pendingBatch) ----
    const labPending = await getResearchLaboratoryV1(
      client,
      researchAdminStaff,
      { from: fromYmd, to: todayYmd, excludeTest: true },
      { ...adminOpts, now },
    );

    assert.deepEqual(Object.keys(labPending).sort(), LABORATORY_KEYS);
    assert.deepEqual(Object.keys(labPending.mrtSummary).sort(), MRT_SUMMARY_KEYS);
    assert.deepEqual(Object.keys(labPending.shadowRiskModel).sort(), SHADOW_MODEL_KEYS);
    assertNoSlaKeys(labPending);

    assert.equal(labPending.snapshotStatus, "pendingBatch");
    assert.equal(labPending.computedAt, null);
    assert.equal(labPending.hypotheses.length, 4);
    for (const h of labPending.hypotheses) {
      assert.deepEqual(Object.keys(h).sort(), HYPOTHESIS_KEYS);
    }
    assert.equal(labPending.mrtSummary.controlCount, 1);
    assert.equal(labPending.mrtSummary.controlReturnRate, 1);
    assert.equal(labPending.mrtSummary.checkCardCount, 1);
    assert.equal(labPending.mrtSummary.checkCardReturnRate, 0);
    assert.equal(labPending.shadowRiskModel.deploymentMode, "shadowOnly");
    assert.equal(labPending.shadowRiskModel.readyForMrtPromotion, false);

    // ---- Test §8.3 with analytics_snapshots row & cold-start hard lock ----
    await client.query(
      `INSERT INTO analytics_snapshots (
         id, range_from, range_to, exclude_test, algo_version, laboratory_payload, computed_at
       )
       VALUES ($1, $2::date, $3::date, true, 'pymc-lgbm-2.0.0', $4::jsonb, $5::timestamptz)`,
      [
        "snap-loop8-1",
        fromYmd,
        todayYmd,
        JSON.stringify({
          hypotheses: [
            {
              hypothesisCode: "H4",
              title: "提交前核對卡對退回率的影響",
              currentSampleSize: 48,
              targetSampleSize: 120,
              evidenceLevel: "preliminary",
              plainSummary: "已有 48/120 筆隨機分組樣本。",
              posteriorMeanEffect: -0.048,
              hdi95Lower: -0.132,
              hdi95Upper: 0.035,
              posteriorDirectionProb: 0.824,
            },
          ],
          mrtSummary: {
            controlCount: 23,
            controlReturnRate: 0.2609,
            checkCardCount: 25,
            checkCardReturnRate: 0.16,
          },
          shadowRiskModel: {
            // Even if snapshot erroneously tries to set mrtArm with <200 cases, API hard-locks to shadowOnly!
            deploymentMode: "mrtArm",
            modelVersion: "lgbm-shadow-0.1.0",
            evaluatedCaseCount: 48,
            promotionThresholdCases: 200,
            aucRoc: 0.82,
            brierScore: 0.14,
            readyForMrtPromotion: true,
            calibrationBins: [
              { binIndex: 1, meanPredictedProb: 0.12, observedReturnRate: 0.1, count: 20 },
            ],
            topShapFeatures: [
              {
                featureName: "missingModelWithReplacePreset",
                plainLabel: "更換類項目未填寫設備型號",
                meanAbsShap: 0.412,
              },
            ],
          },
        }),
        now.toISOString(),
      ],
    );

    // Also verify shadow_risk_predictions FK & constraints
    await client.query(
      `INSERT INTO shadow_risk_predictions (
         id, case_id, submission_round, model_version, predicted_return_prob,
         top_risk_fields, actual_returned, shown_to_worker
       )
       VALUES ('pred-1', $1, 1, 'lgbm-shadow-0.1.0', 0.2345, '[]'::jsonb, false, false)`,
      [createdA.id],
    );

    const labReady = await getResearchLaboratoryV1(
      client,
      researchAdminStaff,
      { from: fromYmd, to: todayYmd, excludeTest: true },
      { ...adminOpts, now },
    );

    assert.equal(labReady.snapshotStatus, "ready");
    assert.equal(labReady.algoVersion, "pymc-lgbm-2.0.0");
    assert.ok(labReady.computedAt !== null);
    assert.equal(labReady.shadowRiskModel.deploymentMode, "shadowOnly");
    assert.equal(labReady.shadowRiskModel.readyForMrtPromotion, false);
    assert.equal(labReady.shadowRiskModel.topShapFeatures.length, 1);

    // ---- Test §8.4 POST /api/v1/research/snapshots/refresh & 5-minute 429 guard ----
    let webhookCalled = false;
    const refresh1 = await requestResearchSnapshotRefreshV1(
      client,
      researchAdminStaff,
      { rangeFrom: fromYmd, rangeTo: todayYmd, excludeTest: true },
      {
        ...adminOpts,
        now,
        webhookUrl: "https://example.test/webhook/research-refresh",
        fetchImpl: async () => {
          webhookCalled = true;
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      },
    );

    assert.equal(webhookCalled, true);
    assert.deepEqual(Object.keys(refresh1).sort(), REFRESH_RESPONSE_KEYS);
    assert.equal(refresh1.status, "queued");
    assert.equal(refresh1.dispatchMode, "webhookDispatched");

    // Repeat within 5 minutes -> 429 REFRESH_ALREADY_IN_PROGRESS
    let dupErr = null;
    try {
      await requestResearchSnapshotRefreshV1(
        client,
        researchAdminStaff,
        { rangeFrom: fromYmd, rangeTo: todayYmd, excludeTest: true },
        {
          ...adminOpts,
          now: new Date(now.getTime() + 60_000),
        },
      );
    } catch (err) {
      dupErr = err;
    }
    assert.ok(dupErr, "Expected 429 REFRESH_ALREADY_IN_PROGRESS");
    {
      const res = v1ErrorResponse(dupErr);
      assert.equal(res.status, 429);
      const body = await res.json();
      assertErrorEnvelopeShape(body);
      assert.equal(body.errorCode, "REFRESH_ALREADY_IN_PROGRESS");
      assert.equal(body.message, "相同期間的分析任務正在計算中，請稍候刷新查看。");
    }

    // After 5 minutes -> allowed again (without webhook => queuedForNextBatch)
    const refresh2 = await requestResearchSnapshotRefreshV1(
      client,
      researchAdminStaff,
      { rangeFrom: fromYmd, rangeTo: todayYmd, excludeTest: true },
      {
        ...adminOpts,
        now: new Date(now.getTime() + 6 * 60_000),
        webhookUrl: "",
        dockerWorkerEnabled: false,
      },
    );
    assert.deepEqual(Object.keys(refresh2).sort(), REFRESH_RESPONSE_KEYS);
    assert.equal(refresh2.dispatchMode, "queuedForNextBatch");
    assert.notEqual(refresh2.jobId, refresh1.jobId);
  } finally {
    await pglite.close();
  }
});

test("field evidence counts distinct first reviews per approved field at the HK cutoff", async () => {
  const { client, researchAdminStaff, adminOpts, pglite } = await setupDb();
  try {
    await pglite.exec(`
      INSERT INTO cases(id, owner_user_id, source, status, data, created_at)
      SELECT id, 'u-worker', 'worker', 'submitted',
             CASE WHEN id='test' THEN '{"isTest":true}' ELSE '{}' END::jsonb,
             CASE WHEN id='old' THEN '2026-11-21 23:00+08' ELSE '2026-11-22 10:00+08' END::timestamptz
      FROM unnest(ARRAY['back', 'legacy', 'pass', 'old', 'test', 'late', 'withdraw']) id;
      INSERT INTO case_versions(id, case_id, kind, revision, snapshot, created_by, created_at)
        SELECT id, id, 'service', 0, '{}', 'u-worker', created_at FROM cases;
      INSERT INTO audit_events(case_id, actor_user_id, action, created_at)
        SELECT id, 'u-worker', 'submit', created_at FROM cases;
      INSERT INTO audit_events(case_id, actor_user_id, action, created_at) VALUES
        ('back','u-office','return','2026-11-22 11:00+08'),
        ('legacy','u-office','return','2026-11-22 11:00+08'),
        ('pass','u-office','confirm','2026-11-22 11:00+08'),
        ('withdraw','u-worker','withdraw','2026-11-22 11:00+08'),
        ('late','u-office','return','2026-11-23 00:00+08'),
        ('back','u-worker','submit','2026-11-22 12:00+08'),
        ('back','u-office','return','2026-11-22 13:00+08');
      INSERT INTO case_versions(id, case_id, kind, revision, snapshot, created_by, created_at)
        VALUES ('repeat', 'back', 'service', 1, '{}', 'u-worker', '2026-11-22 12:00+08');
      INSERT INTO case_feedback_items(id, case_id, submission_round, field_key, reason_code,
                                     instruction, created_by, created_at)
        SELECT n, c, r, k, 'other', 'private note', 'u-office', t::timestamptz
        FROM (VALUES
          ('1','back',1,'phone','2026-11-22 11:00+08'),
          ('2','back',1,'phone','2026-11-22 11:00+08'),
          ('3','back',1,'photos','2026-11-22 11:00+08'),
          ('4','back',2,'address','2026-11-22 13:00+08'),
          ('5','legacy',1,'private field','2026-11-22 11:00+08'),
          ('6','test',1,'phone','2026-11-22 11:00+08'),
          ('7','old',1,'phone','2026-11-22 11:00+08'),
          ('8','withdraw',1,'phone','2026-11-22 11:00+08'),
          ('9','late',1,'phone','2026-11-23 00:00+08')
        ) feedback(n,c,r,k,t);
      INSERT INTO case_correction_triples(id, case_id, service_revision, confirmation_revision,
          field_key, item_id, worker_original_value, office_final_value, reason_code, case_context,
          worker_user_id, office_user_id, corrected_at)
        SELECT n, c, s, rev, k, n, '"private original"', '"private final"', 'other', '{}',
               'u-worker','u-office', t::timestamptz
        FROM (VALUES
          ('1','pass',0,0,'model','2026-11-22 11:00+08'),
          ('2','pass',0,0,'model','2026-11-22 11:00+08'),
          ('3','pass',0,0,'phone','2026-11-22 11:00+08'),
          ('4','pass',0,0,'price','2026-11-22 11:00+08'),
          ('5','pass',0,1,'brand','2026-11-22 12:00+08'),
          ('6','pass',1,0,'tower','2026-11-22 12:00+08'),
          ('7','back',1,0,'notes','2026-11-22 13:00+08'),
          ('8','pass',0,0,'date','2026-11-23 00:00+08')
        ) fixes(n,c,s,rev,k,t);
    `);
    const get = async (date) => (await getResearchOverviewV1(client, researchAdminStaff,
      { from: date, to: date, excludeTest: true }, adminOpts)).dataHealth;
    const health = await get("2026-11-22");
    assert.deepEqual(health.firstReview, { passed: 1, returned: 2 });
    assert.deepEqual(health.fieldEvidence, {
      reviewed: 3, returned: 2, codedReturns: 1, correctedOrders: 1,
      fields: [
        { key: "model", returned: 0, corrected: 1 },
        { key: "phone", returned: 1, corrected: 1 },
        { key: "photos", returned: 1, corrected: 0 },
      ],
    });
    assert.equal(health.officeCorrections, 7, "existing edit count remains uncollapsed");
    assert.deepEqual((await get("2026-11-23")).fieldEvidence, {
      reviewed: 0, returned: 0, codedReturns: 0, correctedOrders: 0, fields: [],
    });

    // Daily counts, operation timing and office replies must apply the same
    // explicit test markers as first-review sampling, including in addresses.
    await pglite.exec(`
      INSERT INTO cases(id,owner_user_id,source,status,data,created_at)
      SELECT 'gray-' || n,'u-worker','worker','submitted',jsonb_build_object(field, marker),
             '2026-11-24 10:00+08'
      FROM (VALUES (1,'address','灰度實測 A'), (2,'customer','B 灰度测试'),
                   (3,'notes','灰度測試'), (4,'address','灰度实测'), (5,'address','[test]'))
        markers(n,field,marker);
      INSERT INTO case_versions(id,case_id,kind,revision,snapshot,created_by,created_at)
        SELECT id,id,'service',0,'{}','u-worker',created_at FROM cases WHERE id LIKE 'gray-%';
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at)
        SELECT id,'u-worker','submit',created_at FROM cases WHERE id LIKE 'gray-%';
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at)
        SELECT id,'u-office','return',created_at + interval '1 minute' FROM cases WHERE id LIKE 'gray-%';
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at)
        SELECT id,'u-worker','submit',created_at + interval '2 minutes' FROM cases WHERE id LIKE 'gray-%';
      INSERT INTO case_feedback_items(id,case_id,submission_round,field_key,reason_code,
                                     instruction,created_by,created_at)
        SELECT id,id,1,'phone','other','private','u-office',created_at + interval '1 minute'
        FROM cases WHERE id LIKE 'gray-%';
      INSERT INTO domain_events_outbox(id,case_id,actor_role,actor_user_id,event_type,occurred_at,attributes)
        SELECT id,id,'worker','u-worker','telemetry.form.stepLeave',created_at,
               '{"activeDurationMs":1000,"idleDurationMs":0,"hiddenDurationMs":0}'::jsonb
        FROM cases WHERE id LIKE 'gray-%';
    `);
    for (const excludeTest of [true, false]) {
      const { dataHealth, officeIntake } = await getResearchOverviewV1(client, researchAdminStaff,
        { from: "2026-11-24", to: "2026-11-24", excludeTest }, adminOpts);
      const expected = excludeTest ? 0 : 5;
      assert.equal(dataHealth.fieldEvidence.codedReturns, expected);
      assert.equal(dataHealth.firstReview.returned, expected);
      assert.equal(dataHealth.stepTime[0]?.segments ?? 0, expected);
      assert.equal(officeIntake.resubmissions, expected);
    }
  } finally { await pglite.close(); }
});

test("daily effort only compares full Hong Kong days and excludes sparse groups from both means", async () => {
  const { client, researchAdminStaff, adminOpts, pglite } = await setupDb();
  try {
    const periodId = "f3269ea2-1140-41cf-a481-d54812e95d8d";
    await pglite.exec(`
      INSERT INTO research_periods(id,title,started_at,created_by) VALUES
        ('${periodId}', 'partial', '2025-03-01 10:00+08', 'u-admin'),
        ('f3269ea2-1140-41cf-a481-d54812e95d8e','next','2025-03-03 12:00+08','u-admin');
      INSERT INTO cases(id,owner_user_id,source,status,data,created_at)
        SELECT id,'u-worker','worker','submitted','{}','2025-03-01 00:01+08'
        FROM unnest(ARRAY['first','second','pending']) id;
      INSERT INTO case_versions(id,case_id,kind,revision,snapshot,created_by,created_at)
        SELECT id,id,'service',0,'{}','u-worker',created_at FROM cases;
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at)
        SELECT id,'u-worker','submit',created_at FROM cases;
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at) VALUES
        ('first','u-office','return','2025-03-03 05:00+08'),
        ('second','u-office','confirm','2025-03-03 06:00+08');
      INSERT INTO case_correction_triples(id,case_id,service_revision,confirmation_revision,
          field_key,worker_original_value,office_final_value,reason_code,case_context,
          worker_user_id,office_user_id,corrected_at)
        SELECT field,'second',0,0,field,'{}','{}','other','{}','u-worker','u-office','2025-03-03 06:00+08'
        FROM unnest(ARRAY['model','brand']) field;
      INSERT INTO domain_events_outbox(id,actor_role,event_type,occurred_at,attributes)
        SELECT 'rating-' || id,'worker','worker.dailyEffort',at_hk::timestamptz,
               jsonb_build_object('effort',value)
        FROM (VALUES
          (1,'2025-03-01 00:00+08',1), (2,'2025-03-01 00:00+08',2), (3,'2025-03-01 00:00+08',4),
          (4,'2025-03-02 00:00+08',1), (5,'2025-03-02 00:00+08',1),
          (6,'2025-03-03 00:00+08',5), (7,'2025-03-03 00:00+08',4),
          (8,'2025-03-03 00:00+08',4), (9,'2025-03-03 00:00+08',5),
          (10,'2025-03-04 00:00+08',5)
        ) ratings(id,at_hk,value);
    `);
    const get = async (extra = {}, now = "2025-03-05T12:00:00+08:00") => (await getResearchOverviewV1(client, researchAdminStaff,
      { from: "2025-03-01", to: "2025-03-03", excludeTest: true, ...extra },
      { ...adminOpts, now: new Date(now) })).dataHealth.dailyEffort;
    // Both decisions were recorded on 3 March, but the handoffs belong to 1 March.
    assert.deepEqual(await get(), {
      responses: 9, mean: 3.57, // (7 + 18) / (3 + 4), without the sparse day
      days: [
        { day: "2025-03-01", n: 3, mean: 2.33, reviewed: 2, returned: 1, correctedOrders: 1 },
        { day: "2025-03-03", n: 4, mean: 4.5, reviewed: 0, returned: 0, correctedOrders: 0 },
      ],
    });
    assert.deepEqual(await get({ periodId }), { responses: 2, mean: null, days: [] });
    assert.deepEqual(await get({ periodId, to: "2025-03-01" }), { responses: 0, mean: null, days: [] });
    assert.deepEqual(await get({ from: "2025-03-03" }, "2025-03-03T23:59:59+08:00"),
      { responses: 4, mean: null, days: [] });
    assert.equal((await get({ from: "2025-03-03" }, "2025-03-04T00:00:00+08:00")).mean, 4.5);
  } finally { await pglite.close(); }
});

test("sampling keeps first completed worker reviews, logs exclusions and locks the cut-off", async () => {
  const {readSample} = await import("../lib/v1/research-sampling.ts");
  const {listResearchPeriods} = await import("../lib/v1/research-periods.ts");
  const {client,pglite} = await setupDb();
  try {
    const id = "03308684-d9aa-454b-8d9e-05f04e495911";
    await pglite.exec(`
      INSERT INTO research_periods(id,title,started_at,created_by,sample_rule)
        VALUES ('${id}','study',now()-interval '1 hour','u-admin','first-review-v1');
      INSERT INTO cases(id,owner_user_id,source,status,data,created_at)
        SELECT n,'u-worker', CASE WHEN n='internal' THEN 'office' ELSE 'worker' END,'submitted',
          CASE n WHEN 'gray' THEN '{"address":"灰度實測 灰度測試"}'::jsonb WHEN 'test' THEN '{"isTest":true}'::jsonb ELSE '{}'::jsonb END,
          now()-CASE WHEN n='old' THEN interval '1 day' ELSE interval '40 minutes' END
        FROM unnest(ARRAY['a','b','gray','test','old','pending','withdraw','internal']) AS n;
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at)
        SELECT id,'u-worker','submit',now()-interval '30 minutes' FROM cases ORDER BY id;
      INSERT INTO audit_events(case_id,actor_user_id,action,created_at) VALUES
        ('a','u-office','return',now()-interval '20 minutes'),
        ('b','u-office','confirm',now()-interval '20 minutes'),
        ('withdraw','u-worker','withdraw',now()-interval '20 minutes'),
        ('a','u-worker','submit',now()-interval '10 minutes'),
        ('a','u-office','confirm',now()-interval '5 minutes');
      INSERT INTO research_probe_events(actor_user_id,id,case_id,role,name,at,rating,case_version,step) VALUES
        ('u-worker','p','a','worker','survey.effort',now()-interval '22 minutes',5,1,null),
        ('u-worker','q','a','worker','survey.fatigue',now()-interval '10 minutes',6,2,null),
        ('u-worker','r','a','worker','check.assigned',now()-interval '32 minutes',1,null,'control');
      INSERT INTO domain_events_outbox(id,case_id,actor_role,actor_user_id,event_type,occurred_at,attributes)
        VALUES ('t','a','worker','u-worker','telemetry.form.stepLeave',now()-interval '31 minutes',
          '{"activeDurationMs":10000,"idleDurationMs":50000,"hiddenDurationMs":30000}');
    `);
    const report = await readSample(client,id,true);
    assert.deepEqual([report.submitted,report.test,report.carryover,report.repeat,report.pending,report.withdrawn],[8,2,1,1,1,1]);
    assert.deepEqual(report.rows,[
      {workerCluster:1,reviewMinutes:10,result:"return",group:"control",effort:5,fatigue:null,activeMs:10000,idleMs:50000,hiddenMs:30000},
      {workerCluster:1,reviewMinutes:10,result:"confirm",group:null,effort:null,fatigue:null,activeMs:null,idleMs:null,hiddenMs:null},
    ]);
    assert.equal((await listResearchPeriods(client)).periods[0].endedAt,report.cutoff);
    await client.query("INSERT INTO audit_events(case_id,actor_user_id,action,created_at) VALUES ('pending','u-office','confirm',now()-interval '1 minute')");
    assert.deepEqual(await readSample(client,id,true),report);
    assert.deepEqual(await readSample(client,id),report);
  } finally { await pglite.close(); }
});
