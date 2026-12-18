import { grantFixtureOffice } from './office-intake-fixture.mjs';
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { actionCase, createCase as legacyCreateCase, saveCase as legacySaveCase } from "../lib/case-service.ts";
import { createProject, deleteProject } from "../lib/project-service.ts";
import { computeBallState } from "../lib/v1/ball-state.ts";
import { PRICE_CATALOG_V1 } from "../lib/v1/price-catalog.ts";
import {
  parseCaseDetailQueryV1,
  parseCaseIdV1,
  parseCreateCaseBodyV1,
  parseWorkspaceQueryV1,
} from "../lib/v1/schemas.ts";
import {
  createCaseV1,
  getCaseDetailV1,
  getWorkspaceFingerprintV1,
  getWorkspaceV1,
} from "../lib/v1/workspace-service.ts";

const WORKSPACE_CASE_KEYS = [
  "id",
  "entryNo",
  "serviceNo",
  "ref",
  "invoiceRef",
  "rev",
  "source",
  "status",
  "serverVersion",
  "date",
  "address",
  "tower",
  "floor",
  "flat",
  "customer",
  "technician",
  "itemSummary",
  "itemCount",
  "photoCount",
  "unresolvedFeedbackCount",
  "updatedAt",
  "ballState",
].sort();

const BALL_STATE_KEYS = [
  "ballOwnerRole",
  "ballOwnerUserId",
  "ballOwnerName",
  "stageLabel",
  "stageEnteredAt",
  "waitingMinutes",
  "nextActionCode",
  "nextActionLabel",
].sort();

const SUMMARY_COUNTS_KEYS = [
  "submitted",
  "revision",
  "draft",
  "needsInfo",
  "approvedPendingIssue",
].sort();

const CASE_DETAIL_KEYS = [
  "id",
  "entryNo",
  "serviceNo",
  "ref",
  "invoiceRef",
  "rev",
  "source",
  "status",
  "serverVersion",
  "imported",
  "owner",
  "ownerUserId",
  "technician",
  "createdById",
  "createdByName",
  "lastEditedById",
  "lastEditedByName",
  "lastConfirmedById",
  "lastConfirmedByName",
  "createdAt",
  "updatedAt",
  "submittedAt",
  "approvedAt",
  "issuedAt",
  "date",
  "customerType",
  "address",
  "tower",
  "floor",
  "flat",
  "customer",
  "contact",
  "occupant",
  "phone",
  "projectId",
  "projectCode",
  "projectName",
  "contractRef",
  "brand",
  "coverage",
  "coverageNotes",
  "material",
  "notes",
  "startedAt",
  "completedAt",
  "timeConfirmed",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "invoiceDate",
  "discountAmount",
  "chargeAmount",
  "priceDrafts",
  "ledger",
  "items",
  "photos",
  "feedbackItems",
  "inPlaceCorrections",
  "ballState",
  "versionMeta",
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
  for (const [key, nested] of Object.entries(value)) {
    // Allow dynamic item IDs inside priceDrafts map, check all structural object keys
    if (!path.endsWith(".priceDrafts")) {
      assert.equal(key.includes("_"), false, `Unexpected snake_case key "${key}" at ${path}`);
      for (const pattern of FORBIDDEN_SLA_PATTERNS) {
        assert.equal(pattern.test(key), false, `Forbidden SLA key "${key}" at ${path}`);
      }
    }
    assertNoSnakeCaseOrSlaKeys(nested, `${path}.${key}`);
  }
}

function assertErrorEnvelopeShape(body) {
  assert.deepEqual(Object.keys(body).sort(), ERROR_ENVELOPE_KEYS);
  assert.equal(typeof body.errorCode, "string");
  assert.equal(typeof body.message, "string");
  assert.equal(typeof body.requestId, "string");
  assert.ok(body.requestId.length >= 8 && body.requestId.length <= 64);
  assert.deepEqual(Object.keys(body.details).sort(), ERROR_DETAILS_KEYS);
  assert.ok(Array.isArray(body.details.invalidFields));
  assertNoSnakeCaseOrSlaKeys(body);
}

async function createPgliteFixture({ maxMigration = null } = {}) {
  const database = new PGlite();
  const migrationFiles = (await readdir(new URL("../migrations/", import.meta.url)))
    .filter((file) => file.endsWith(".sql") && !file.startsWith("006_") && (!maxMigration || file.slice(0, 3) <= maxMigration))
    .sort();
  for (const name of migrationFiles) {
    await database.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  }
  const users = [
    ["f1e2d3c4-7777-4888-9999-000011112222", "W001", "楊師傅", "worker", false, "+85290000001"],
    ["f1e2d3c4-7777-4888-9999-000011113333", "W002", "李師傅", "worker", false, "+85290000002"],
    ["a1b2c3d4-1111-4222-8333-444455556666", "O001", "陳美玲", "office", true, "+85290000003"],
    ["b1b2c3d4-1111-4222-8333-444455557777", "M001", "王經理", "manager", false, "+85290000004"],
  ];
  for (const [id, code, name, role, canWork, phone] of users) {
    await database.query(
      `INSERT INTO "user"(id, name, email, "phoneNumber") VALUES ($1, $2, $3, $4)`,
      [id, name, `${code.toLowerCase()}@staff.invalid`, phone],
    );
    await database.query(
      `INSERT INTO employees(user_id, staff_code, role, can_work) VALUES ($1, $2, $3, $4)`,
      [id, code, role, canWork],
    );
    await grantFixtureOffice(database, id, role);
  }
  return database;
}

const worker1 = {
  userId: "f1e2d3c4-7777-4888-9999-000011112222",
  staffCode: "W001",
  name: "楊師傅",
  email: "w001@staff.invalid",
  phone: "+85290000001",
  role: "worker",
  canWork: false,
};

const worker2 = {
  userId: "f1e2d3c4-7777-4888-9999-000011113333",
  staffCode: "W002",
  name: "李師傅",
  email: "w002@staff.invalid",
  phone: "+85290000002",
  role: "worker",
  canWork: false,
};

const office1 = {
  userId: "a1b2c3d4-1111-4222-8333-444455556666",
  staffCode: "O001",
  name: "陳美玲",
  email: "o001@staff.invalid",
  phone: "+85290000003",
  role: "office",
  canWork: true,
};

test("migration 022 applies cleanly, adds stage_entered_at & index, and creates no SLA or Loop 2-8 tables", async () => {
  const db = await createPgliteFixture({ maxMigration: "022" });
  try {
    const col = await db.query(
      `SELECT column_name, is_nullable FROM information_schema.columns
       WHERE table_name = 'cases' AND column_name = 'stage_entered_at'`,
    );
    assert.equal(col.rows.length, 1);
    assert.equal(col.rows[0].is_nullable, "NO");

    const idx = await db.query(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'cases' AND indexname = 'cases_active_status_stage_idx'`,
    );
    assert.equal(idx.rows.length, 1);

    const forbiddenTables = await db.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'sla_policies', 'case_feedback_items', 'case_correction_triples',
           'price_catalog', 'case_signatures', 'case_quote_approvals',
           'idempotency_records', 'push_subscriptions', 'staff_notifications',
           'domain_events_outbox', 'analytics_snapshots', 'shadow_risk_predictions'
         )`,
    );
    assert.deepEqual(forbiddenTables.rows, []);
  } finally {
    await db.close();
  }
});

test("computeBallState maps all 7 statuses to exact 8 camelCase keys with 24/7 elapsed minutes and zero SLA fields", () => {
  const entered = "2026-11-27T01:20:00.000Z";
  const now = new Date("2026-11-27T06:30:00.000Z"); // 310 minutes later

  const cases = [
    ["editing", "worker", "completeAndSubmit", 310],
    ["submitted", "office", "reviewCase", 310],
    ["draft", "office", "confirmOrReturn", 310],
    ["revision", "office", "confirmOrReturn", 310],
    ["needsInfo", "worker", "fixReturnedFields", 310],
    ["approved", "office", "issueDocuments", 310],
    ["issued", "none", "none", 0],
  ];

  for (const [status, expectedRole, expectedAction, expectedWait] of cases) {
    const state = computeBallState(
      {
        status,
        source: "worker",
        ownerUserId: worker1.userId,
        createdById: worker1.userId,
        createdByName: worker1.name,
        technician: worker1.name,
        lastConfirmedById: office1.userId,
        lastConfirmedByName: office1.name,
      },
      entered,
      now,
    );
    assert.deepEqual(Object.keys(state).sort(), BALL_STATE_KEYS);
    assert.equal(state.ballOwnerRole, expectedRole);
    assert.equal(state.nextActionCode, expectedAction);
    assert.equal(state.waitingMinutes, expectedWait);
    assert.equal(state.stageEnteredAt, entered);
    assertNoSnakeCaseOrSlaKeys(state);
  }
});

test("POST /api/v1/cases service creates worker/office drafts with serverVersion=0, idempotency, and error handling", async () => {
  const db = await createPgliteFixture();
  try {
    const project = await createProject(db, office1, {
      name: "嘉享灣年度冷氣保養",
      property: "嘉享灣",
      code: "KHW-2026",
      contractRef: "CT-MAINT-2026-09",
      coverage: "contract",
      coverageNotes: "包人工檢查，零件另議",
      brand: "Daikin",
      itemTerms: "30天月結",
    });

    // Reject uppercase/invalid clientId & unknown properties
    assert.throws(
      () =>
        parseCreateCaseBodyV1({
          clientId: "NOT-A-UUID",
          date: "2026-11-27",
          customerType: "property",
        }),
      (err) => err.status === 400 && err.errorCode === "INVALID_CLIENT_ID",
    );

    assert.throws(
      () =>
        parseCreateCaseBodyV1({
          clientId: "9b2f7c10-3333-4444-8555-666677778888",
          date: "2026-11-27",
          customerType: "property",
          extraUnknownField: "nope",
        }),
      (err) => err.status === 400 && err.errorCode === "INVALID_REQUEST_BODY",
    );

    // Worker cannot pass projectCode or projectId -> 403 FORBIDDEN_ORIGIN
    await assert.rejects(
      createCaseV1(
        db,
        worker1,
        parseCreateCaseBodyV1({
          clientId: "9b2f7c10-3333-4444-8555-666677770001",
          date: "2026-11-27",
          customerType: "property",
          projectCode: "KHW-2026",
        }),
      ),
      (err) => err.status === 403 && err.errorCode === "FORBIDDEN_ORIGIN",
    );

    // Worker creates draft -> status=editing, serverVersion=0, commercial fields redacted to null
    const workerClientId = "9b2f7c10-3333-4444-8555-666677778888";
    const createdWorker = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: workerClientId,
        date: "2026-11-27",
        customerType: "property",
        address: "嘉享灣",
        tower: "2座",
        floor: "18",
        flat: "B",
        customer: "嘉享灣物業服務處",
        contact: "張主任",
        phone: "+85223456789",
      }),
    );

    assert.deepEqual(Object.keys(createdWorker).sort(), CASE_DETAIL_KEYS);
    assert.equal(createdWorker.id, workerClientId);
    assert.equal(createdWorker.serviceNo, "CT-MNA-0001");
    assert.equal(createdWorker.entryNo, "CT-MNA-0001");
    assert.equal(createdWorker.status, "editing");
    assert.equal(createdWorker.source, "worker");
    assert.equal(createdWorker.serverVersion, 0);
    assert.equal(createdWorker.discountAmount, null);
    assert.equal(createdWorker.chargeAmount, null);
    assert.equal(createdWorker.priceDrafts, null);
    assert.equal(createdWorker.ballState.ballOwnerRole, "worker");
    assert.equal(createdWorker.ballState.nextActionCode, "completeAndSubmit");
    assertNoSnakeCaseOrSlaKeys(createdWorker);

    // Idempotent retry by same worker returns existing record without allocating new CT-MNA number
    const retried = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: workerClientId,
        date: "2026-11-28",
        customerType: "owner",
        address: "Should Be Ignored On Retry",
      }),
    );
    assert.equal(retried.id, workerClientId);
    assert.equal(retried.serviceNo, "CT-MNA-0001");
    assert.equal(retried.address, "嘉享灣");

    // Cross-user clientId collision -> 404 CASE_NOT_FOUND
    await assert.rejects(
      createCaseV1(
        db,
        worker2,
        parseCreateCaseBodyV1({
          clientId: workerClientId,
          date: "2026-11-27",
          customerType: "property",
        }),
      ),
      (err) => err.status === 404 && err.errorCode === "CASE_NOT_FOUND",
    );

    // Office creates draft linked to project -> status=draft, serverVersion=0, commercial fields visible
    const officeClientId = "9b2f7c10-3333-4444-8555-666677779999";
    const createdOffice = await createCaseV1(
      db,
      office1,
      parseCreateCaseBodyV1({
        clientId: officeClientId,
        date: "2026-11-27",
        customerType: "property",
        address: "嘉享灣",
        projectId: project.id,
        projectCode: project.code,
      }),
    );
    assert.deepEqual(Object.keys(createdOffice).sort(), CASE_DETAIL_KEYS);
    assert.equal(createdOffice.serviceNo, "CT-MNA-0002");
    assert.equal(createdOffice.status, "draft");
    assert.equal(createdOffice.source, "office");
    assert.equal(createdOffice.serverVersion, 0);
    assert.equal(createdOffice.projectId, project.id);
    assert.equal(createdOffice.projectCode, "KHW-2026");
    assert.equal(createdOffice.projectName, "嘉享灣年度冷氣保養");
    assert.equal(createdOffice.coverage, "contract");
    assert.equal(createdOffice.fieldQuote, undefined);
    assert.equal(createdOffice.discountAmount, "0.00");
    assert.deepEqual(createdOffice.priceDrafts, {});
    assertNoSnakeCaseOrSlaKeys(createdOffice);

    // Deactivated project -> 400 INVALID_PROJECT
    await deleteProject(db, office1, { id: project.id, expectedCode: project.code });
    await assert.rejects(
      createCaseV1(
        db,
        office1,
        parseCreateCaseBodyV1({
          clientId: "9b2f7c10-3333-4444-8555-66667777aaaa",
          date: "2026-11-27",
          customerType: "property",
          projectId: project.id,
          projectCode: project.code,
        }),
      ),
      (err) => err.status === 400 && err.errorCode === "INVALID_PROJECT",
    );
  } finally {
    await db.close();
  }
});

test("GET /api/v1/cases/[caseId] redacts worker prices, supports idempotent markReviewOpened without version bump", async () => {
  const db = await createPgliteFixture();
  try {
    const project = await createProject(db, office1, {
      name: "嘉享灣",
      property: "嘉享灣",
      code: "KHW-01",
    });

    // Create & submit via legacy service to verify interop + stage_entered_at update
    const created = await legacyCreateCase(db, worker1, {
      ...completeFields,
      clientId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      customer: "嘉享灣物業服務處",
      address: "嘉享灣",
      phone: "+85223456789",
      startedAt: "2026-11-27T09:05",
      completedAt: "2026-11-27T09:50",
      notes: "室內機水盤淤塞",
      items: [{ ...completeItem, id: "item-01", preset: 8, qty: 2, description: "清洗室內機去水泵及水盤" }],
    });

    // Save same status should NOT reset stage_entered_at
    const oldEntered = "2026-11-27T00:00:00.000Z";
    await db.query("UPDATE cases SET stage_entered_at = $2 WHERE id = $1", [created.id, oldEntered]);
    const savedSame = await legacySaveCase(db, worker1, created.id, {
      serverVersion: created.serverVersion,
      notes: "更新現場備註",
      timeConfirmed: { startedAt: true, completedAt: true },
    });
    const afterSameSave = await db.query("SELECT stage_entered_at FROM cases WHERE id = $1", [created.id]);
    assert.equal(new Date(afterSameSave.rows[0].stage_entered_at).toISOString(), oldEntered);

    // Cross-status transition (editing -> submitted) MUST update stage_entered_at
    const submitted = await actionCase(db, worker1, created.id, "submit", savedSame.serverVersion);
    const afterSubmit = await db.query("SELECT stage_entered_at FROM cases WHERE id = $1", [created.id]);
    assert.notEqual(new Date(afterSubmit.rows[0].stage_entered_at).toISOString(), oldEntered);

    // Office sets commercial prices on submitted case
    const priced = await legacySaveCase(db, office1, created.id, {
      serverVersion: submitted.serverVersion,
      projectId: project.id,
      projectCode: project.code,
      discountAmount: "50",
      chargeAmount: "1250",
      priceDrafts: { "item-01": "650" },
      items: [{ ...submitted.items[0], price: 650 }],
    });

    // Worker fetches detail -> commercial pricing fields MUST be redacted to null
    const workerView = await getCaseDetailV1(db, worker1, created.id, { markReviewOpened: true });
    assert.deepEqual(Object.keys(workerView).sort(), CASE_DETAIL_KEYS);
    assert.equal(workerView.discountAmount, null);
    assert.equal(workerView.chargeAmount, null);
    assert.equal(workerView.priceDrafts, null);
    assert.equal(workerView.items[0].price, null);
    assert.equal(workerView.items[0].referenceUnitPrice, undefined);
    assert.equal(workerView.items[0].referenceSubtotal, undefined);
    assert.equal(workerView.fieldQuote, undefined);
    assertNoSnakeCaseOrSlaKeys(workerView);

    // Worker markReviewOpened=true must NOT insert a review audit event
    const reviewCountAfterWorker = await db.query(
      "SELECT count(*)::int AS n FROM audit_events WHERE case_id = $1 AND action = 'review'",
      [created.id],
    );
    assert.equal(reviewCountAfterWorker.rows[0].n, 0);

    // Office fetches detail with markReviewOpened=true -> sees commercial values AND records review once without bumping serverVersion
    const officeView1 = await getCaseDetailV1(db, office1, created.id, { markReviewOpened: true });
    assert.equal(officeView1.serverVersion, priced.serverVersion);
    assert.equal(officeView1.discountAmount, "50.00");
    assert.equal(officeView1.chargeAmount, "1250.00");
    assert.deepEqual(officeView1.priceDrafts, { "item-01": "650" });
    assert.equal(officeView1.items[0].price, "650.00");
    assertNoSnakeCaseOrSlaKeys(officeView1);

    // Second call with markReviewOpened=true in same submission round is idempotent
    const officeView2 = await getCaseDetailV1(db, office1, created.id, { markReviewOpened: true });
    assert.equal(officeView2.serverVersion, priced.serverVersion);
    const reviewEvents = await db.query(
      "SELECT count(*)::int AS n FROM audit_events WHERE case_id = $1 AND action = 'review'",
      [created.id],
    );
    assert.equal(reviewEvents.rows[0].n, 1);

    // Invalid UUID -> 400 INVALID_CASE_ID
    await assert.rejects(
      getCaseDetailV1(db, office1, "not-a-uuid", {}),
      (err) => err.status === 400 && err.errorCode === "INVALID_CASE_ID",
    );

    // Worker2 accessing Worker1 case -> 404 CASE_NOT_FOUND
    await assert.rejects(
      getCaseDetailV1(db, worker2, created.id, {}),
      (err) => err.status === 404 && err.errorCode === "CASE_NOT_FOUND",
    );

    // Unknown query param on case detail -> 400 INVALID_QUERY_PARAMS
    assert.throws(
      () => parseCaseDetailQueryV1(new URLSearchParams({ markReviewOpened: "true", slaOnly: "1" })),
      (err) => err.status === 400 && err.errorCode === "INVALID_QUERY_PARAMS",
    );
  } finally {
    await db.close();
  }
});

test("GET /api/v1/workspace returns schemaVersion=5, exact 5 summaryCounts, statusFilter, sorting, projects, 15 priceCatalog items, and ETag", async () => {
  const db = await createPgliteFixture();
  try {
    // Reject forbidden slaOnly query param
    assert.throws(
      () => parseWorkspaceQueryV1(new URLSearchParams({ slaOnly: "1" })),
      (err) => err.status === 400 && err.errorCode === "INVALID_QUERY_PARAMS",
    );
    assert.throws(
      () => parseWorkspaceQueryV1(new URLSearchParams({ statusFilter: "overdue" })),
      (err) => err.status === 400 && err.errorCode === "INVALID_QUERY_PARAMS",
    );

    await createProject(db, office1, {
      name: "嘉享灣年度冷氣保養",
      property: "嘉享灣",
      code: "KHW-2026",
      coverage: "contract",
    });

    // Create 4 cases across statuses with distinct stage_entered_at values to test sorting
    const cEditing = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: "11111111-1111-4111-8111-111111111111",
        date: "2026-11-27",
        customerType: "property",
        address: "Editing Case",
      }),
    );
    const cDraft = await createCaseV1(
      db,
      office1,
      parseCreateCaseBodyV1({
        clientId: "22222222-2222-4222-8222-222222222222",
        date: "2026-11-27",
        customerType: "property",
        address: "Draft Case",
      }),
    );
    const cSubmittedNew = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: "33333333-3333-4333-8333-333333333333",
        date: "2026-11-27",
        customerType: "property",
        address: "Submitted Newer",
      }),
    );
    const cSubmittedOld = await createCaseV1(
      db,
      worker2,
      parseCreateCaseBodyV1({
        clientId: "44444444-4444-4444-8444-444444444444",
        date: "2026-11-27",
        customerType: "property",
        address: "Submitted Older",
      }),
    );

    await db.query(
      "UPDATE cases SET status = 'submitted', stage_entered_at = '2026-11-27T05:00:00.000Z' WHERE id = $1",
      [cSubmittedNew.id],
    );
    await db.query(
      "UPDATE cases SET status = 'submitted', stage_entered_at = '2026-11-27T01:00:00.000Z' WHERE id = $1",
      [cSubmittedOld.id],
    );
    await db.query(
      "UPDATE cases SET status = 'draft', stage_entered_at = '2026-11-27T02:00:00.000Z' WHERE id = $1",
      [cDraft.id],
    );
    await db.query(
      "UPDATE cases SET status = 'editing', stage_entered_at = '2026-11-27T00:30:00.000Z' WHERE id = $1",
      [cEditing.id],
    );

    const now = new Date("2026-11-27T06:30:00.000Z");
    const etag1 = await getWorkspaceFingerprintV1(db, office1, "all");
    assert.match(etag1, /^W\/"ws-v1-office-all-/);

    const ws = await getWorkspaceV1(db, office1, { statusFilter: "all" }, now);
    assert.equal(ws.schemaVersion, 5);
    assert.equal(ws.serverTime, now.toISOString());
    assert.deepEqual(Object.keys(ws.summaryCounts).sort(), SUMMARY_COUNTS_KEYS);
    assert.deepEqual(ws.summaryCounts, {
      submitted: 2,
      revision: 0,
      draft: 1,
      needsInfo: 0,
      approvedPendingIssue: 0,
    });
    assert.equal(ws.staff.unreadNotificationCount, 0);
    assert.equal(ws.staff.canWork, true);
    assert.equal(ws.projects.length, 1);
    assert.equal(ws.priceCatalog.length, 15);
    assert.deepEqual(ws.priceCatalog, PRICE_CATALOG_V1);

    // Order: submitted (older wait first), then draft, then editing
    assert.deepEqual(
      ws.cases.map((c) => c.id),
      [cSubmittedOld.id, cSubmittedNew.id, cDraft.id, cEditing.id],
    );
    for (const item of ws.cases) {
      assert.deepEqual(Object.keys(item).sort(), WORKSPACE_CASE_KEYS);
      assert.deepEqual(Object.keys(item.ballState).sort(), BALL_STATE_KEYS);
    }
    assert.equal(ws.cases[0].ballState.waitingMinutes, 330);
    assert.equal(ws.cases[1].ballState.waitingMinutes, 90);
    assertNoSnakeCaseOrSlaKeys(ws);

    // statusFilter filters cases[] while preserving full summaryCounts
    const filtered = await getWorkspaceV1(db, office1, { statusFilter: "draft" }, now);
    assert.equal(filtered.cases.length, 1);
    assert.equal(filtered.cases[0].id, cDraft.id);
    assert.equal(filtered.summaryCounts.submitted, 2);

    // Worker sees only own cases and empty projects[]
    const workerWs = await getWorkspaceV1(db, worker1, { statusFilter: "all" }, now);
    assert.equal(workerWs.cases.length, 2);
    assert.deepEqual(workerWs.projects, []);
    assert.deepEqual(workerWs.priceCatalog, []);
    assertNoSnakeCaseOrSlaKeys(workerWs);
  } finally {
    await db.close();
  }
});

test("HTTP route handlers enforce auth, sameOrigin, ETag/304, status 200 on POST, and exact ErrorEnvelope", async () => {
  process.env.BETTER_AUTH_SECRET ||= "test-only-secret-more-than-32-characters";
  process.env.BETTER_AUTH_URL ||= "http://localhost:3000";

  const pglite = await createPgliteFixture();
  const prevPool = globalThis.maintenancePool;

  // Lightweight sequential Pool shim backed by PGlite (matches Hyperdrive max:1 behavior)
  const poolShim = {
    query: (sql, params) => pglite.query(sql, params),
    connect: async () => ({
      query: (sql, params) => pglite.query(sql, params),
      release: () => {},
    }),
    on: () => {},
  };
  globalThis.maintenancePool = poolShim;

  try {
    const { auth } = await import("../lib/auth.ts");
    const workspaceRoute = await import("../app/api/v1/workspace/route.ts");
    const casesRoute = await import("../app/api/v1/cases/route.ts");
    const caseDetailRoute = await import("../app/api/v1/cases/[caseId]/route.ts");

    // Seed password accounts & obtain real Better Auth bearer tokens for office1 and worker1
    const ctx = await auth.$context;
    const hashed = await ctx.password.hash("TestPassword123!");
    for (const userId of [office1.userId, worker1.userId]) {
      await pglite.query(
        `INSERT INTO account(id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
         VALUES ($1, $2, 'credential', $2, $3, now(), now())`,
        [`acc-${userId}`, userId, hashed],
      );
    }

    async function signInBearer(phone) {
      const res = await auth.handler(
        new Request("http://localhost:3000/api/auth/sign-in/phone-number", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ phoneNumber: phone, password: "TestPassword123!" }),
        }),
      );
      assert.equal(res.status, 200);
      const token = res.headers.get("set-auth-token");
      assert.ok(token, "Expected set-auth-token header from Better Auth bearer plugin");
      return token;
    }

    const officeToken = await signInBearer(office1.phone);
    const workerToken = await signInBearer(worker1.phone);

    // 1. Unauthenticated GET /api/v1/workspace -> 401 UNAUTHORIZED ErrorEnvelope
    const unauthRes = await workspaceRoute.GET(new Request("http://localhost:3000/api/v1/workspace"));
    assert.equal(unauthRes.status, 401);
    const unauthBody = await unauthRes.json();
    assertErrorEnvelopeShape(unauthBody);
    assert.equal(unauthBody.errorCode, "UNAUTHORIZED");

    // 2. Unknown query param slaOnly=1 -> 400 INVALID_QUERY_PARAMS
    const badQueryRes = await workspaceRoute.GET(
      new Request("http://localhost:3000/api/v1/workspace?slaOnly=1", {
        headers: { authorization: `Bearer ${officeToken}` },
      }),
    );
    assert.equal(badQueryRes.status, 400);
    const badQueryBody = await badQueryRes.json();
    assertErrorEnvelopeShape(badQueryBody);
    assert.equal(badQueryBody.errorCode, "INVALID_QUERY_PARAMS");
    assert.ok(badQueryBody.details.invalidFields.some((f) => f.fieldKey === "slaOnly"));

    // 3. Authenticated GET /api/v1/workspace -> 200 with ETag, then If-None-Match -> 304
    const wsRes1 = await workspaceRoute.GET(
      new Request("http://localhost:3000/api/v1/workspace", {
        headers: { authorization: `Bearer ${officeToken}` },
      }),
    );
    assert.equal(wsRes1.status, 200);
    const etag = wsRes1.headers.get("etag");
    assert.ok(etag && etag.startsWith('W/"ws-v1-'));
    assert.equal(wsRes1.headers.get("cache-control"), "private, no-cache");
    const wsPayload = await wsRes1.json();
    assert.equal(wsPayload.schemaVersion, 5);
    assertNoSnakeCaseOrSlaKeys(wsPayload);

    const wsRes304 = await workspaceRoute.GET(
      new Request("http://localhost:3000/api/v1/workspace", {
        headers: {
          authorization: `Bearer ${officeToken}`,
          "if-none-match": etag,
        },
      }),
    );
    assert.equal(wsRes304.status, 304);
    assert.equal(wsRes304.headers.get("etag"), etag);

    // 4. POST /api/v1/cases with bad Origin -> 403 FORBIDDEN_ORIGIN
    const badOriginRes = await casesRoute.POST(
      new Request("http://localhost:3000/api/v1/cases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${workerToken}`,
          origin: "https://evil.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          clientId: "55555555-5555-4555-8555-555555555555",
          date: "2026-11-27",
          customerType: "property",
        }),
      }),
    );
    assert.equal(badOriginRes.status, 403);
    const badOriginBody = await badOriginRes.json();
    assertErrorEnvelopeShape(badOriginBody);
    assert.equal(badOriginBody.errorCode, "FORBIDDEN_ORIGIN");

    // 5. POST /api/v1/cases by worker -> HTTP 200 with 64-key CaseDetailV1 & serverVersion=0
    const caseId = "55555555-5555-4555-8555-555555555555";
    const createRes = await casesRoute.POST(
      new Request("http://localhost:3000/api/v1/cases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${workerToken}`,
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          clientId: caseId,
          date: "2026-11-27",
          customerType: "property",
          address: "嘉享灣",
          customer: "嘉享灣物業服務處",
        }),
      }),
    );
    assert.equal(createRes.status, 200);
    const createdDetail = await createRes.json();
    assert.deepEqual(Object.keys(createdDetail).sort(), CASE_DETAIL_KEYS);
    assert.equal(createdDetail.id, caseId);
    assert.equal(createdDetail.serverVersion, 0);
    assert.equal(createdDetail.discountAmount, null);
    assertNoSnakeCaseOrSlaKeys(createdDetail);

    // 6. GET /api/v1/cases/[caseId] -> 200 with Cache-Control: private, no-store
    const detailRes = await caseDetailRoute.GET(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}?markReviewOpened=true`, {
        headers: { authorization: `Bearer ${officeToken}` },
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.headers.get("cache-control"), "private, no-store");
    const detailBody = await detailRes.json();
    assert.deepEqual(Object.keys(detailBody).sort(), CASE_DETAIL_KEYS);
    assert.equal(detailBody.discountAmount, "0.00");
    assertNoSnakeCaseOrSlaKeys(detailBody);

    // 7. GET /api/v1/cases/invalid-id -> 400 INVALID_CASE_ID
    const invalidIdRes = await caseDetailRoute.GET(
      new Request("http://localhost:3000/api/v1/cases/bad-id", {
        headers: { authorization: `Bearer ${officeToken}` },
      }),
      { params: Promise.resolve({ caseId: "bad-id" }) },
    );
    assert.equal(invalidIdRes.status, 400);
    const invalidIdBody = await invalidIdRes.json();
    assertErrorEnvelopeShape(invalidIdBody);
    assert.equal(invalidIdBody.errorCode, "INVALID_CASE_ID");
  } finally {
    globalThis.maintenancePool = prevPool;
    await pglite.close();
  }
});

test("returned work follows the submitting account even after technician changes", () => {
  const state = computeBallState({
    status: "needsInfo", source: "worker", ownerUserId: "original",
    createdByName: "Original submitter", technician: "Edited technician",
  }, null);
  assert.equal(state.ballOwnerRole, "worker");
  assert.equal(state.ballOwnerUserId, "original");
  assert.equal(state.ballOwnerName, "Original submitter");
});
