import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { createProject } from "../lib/project-service.ts";
import { confirmCaseV1, patchCaseV1 } from "../lib/v1/correction-confirm-service.ts";
import { v1ErrorResponse } from "../lib/v1/http.ts";
import {
  assertResearchAdminV1,
  exportResearchDatasetV1,
  pseudonymizeIdV1,
  recordResearchTelemetryV1,
  submitHandoverCodingV1,
} from "../lib/v1/research-events-service.ts";
import { returnCaseV1, submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseDatasetExportQueryV1,
  parseHandoverCodingBodyV1,
  parseResearchTelemetryBodyV1,
} from "../lib/v1/schemas.ts";
import { createCaseV1 } from "../lib/v1/workspace-service.ts";

const TELEMETRY_RESPONSE_KEYS = [
  "studyId",
  "collectionActive",
  "phase",
  "recordedCount",
  "deduplicatedCount",
].sort();

const CODING_RESPONSE_KEYS = ["targetId", "codedAt", "agreementStats"].sort();
const AGREEMENT_STATS_KEYS = [
  "doubleCodedCount",
  "exactMatchRate",
  "cohensKappa",
  "quoteVerificationRate",
].sort();

const EXPORT_RESPONSE_KEYS = [
  "datasheet",
  "ocel2Payload",
  "correctionTriplesPayload",
  "episodesPayload",
].sort();

const DATASHEET_KEYS = [
  "datasetKind",
  "schemaVersion",
  "generatedAt",
  "rangeFrom",
  "rangeTo",
  "excludeTest",
  "recordCount",
  "pseudonymizationMethod",
  "excludedPersonalFields",
  "doubleCodedCount",
  "cohensKappa",
  "knownLimitations",
].sort();

const OCEL2_PAYLOAD_KEYS = ["objectTypes", "eventTypes", "objects", "events"].sort();
const OCEL2_OBJECT_KEYS = ["id", "type", "attributes"].sort();
const OCEL2_OBJECT_ATTR_KEYS = ["role", "source", "customerType", "coverage"].sort();
const OCEL2_EVENT_KEYS = ["id", "type", "time", "relationships", "attributes"].sort();
const OCEL2_EVENT_ATTR_KEYS = ["fieldKey", "reasonCode"].sort();

const TRIPLE_EXPORT_KEYS = [
  "tripleId",
  "caseAlias",
  "workerAlias",
  "officeAlias",
  "fieldKey",
  "preset",
  "customerType",
  "coverage",
  "photoCount",
  "workerOriginalRedacted",
  "officeFinalRedacted",
  "reasonCode",
  "humanVerifiedTheme",
  "correctedAt",
].sort();

const EPISODE_EXPORT_KEYS = [
  "timingMethod", "idleMinutes", "hiddenMinutes", "reviewOutcome",
  "episodeId",
  "caseAlias",
  "workerAlias",
  "submissionRound",
  "submittedAt",
  "dailySequence",
  "isLateShift",
  "mrtArm",
  "checkShown",
  "frictionZScore",
  "fillActiveMinutes",
  "effortRating",
  "fatigueRating",
  "returned",
  "inPlaceCorrectionCount",
  "reviewCycleMinutes",
].sort();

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

function assertNoSnakeCaseOrSlaKeys(value, path = "$") {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoSnakeCaseOrSlaKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (!value || typeof value !== "object") return;

  for (const [key, child] of Object.entries(value)) {
    assert.ok(!key.includes("_"), `Forbidden snake_case key "${key}" at ${path}.${key}`);
    for (const pattern of FORBIDDEN_SLA_PATTERNS) {
      assert.ok(!pattern.test(key), `Forbidden SLA key "${key}" at ${path}.${key}`);
    }
    assertNoSnakeCaseOrSlaKeys(child, `${path}.${key}`);
  }
}

async function assertErrorEnvelope(err, expectedStatus, expectedCode) {
  const res = v1ErrorResponse(err);
  assert.equal(res.status, expectedStatus);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ERROR_ENVELOPE_KEYS);
  assert.deepEqual(Object.keys(body.details).sort(), ERROR_DETAILS_KEYS);
  assert.equal(body.errorCode, expectedCode);
  assert.ok(typeof body.message === "string" && body.message.length > 0);
  assert.ok(typeof body.requestId === "string" && body.requestId.length > 0);
  assertNoSnakeCaseOrSlaKeys(body);
  return body;
}

async function expectApiError(fn, expectedStatus, expectedCode) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected error ${expectedCode} (${expectedStatus}) but call succeeded`);
  return assertErrorEnvelope(caught, expectedStatus, expectedCode);
}

async function makeDb({ maxMigration = "028" } = {}) {
  const db = new PGlite();
  const migrationDir = new URL("../migrations/", import.meta.url);
  const files = (await readdir(migrationDir))
    .filter((name) => name.endsWith(".sql"))
    .filter((name) => !maxMigration || name.slice(0, maxMigration.length) <= maxMigration)
    .sort();
  for (const name of files) {
    await db.exec(await readFile(new URL(name, migrationDir), "utf8"));
  }
  return db;
}

async function seedStaff(db, id, name, email, phone, staffCode, role) {
  await db.query(
    `INSERT INTO "user"(id, name, email, "phoneNumber", "emailVerified") VALUES ($1, $2, $3, $4, true)`,
    [id, name, email, phone],
  );
  await db.query(
    `INSERT INTO employees(user_id, staff_code, role, active, office_intake_member) VALUES ($1, $2, $3, true, $3 IN ('office','manager'))`,
    [id, staffCode, role],
  );
  return { userId: id, name, email, phone, staffCode, role, canWork: true };
}

const ADMIN_PHONE = "+85261234567";
const TEST_SECRET = "loop7-test-hmac-secret-2026";

async function setupHarness() {
  const db = await makeDb({ maxMigration: "034" });
  const worker = await seedStaff(db, "u-w1", "陳師傅", "w1@chittat.hk", "+85291112222", "W01", "worker");
  const office = await seedStaff(db, "u-o1", "陳美玲", "o1@chittat.hk", "+85293334444", "O01", "office");
  const admin = await seedStaff(db, "u-r1", "研究管理員", "research@chittat.hk", ADMIN_PHONE, "R01", "manager");
  const project = await createProject(db, office, {
    code: "PRJ-L7",
    name: "海濱廣場",
    property: "海濱廣場物業",
    contractRef: "CON-L7-01",
    coverage: "expired",
    coverageNotes: "已過保養期",
    brand: "Daikin",
    itemTerms: "30 days",
    previousCodes: [],
    active: true,
  });
  return { db, worker, office, admin, project };
}

async function createSubmitAndCorrectCase(db, worker, office, project, clientId, now, { isTest = false } = {}) {
  const created = await createCaseV1(
    db,
    worker,
    {
      clientId,
      date: "2026-11-27",
      customerType: "property",
      address: "九龍灣宏照道 18 號敏感地址",
      tower: "A座",
      floor: "12樓",
      flat: "1203室",
      customer: isTest ? "[TEST] 測試客戶有限公司" : "秘密客戶張大明有限公司",
      contact: "秘密聯絡人李小姐",
      occupant: "秘密住戶王先生",
      phone: "98765432",
    },
    now,
  );

  const item = {
    ...completeItem,
    id: "item-l7-1",
    preset: 8,
    description: "更換冷氣主板 聯絡 98765432",
    model: "WRONG-MODEL",
    brand: "Daikin",
    qty: 1,
    unit: "部",
    reference: "RM-1203",
    customReferenceUnitPrice: null,
    price: null,
  };

  const patchedWorker = await patchCaseV1(
    db,
    worker,
    created.id,
    {
      serverVersion: created.serverVersion,
      fields: {
        date: "2026-11-27",
        address: "九龍灣宏照道 18 號敏感地址",
        tower: completeFields.tower,
        floor: completeFields.floor,
        flat: completeFields.flat,
        customerType: "property",
        customer: isTest ? "[TEST] 測試客戶有限公司" : "秘密客戶張大明有限公司",
        contact: "秘密聯絡人李小姐",
        occupant: "秘密住戶王先生",
        phone: "98765432",
        brand: "Daikin",
        material: "R32",
        notes: "現場完成，聯絡電話 98765432",
        startedAt: "2026-11-27T09:00",
        completedAt: "2026-11-27T10:30",
        timeConfirmed: { startedAt: true, completedAt: true },
        items: [item],
      },
    },
    { now },
  );

  const submitted = await submitCaseV1(
    db,
    worker,
    created.id,
    { serverVersion: patchedWorker.serverVersion, resolutions: [] },
    { now },
  );

  // Office patches L1 model + L2 pricing and confirms
  const confirmTime = new Date(now.getTime() + 15 * 60_000);
  const patchedOffice = await patchCaseV1(
    db,
    office,
    created.id,
    {
      serverVersion: submitted.serverVersion,
      fields: {
        projectId: project.id,
        projectCode: project.code,
        projectName: project.name,
        coverage: "expired",
        items: [{ ...item, model: "FXAQ25PVE", price: "1200" }],
      },
      correctionReasons: [
        { fieldKey: "model", itemId: item.id, reasonCode: "inferredFromPhoto" },
      ],
    },
    { now: confirmTime },
  );

  const confirmed = await confirmCaseV1(
    db,
    office,
    created.id,
    { serverVersion: patchedOffice.serverVersion },
    { now: confirmTime },
  );

  return { caseId: created.id, submitted, confirmed };
}

test("Loop 7 migration 028 creates domain_events_outbox, research_double_codings, OCEL 2.0 views, and NO Loop 8 or SLA tables", async () => {
  const db = await makeDb();

  const tablesRes = await db.query(
    `SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  const tableMap = new Map(tablesRes.rows.map((r) => [r.table_name, r.table_type]));

  assert.equal(tableMap.get("domain_events_outbox"), "BASE TABLE");
  assert.equal(tableMap.get("research_double_codings"), "BASE TABLE");
  assert.equal(tableMap.get("v_ocel2_events"), "VIEW");
  assert.equal(tableMap.get("v_ocel2_objects"), "VIEW");

  for (const forbidden of [
    "analytics_snapshots",
    "shadow_risk_predictions",
    "sla_policies",
  ]) {
    assert.ok(!tableMap.has(forbidden), `Forbidden table "${forbidden}" must NOT exist in Loop 7`);
  }
});

test("Interface 7.1: telemetry recording, idempotent deduplication, strict validation (400), and 24h budget (429)", async () => {
  const { db, worker } = await setupHarness();
  const now = new Date("2026-11-27T08:00:00.000Z");
  const caseId = "11111111-2222-4333-8444-555566667777";

  const validBody = parseResearchTelemetryBodyV1(
    {
      studyId: "service-handover",
      events: [
        {
          id: "evt-step-leave-0001",
          schemaVersion: 2,
          caseId,
          eventName: "form.stepLeave",
          occurredAtMs: now.getTime() - 10_000,
          stepKey: "worker-work",
          fieldKey: null,
          activeDurationMs: 45_000,
          ratingValue: null,
          caseVersion: null,
          errorCode: null,
        },
        {
          id: "evt-survey-effort-0002",
          schemaVersion: 2,
          caseId,
          eventName: "survey.effort",
          occurredAtMs: now.getTime() - 5_000,
          stepKey: null,
          fieldKey: null,
          activeDurationMs: null,
          ratingValue: 6,
          caseVersion: 1,
          errorCode: null,
        },
        {
          id: "evt-api-err-0003",
          schemaVersion: 2,
          caseId,
          eventName: "net.apiError",
          occurredAtMs: now.getTime() - 2_000,
          stepKey: null,
          fieldKey: null,
          activeDurationMs: null,
          ratingValue: null,
          caseVersion: null,
          errorCode: "VERSION_CONFLICT",
        },
      ],
    },
    now,
  );

  const first = await recordResearchTelemetryV1(db, worker, validBody, { now });
  assert.deepEqual(Object.keys(first).sort(), TELEMETRY_RESPONSE_KEYS);
  assert.equal(first.studyId, "service-handover");
  assert.equal(first.collectionActive, true);
  assert.equal(first.phase, "mrt");
  assert.equal(first.recordedCount, 3);
  assert.equal(first.deduplicatedCount, 0);
  assertNoSnakeCaseOrSlaKeys(first);

  // Replay exact same batch -> 0 recorded, 3 deduplicated
  const replay = await recordResearchTelemetryV1(db, worker, validBody, { now });
  assert.equal(replay.recordedCount, 0);
  assert.equal(replay.deduplicatedCount, 3);
  assertNoSnakeCaseOrSlaKeys(replay);

  // Validation: timestamp out of [-7d, +60s] window -> 400 INVALID_TELEMETRY_EVENTS
  await expectApiError(
    async () =>
      parseResearchTelemetryBodyV1(
        {
          studyId: "service-handover",
          events: [
            {
              id: "evt-too-future-0004",
              schemaVersion: 2,
              caseId,
              eventName: "net.offline",
              occurredAtMs: now.getTime() + 120_000,
              stepKey: null,
              fieldKey: null,
              activeDurationMs: null,
              ratingValue: null,
              caseVersion: null,
              errorCode: null,
            },
          ],
        },
        now,
      ),
    400,
    "INVALID_TELEMETRY_EVENTS",
  );

  // Validation: survey.fatigue rating 8 (> 7) -> 400 INVALID_TELEMETRY_EVENTS
  await expectApiError(
    async () =>
      parseResearchTelemetryBodyV1(
        {
          studyId: "service-handover",
          events: [
            {
              id: "evt-bad-fatigue-0005",
              schemaVersion: 2,
              caseId,
              eventName: "survey.fatigue",
              occurredAtMs: now.getTime() - 1000,
              stepKey: null,
              fieldKey: null,
              activeDurationMs: null,
              ratingValue: 8,
              caseVersion: 1,
              errorCode: null,
            },
          ],
        },
        now,
      ),
    400,
    "INVALID_TELEMETRY_EVENTS",
  );

  // Budget: seed 1999 events in past 24h so adding 2 more exceeds 2000 -> 429 TELEMETRY_DAILY_BUDGET_EXCEEDED
  await db.query(
    `INSERT INTO domain_events_outbox (id, schema_version, event_type, actor_user_id, actor_role, objects, attributes, occurred_at)
     SELECT 'budget-seed-' || g::text, 2, 'telemetry.net.offline', $1, 'worker', '[]'::jsonb, '{}'::jsonb, $2::timestamptz
     FROM generate_series(1, 1996) AS g`,
    [worker.userId, new Date(now.getTime() - 60_000).toISOString()],
  );
  // Worker now has 3 + 1996 = 1999 events in 24h
  const overflowBody = parseResearchTelemetryBodyV1(
    {
      studyId: "service-handover",
      events: [
        {
          id: "evt-overflow-0001",
          schemaVersion: 2,
          caseId,
          eventName: "net.offline",
          occurredAtMs: now.getTime() - 500,
          stepKey: null,
          fieldKey: null,
          activeDurationMs: null,
          ratingValue: null,
          caseVersion: null,
          errorCode: null,
        },
        {
          id: "evt-overflow-0002",
          schemaVersion: 2,
          caseId,
          eventName: "net.reconnect",
          occurredAtMs: now.getTime() - 400,
          stepKey: null,
          fieldKey: null,
          activeDurationMs: null,
          ratingValue: null,
          caseVersion: null,
          errorCode: null,
        },
      ],
    },
    now,
  );

  await expectApiError(
    () => recordResearchTelemetryV1(db, worker, overflowBody, { now }),
    429,
    "TELEMETRY_DAILY_BUDGET_EXCEEDED",
  );
});

test("Interface 7.2: researchAdmin guard (403), 404 target check, blind coding persistence & exact Cohen's kappa", async () => {
  const { db, worker, office, admin, project } = await setupHarness();
  const now = new Date("2026-11-27T08:00:00.000Z");

  // Create a case with a correction triple AND another case with a return item
  const { caseId: c1 } = await createSubmitAndCorrectCase(
    db,
    worker,
    office,
    project,
    "22222222-3333-4444-8555-666677778888",
    now,
  );
  const triplesRes = await db.query(
    `SELECT id FROM case_correction_triples WHERE case_id = $1`,
    [c1],
  );
  assert.equal(triplesRes.rows.length, 1);
  const tripleId = String(triplesRes.rows[0].id);

  // Create & submit a second case, then return it to get a case_feedback_items row
  const c2 = "33333333-4444-4555-8666-777788889999";
  const created2 = await createCaseV1(
    db,
    worker,
    { clientId: c2, date: "2026-11-27", customerType: "property" },
    now,
  );
  const patched2 = await patchCaseV1(
    db,
    worker,
    c2,
    {
      serverVersion: created2.serverVersion,
      fields: {
        date: "2026-11-27",
        address: "九龍灣宏照道 18 號",
        tower: completeFields.tower,
        floor: completeFields.floor,
        flat: completeFields.flat,
        customerType: "property",
        customer: "海濱廣場物業",
        contact: completeFields.contact,
        occupant: completeFields.occupant,
        phone: completeFields.phone,
        brand: "Daikin",
        material: "R32",
        notes: completeFields.notes,
        startedAt: "2026-11-27T09:00",
        completedAt: "2026-11-27T10:30",
        timeConfirmed: { startedAt: true, completedAt: true },
        items: [
          {
            ...completeItem,
            id: "item-r2",
            preset: 1,
            description: "檢查及清潔冷氣機濾網",
            model: "FTXM35",
            brand: "Daikin",
            qty: 1,
            unit: "部",
            reference: "RM-1203",
            customReferenceUnitPrice: null,
            price: null,
          },
        ],
      },
    },
    { now },
  );
  const sub2 = await submitCaseV1(
    db,
    worker,
    c2,
    { serverVersion: patched2.serverVersion, resolutions: [] },
    { now },
  );
  const ret2 = await returnCaseV1(
    db,
    office,
    c2,
    {
      serverVersion: sub2.serverVersion,
      items: [
        {
          fieldKey: "photos",
          itemId: null,
          photoId: null,
          reasonCode: "missingPhoto",
          instruction: "請補拍銘牌相片",
        },
        {
          fieldKey: "notes",
          itemId: null,
          photoId: null,
          reasonCode: "unclearDescription",
          instruction: "請補充故障描述",
        },
      ],
    },
    { now },
  );
  const fb1 = ret2.feedbackItems[0].id;
  const fb2 = ret2.feedbackItems[1].id;

  // Non-admin (office) -> 403 RESEARCH_ADMIN_ONLY
  const codingBody1 = parseHandoverCodingBodyV1({
    targetId: tripleId,
    targetKind: "correctionTriple",
    humanTheme: "missing",
    humanReasonCode: "inferredFromPhoto",
    aiQuoteVerified: true,
  });
  await expectApiError(
    () => submitHandoverCodingV1(db, office, codingBody1, { researchAdminPhone: ADMIN_PHONE }),
    403,
    "RESEARCH_ADMIN_ONLY",
  );
  // Empty RESEARCH_ADMIN_PHONE denies everyone including admin
  await expectApiError(
    async () => assertResearchAdminV1(admin, ""),
    403,
    "RESEARCH_ADMIN_ONLY",
  );

  // Non-existent target -> 404 CODING_TARGET_NOT_FOUND
  const missingBody = parseHandoverCodingBodyV1({
    targetId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    targetKind: "returnItem",
    humanTheme: "missing",
    humanReasonCode: "missingPhoto",
    aiQuoteVerified: null,
  });
  await expectApiError(
    () => submitHandoverCodingV1(db, admin, missingBody, { researchAdminPhone: ADMIN_PHONE }),
    404,
    "CODING_TARGET_NOT_FOUND",
  );

  // Pre-seed AI predictions on all 3 targets to verify Cohen's kappa exact math:
  // Target 1 (tripleId): AI = missing,        Human = missing        (match, verified=true)
  // Target 2 (fb1):      AI = interpretation, Human = interpretation (match, verified=true)
  // Target 3 (fb2):      AI = coordination,   Human = interpretation (mismatch, verified=false)
  // n = 3, po = 2/3
  // human counts: missing=1, interpretation=2, coordination=0
  // ai counts:    missing=1, interpretation=1, coordination=1
  // pe = (1/3)*(1/3) + (2/3)*(1/3) + (0/3)*(1/3) = 3/9 = 1/3
  // kappa = (2/3 - 1/3) / (1 - 1/3) = (1/3) / (2/3) = 0.5
  // quoteVerificationRate = 2/3 = 0.6667
  await db.query(
    `INSERT INTO research_double_codings (target_id, target_kind, human_theme, human_reason_code, ai_theme, ai_reason_code, ai_evidence_quote, ai_quote_verified, coded_by)
     VALUES
       ($1, 'correctionTriple', 'unknown', 'other', 'missing', 'inferredFromPhoto', '從相片辨識型號', NULL, $4),
       ($2, 'returnItem', 'unknown', 'other', 'interpretation', 'missingPhoto', '請補拍銘牌相片', NULL, $4),
       ($3, 'returnItem', 'unknown', 'other', 'coordination', 'unclearDescription', '請補充故障描述', NULL, $4)`,
    [tripleId, fb1, fb2, admin.userId],
  );

  await submitHandoverCodingV1(db, admin, codingBody1, { researchAdminPhone: ADMIN_PHONE, now });
  await submitHandoverCodingV1(
    db,
    admin,
    parseHandoverCodingBodyV1({
      targetId: fb1,
      targetKind: "returnItem",
      humanTheme: "interpretation",
      humanReasonCode: "missingPhoto",
      aiQuoteVerified: true,
    }),
    { researchAdminPhone: ADMIN_PHONE, now },
  );
  const res3 = await submitHandoverCodingV1(
    db,
    admin,
    parseHandoverCodingBodyV1({
      targetId: fb2,
      targetKind: "returnItem",
      humanTheme: "interpretation",
      humanReasonCode: "unclearDescription",
      aiQuoteVerified: false,
    }),
    { researchAdminPhone: ADMIN_PHONE, now },
  );

  assert.deepEqual(Object.keys(res3).sort(), CODING_RESPONSE_KEYS);
  assert.deepEqual(Object.keys(res3.agreementStats).sort(), AGREEMENT_STATS_KEYS);
  assert.equal(res3.targetId, fb2);
  assert.equal(res3.agreementStats.doubleCodedCount, 3);
  assert.equal(res3.agreementStats.exactMatchRate, 0.6667);
  assert.equal(res3.agreementStats.cohensKappa, 0.5);
  assert.equal(res3.agreementStats.quoteVerificationRate, 0.6667);
  assertNoSnakeCaseOrSlaKeys(res3);
});

test("Interface 7.3: dataset export (ocel2, correctionTriples, episodes), HMAC stability, ZERO PII, excludeTest, 400 & 403", async () => {
  const { db, worker, office, admin, project } = await setupHarness();
  const now = new Date("2026-11-27T08:00:00.000Z");

  // Production case + test case
  const prodCaseId = "44444444-5555-4666-8777-888899990000";
  const testCaseId = "55555555-6666-4777-8888-999900001111";

  await createSubmitAndCorrectCase(db, worker, office, project, prodCaseId, now, { isTest: false });
  await createSubmitAndCorrectCase(db, worker, office, project, testCaseId, now, { isTest: true });

  // Align DB default wall-clock timestamps on case_versions & confirm audit_events to deterministic test clock
  await db.query(
    `UPDATE case_versions SET created_at = $1::timestamptz WHERE case_id = ANY($2::text[]) AND kind = 'service'`,
    [now.toISOString(), [prodCaseId, testCaseId]],
  );
  await db.query(
    `UPDATE audit_events SET created_at = $1::timestamptz WHERE case_id = ANY($2::text[]) AND action = 'confirm'`,
    [new Date(now.getTime() + 15 * 60_000).toISOString(), [prodCaseId, testCaseId]],
  );

  // Add telemetry for prodCaseId to populate episodes signals
  await recordResearchTelemetryV1(
    db,
    worker,
    parseResearchTelemetryBodyV1(
      {
        studyId: "service-handover",
        events: [
          {
            id: "evt-exp-arm-0001",
            schemaVersion: 2,
            caseId: prodCaseId,
            eventName: "check.assigned",
            occurredAtMs: now.getTime() - 30_000,
            stepKey: "check",
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: 2,
            caseVersion: null,
            errorCode: null,
          },
          {
            id: "evt-exp-shown-0002",
            schemaVersion: 2,
            caseId: prodCaseId,
            eventName: "check.shown",
            occurredAtMs: now.getTime() - 25_000,
            stepKey: null,
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: 2,
            caseVersion: null,
            errorCode: null,
          },
          {
            id: "evt-exp-step-0003",
            schemaVersion: 2,
            caseId: prodCaseId,
            eventName: "form.stepLeave",
            occurredAtMs: now.getTime() - 20_000,
            stepKey: "worker-work",
            fieldKey: null,
            activeDurationMs: 120_000, idleDurationMs: 60000, hiddenDurationMs: 180000,
            ratingValue: null,
            caseVersion: null,
            errorCode: null,
          },
          {
            id: "evt-exp-effort-0004",
            schemaVersion: 2,
            caseId: prodCaseId,
            eventName: "survey.effort",
            occurredAtMs: now.getTime() - 10_000,
            stepKey: null,
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: 5,
            caseVersion: 1,
            errorCode: null,
          },
          {
            id: "evt-exp-fatigue-0005",
            schemaVersion: 2,
            caseId: prodCaseId,
            eventName: "survey.fatigue",
            occurredAtMs: now.getTime() - 5_000,
            stepKey: null,
            fieldKey: null,
            activeDurationMs: null,
            ratingValue: 4,
            caseVersion: 1,
            errorCode: null,
          },
        ],
      },
      now,
    ),
    { now },
  );

  // 400 INVALID_EXPORT_RANGE (> 366 days or to < from)
  await expectApiError(
    async () =>
      parseDatasetExportQueryV1(
        new URLSearchParams({ datasetKind: "ocel2", from: "2025-01-01", to: "2026-11-27" }),
      ),
    400,
    "INVALID_EXPORT_RANGE",
  );
  await expectApiError(
    async () =>
      parseDatasetExportQueryV1(
        new URLSearchParams({ datasetKind: "ocel2", from: "2026-11-27", to: "2026-11-20" }),
      ),
    400,
    "INVALID_EXPORT_RANGE",
  );

  // 403 RESEARCH_ADMIN_ONLY for non-admin
  const ocelQuery = parseDatasetExportQueryV1(
    new URLSearchParams({ datasetKind: "ocel2", from: "2026-11-27", to: "2026-11-27", excludeTest: "1" }),
  );
  await expectApiError(
    () =>
      exportResearchDatasetV1(db, worker, ocelQuery, {
        researchAdminPhone: ADMIN_PHONE,
        pseudonymSecret: TEST_SECRET,
        now,
      }),
    403,
    "RESEARCH_ADMIN_ONLY",
  );

  const expectedCaseAlias = await pseudonymizeIdV1("CASE", prodCaseId, TEST_SECRET);
  const expectedCaseAlias2 = await pseudonymizeIdV1("CASE", prodCaseId, TEST_SECRET);
  assert.equal(expectedCaseAlias, expectedCaseAlias2);
  assert.match(expectedCaseAlias, /^CASE-[0-9A-F]{8}$/);

  const PII_TOKENS = [
    "秘密客戶張大明有限公司",
    "秘密聯絡人李小姐",
    "秘密住戶王先生",
    "98765432",
    "九龍灣宏照道 18 號敏感地址",
    prodCaseId,
    worker.userId,
    office.userId,
  ];

  // 1) Export ocel2
  const ocelRes = await exportResearchDatasetV1(db, admin, ocelQuery, {
    researchAdminPhone: ADMIN_PHONE,
    pseudonymSecret: TEST_SECRET,
    now,
  });
  assert.deepEqual(Object.keys(ocelRes).sort(), EXPORT_RESPONSE_KEYS);
  assert.deepEqual(Object.keys(ocelRes.datasheet).sort(), DATASHEET_KEYS);
  assert.equal(ocelRes.correctionTriplesPayload, null);
  assert.equal(ocelRes.episodesPayload, null);
  assert.ok(ocelRes.ocel2Payload);
  assert.deepEqual(Object.keys(ocelRes.ocel2Payload).sort(), OCEL2_PAYLOAD_KEYS);
  assert.ok(ocelRes.ocel2Payload.events.length >= 4);
  for (const obj of ocelRes.ocel2Payload.objects) {
    assert.deepEqual(Object.keys(obj).sort(), OCEL2_OBJECT_KEYS);
    assert.deepEqual(Object.keys(obj.attributes).sort(), OCEL2_OBJECT_ATTR_KEYS);
  }
  for (const evt of ocelRes.ocel2Payload.events) {
    assert.deepEqual(Object.keys(evt).sort(), OCEL2_EVENT_KEYS);
    assert.deepEqual(Object.keys(evt.attributes).sort(), OCEL2_EVENT_ATTR_KEYS);
  }
  assertNoSnakeCaseOrSlaKeys(ocelRes);
  const ocelJson = JSON.stringify(ocelRes);
  for (const token of PII_TOKENS) {
    assert.ok(!ocelJson.includes(token), `PII token "${token}" leaked into ocel2 export!`);
  }

  // 2) Export correctionTriples (excludeTest=1 should only include prodCase, not testCase)
  const triplesQuery = parseDatasetExportQueryV1(
    new URLSearchParams({
      datasetKind: "correctionTriples",
      from: "2026-11-27",
      to: "2026-11-27",
      excludeTest: "1",
    }),
  );
  const triplesRes = await exportResearchDatasetV1(db, admin, triplesQuery, {
    researchAdminPhone: ADMIN_PHONE,
    pseudonymSecret: TEST_SECRET,
    now,
  });
  assert.deepEqual(Object.keys(triplesRes).sort(), EXPORT_RESPONSE_KEYS);
  assert.equal(triplesRes.ocel2Payload, null);
  assert.equal(triplesRes.episodesPayload, null);
  assert.equal(triplesRes.correctionTriplesPayload.length, 1);
  assert.equal(triplesRes.datasheet.recordCount, 1);
  const tripleRow = triplesRes.correctionTriplesPayload[0];
  assert.deepEqual(Object.keys(tripleRow).sort(), TRIPLE_EXPORT_KEYS);
  assert.equal(tripleRow.caseAlias, expectedCaseAlias);
  assert.equal(tripleRow.fieldKey, "model");
  assert.equal(tripleRow.preset, 8);
  assert.equal(tripleRow.officeFinalRedacted, "FXAQ25PVE");
  assert.equal(tripleRow.reasonCode, "inferredFromPhoto");
  assertNoSnakeCaseOrSlaKeys(triplesRes);
  const triplesJson = JSON.stringify(triplesRes);
  for (const token of PII_TOKENS) {
    assert.ok(!triplesJson.includes(token), `PII token "${token}" leaked into correctionTriples export!`);
  }

  // 3) Export episodes (excludeTest=1)
  const episodesQuery = parseDatasetExportQueryV1(
    new URLSearchParams({
      datasetKind: "episodes",
      from: "2026-11-27",
      to: "2026-11-27",
      excludeTest: "1",
    }),
  );
  const episodesRes = await exportResearchDatasetV1(db, admin, episodesQuery, {
    researchAdminPhone: ADMIN_PHONE,
    pseudonymSecret: TEST_SECRET,
    now,
  });
  assert.deepEqual(Object.keys(episodesRes).sort(), EXPORT_RESPONSE_KEYS);
  assert.equal(episodesRes.ocel2Payload, null);
  assert.equal(episodesRes.correctionTriplesPayload, null);
  assert.equal(episodesRes.episodesPayload.length, 1);
  assert.equal(episodesRes.datasheet.recordCount, 1);
  const ep = episodesRes.episodesPayload[0];
  assert.deepEqual(Object.keys(ep).sort(), EPISODE_EXPORT_KEYS);
  assert.equal(ep.caseAlias, expectedCaseAlias);
  assert.equal(ep.submissionRound, 1);
  assert.equal(ep.dailySequence, 1);
  assert.equal(ep.isLateShift, true); // 08:00 UTC = 16:00 HKT
  assert.equal(ep.mrtArm, "check");
  assert.equal(ep.checkShown, true);
  assert.equal(ep.fillActiveMinutes, 2);
  assert.equal(ep.timingMethod, "split30s");
  assert.equal(ep.reviewOutcome, "confirm");
  assert.equal(ep.idleMinutes,1);
  assert.equal(ep.hiddenMinutes,3);
  assert.equal(ep.effortRating, 5);
  assert.equal(ep.fatigueRating, 4);
  assert.equal(ep.returned, false);
  assert.equal(ep.inPlaceCorrectionCount, 1);
  assert.equal(ep.reviewCycleMinutes, 15);
  assertNoSnakeCaseOrSlaKeys(episodesRes);
  const episodesJson = JSON.stringify(episodesRes);
  for (const token of PII_TOKENS) {
    assert.ok(!episodesJson.includes(token), `PII token "${token}" leaked into episodes export!`);
  }
});
