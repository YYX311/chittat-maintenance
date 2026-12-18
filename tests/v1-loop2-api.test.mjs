import { grantFixtureOffice } from './office-intake-fixture.mjs';
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { saveCase as legacySaveCase } from "../lib/case-service.ts";
import { returnCaseV1, submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseCreateCaseBodyV1,
  parseOptionalIdempotencyKey,
  parseReturnCaseBodyV1,
  parseSubmitCaseBodyV1,
} from "../lib/v1/schemas.ts";
import {
  createCaseV1,
  getCaseDetailV1,
  getWorkspaceV1,
} from "../lib/v1/workspace-service.ts";

const RETURN_RESPONSE_KEYS = [
  "caseId",
  "serviceNo",
  "status",
  "serverVersion",
  "updatedAt",
  "ballState",
  "feedbackItems",
  "notificationQueued",
].sort();

const SUBMIT_RESPONSE_KEYS = [
  "caseId",
  "serviceNo",
  "status",
  "serverVersion",
  "submissionRound",
  "submittedAt",
  "ballState",
  "surveyPrompt",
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

const FEEDBACK_ITEM_KEYS = [
  "id",
  "submissionRound",
  "fieldKey",
  "itemId",
  "photoId",
  "reasonCode",
  "instruction",
  "createdByName",
  "createdAt",
  "addressed",
  "workerReply",
  "resolved",
  "resolvedAt",
].sort();


const SURVEY_PROMPT_KEYS = ["shouldPrompt", "caseVersion"].sort();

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
    .filter(
      (file) =>
        file.endsWith(".sql") &&
        !file.startsWith("006_") &&
        (!maxMigration || file.slice(0, 3) <= maxMigration),
    )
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

async function seedCompleteWorkerCaseWithPhoto(db, caseId) {
  const created = await createCaseV1(
    db,
    worker1,
    parseCreateCaseBodyV1({
      clientId: caseId,
      date: "2026-11-27",
      customerType: "property",
      address: "嘉享灣",
      tower: "2座",
      floor: "18",
      flat: "B",
      customer: "嘉享灣物業服務處",
      contact: "張主任",
      occupant: "張先生",
      phone: "+85223456789",
    }),
  );

  const assetKey = `cases/${caseId}/photo-01.jpg`;
  await db.query(
    `INSERT INTO assets(key, case_id, uploaded_by, object_key, content_type, byte_size, sha256)
     VALUES ($1, $2, $3, $4, 'image/jpeg', 12345, $5)`,
    [assetKey, caseId, worker1.userId, assetKey, "a".repeat(64)],
  );

  const saved = await legacySaveCase(db, worker1, caseId, {
    serverVersion: created.serverVersion,
    ...completeFields,
    date: "2026-11-27",
    address: "嘉享灣",
    tower: "2座",
    floor: "18",
    flat: "B",
    customer: "嘉享灣物業服務處",
    contact: "張主任",
    occupant: "張先生",
    phone: "+85223456789",
    startedAt: "2026-11-27T09:05",
    completedAt: "2026-11-27T09:50",
    timeConfirmed: { startedAt: true, completedAt: true },
    notes: "室內機水盤淤塞滴水",
    items: [
      {
        ...completeItem,
        id: "item-01",
        preset: 8,
        qty: 2,
        unit: "部",
        brand: "Daikin",
        model: "FXAQ25PVE",
        description: "清洗室內機去水泵及水盤",
      },
    ],
    photos: [
      {
        id: "photo-01",
        assetKey,
        name: "nameplate.jpg",
        caption: "室外機銘牌",
      },
    ],
  });

  return { created, saved, assetKey };
}

test("migration 023 creates case_feedback_items and index cleanly with zero SLA or Features 3-8 tables", async () => {
  const db = await createPgliteFixture({ maxMigration: "023" });
  try {
    const cols = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'case_feedback_items'
       ORDER BY ordinal_position`,
    );
    assert.deepEqual(
      cols.rows.map((r) => r.column_name),
      [
        "id",
        "case_id",
        "submission_round",
        "field_key",
        "item_id",
        "photo_id",
        "reason_code",
        "instruction",
        "created_by",
        "created_at",
        "addressed",
        "worker_reply",
        "resolved",
        "resolved_at",
      ],
    );

    const idx = await db.query(
      `SELECT indexname FROM pg_indexes
       WHERE tablename = 'case_feedback_items' AND indexname = 'case_feedback_items_case_resolved_idx'`,
    );
    assert.equal(idx.rows.length, 1);

    const forbiddenTables = await db.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'sla_policies', 'case_correction_triples', 'price_catalog',
           'case_signatures', 'case_quote_approvals', 'idempotency_records',
           'push_subscriptions', 'staff_notifications', 'domain_events_outbox',
           'analytics_snapshots', 'shadow_risk_predictions'
         )`,
    );
    assert.deepEqual(forbiddenTables.rows, []);
  } finally {
    await db.close();
  }
});

test("Loop 2 full lifecycle: submit (round 1) -> multi-item return -> detail & workspace sync -> resubmission (round 2)", async () => {
  const db = await createPgliteFixture();
  try {
    const caseId = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
    const { saved } = await seedCompleteWorkerCaseWithPhoto(db, caseId);

    // 1. First submit (editing -> submitted)
    const submit1 = await submitCaseV1(
      db,
      worker1,
      caseId,
      parseSubmitCaseBodyV1({ serverVersion: saved.serverVersion, resolutions: [] }, caseId),
    );

    assert.deepEqual(Object.keys(submit1).sort(), SUBMIT_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(submit1.ballState).sort(), BALL_STATE_KEYS);
    assert.equal(submit1.fieldQuote, undefined);
    assert.deepEqual(Object.keys(submit1.surveyPrompt).sort(), SURVEY_PROMPT_KEYS);
    assert.equal(submit1.caseId, caseId);
    assert.equal(submit1.serviceNo, "CT-MNA-0001");
    assert.equal(submit1.status, "submitted");
    assert.equal(submit1.serverVersion, saved.serverVersion + 1);
    assert.equal(submit1.submissionRound, 1);
    assert.equal(submit1.ballState.ballOwnerRole, "office");
    assert.equal(submit1.ballState.stageLabel, "待維修部覆核");
    assert.equal(submit1.ballState.nextActionCode, "reviewCase");
    assert.equal(submit1.ballState.waitingMinutes, 0);
    assert.equal(submit1.surveyPrompt.caseVersion, submit1.serverVersion);
    assert.equal(typeof submit1.surveyPrompt.shouldPrompt, "boolean");
    assertNoSnakeCaseOrSlaKeys(submit1);

    // Verify frozen service snapshot in case_versions (revision 0)
    const versions1 = await db.query(
      "SELECT kind, revision, snapshot FROM case_versions WHERE case_id = $1 ORDER BY revision ASC",
      [caseId],
    );
    assert.equal(versions1.rows.length, 1);
    assert.equal(versions1.rows[0].kind, "service");
    assert.equal(versions1.rows[0].revision, 0);
    assert.equal(versions1.rows[0].snapshot.items[0].price, "");

    // 2. Office returns with 3 structured items: field-level, item-level, and photo-level
    const returnKey = "11111111-2222-4333-8444-555566667777";
    const returnBody = parseReturnCaseBodyV1(
      {
        serverVersion: submit1.serverVersion,
        items: [
          {
            fieldKey: "photos",
            itemId: null,
            photoId: "photo-01",
            reasonCode: "blurryPhoto",
            instruction: "室外機銘牌相片反光看不清型號，請補拍一張清晰近照。",
          },
          {
            fieldKey: "model",
            itemId: "item-01",
            photoId: null,
            reasonCode: "equipmentMismatch",
            instruction: "請核對室內機型號尾碼。",
          },
          {
            fieldKey: "completedAt",
            itemId: null,
            photoId: null,
            reasonCode: "timeDiscrepancy",
            instruction: "請確認現場實際完工時刻。",
          },
        ],
      },
      caseId,
    );

    const returned = await returnCaseV1(db, office1, caseId, returnBody, {
      idempotencyKey: returnKey,
    });

    assert.deepEqual(Object.keys(returned).sort(), RETURN_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(returned.ballState).sort(), BALL_STATE_KEYS);
    assert.equal(returned.caseId, caseId);
    assert.equal(returned.serviceNo, "CT-MNA-0001");
    assert.equal(returned.status, "needsInfo");
    assert.equal(returned.serverVersion, submit1.serverVersion + 1);
    assert.equal(returned.notificationQueued, false);
    assert.equal(returned.ballState.ballOwnerRole, "worker");
    assert.equal(returned.ballState.ballOwnerUserId, worker1.userId);
    assert.equal(returned.ballState.ballOwnerName, worker1.name);
    assert.equal(returned.ballState.stageLabel, "待師傅補充資料（3 項）");
    assert.equal(returned.ballState.nextActionCode, "fixReturnedFields");
    assert.equal(returned.ballState.nextActionLabel, "請按標註修改 3 個欄位並重新提交");
    assert.equal(returned.feedbackItems.length, 3);
    for (const fi of returned.feedbackItems) {
      assert.deepEqual(Object.keys(fi).sort(), FEEDBACK_ITEM_KEYS);
      assert.equal(fi.submissionRound, 1);
      assert.equal(fi.createdByName, office1.name);
      assert.equal(fi.addressed, false);
      assert.equal(fi.workerReply, "");
      assert.equal(fi.resolved, false);
      assert.equal(fi.resolvedAt, null);
    }
    assertNoSnakeCaseOrSlaKeys(returned);

    // 3. Idempotent retry of return with same X-Idempotency-Key returns same items without duplicating DB rows
    const returnedRetry = await returnCaseV1(db, office1, caseId, returnBody, {
      idempotencyKey: returnKey,
    });
    assert.equal(returnedRetry.serverVersion, returned.serverVersion);
    assert.deepEqual(
      returnedRetry.feedbackItems.map((f) => f.id),
      returned.feedbackItems.map((f) => f.id),
    );
    const dbFeedbackCount = await db.query(
      "SELECT count(*)::int AS n FROM case_feedback_items WHERE case_id = $1",
      [caseId],
    );
    assert.equal(dbFeedbackCount.rows[0].n, 3);

    // Same idempotency key with different payload -> 409 IDEMPOTENCY_CONFLICT
    await assert.rejects(
      returnCaseV1(
        db,
        office1,
        caseId,
        parseReturnCaseBodyV1(
          {
            serverVersion: submit1.serverVersion,
            items: [
              {
                fieldKey: "notes",
                itemId: null,
                photoId: null,
                reasonCode: "unclearDescription",
                instruction: "不同內容",
              },
            ],
          },
          caseId,
        ),
        { idempotencyKey: returnKey },
      ),
      (err) => err.status === 409 && err.errorCode === "IDEMPOTENCY_CONFLICT",
    );

    // 4. Loop 1 readers stay 100% synchronized with case_feedback_items
    const detailAfterReturn = await getCaseDetailV1(db, worker1, caseId);
    assert.equal(detailAfterReturn.status, "needsInfo");
    assert.equal(detailAfterReturn.feedbackItems.length, 3);
    assert.equal(detailAfterReturn.ballState.stageLabel, "待師傅補充資料（3 項）");
    assertNoSnakeCaseOrSlaKeys(detailAfterReturn);

    const wsAfterReturn = await getWorkspaceV1(db, worker1, { statusFilter: "all" });
    const summaryRow = wsAfterReturn.cases.find((c) => c.id === caseId);
    assert.ok(summaryRow);
    assert.equal(summaryRow.unresolvedFeedbackCount, 3);
    assert.equal(summaryRow.ballState.stageLabel, "待師傅補充資料（3 項）");
    assert.equal(wsAfterReturn.summaryCounts.needsInfo, 1);
    assertNoSnakeCaseOrSlaKeys(wsAfterReturn);

    const [fbPhoto, fbModel, fbCompleted] = returned.feedbackItems;

    // 5. Resubmission validation failures before fixing
    // 5a. Missing resolutions -> 400 UNRESOLVED_FEEDBACK_ITEMS
    await assert.rejects(
      submitCaseV1(
        db,
        worker1,
        caseId,
        parseSubmitCaseBodyV1({ serverVersion: returned.serverVersion, resolutions: [] }, caseId),
      ),
      (err) =>
        err.status === 400 &&
        err.errorCode === "UNRESOLVED_FEEDBACK_ITEMS" &&
        err.details.invalidFields.length === 3,
    );

    // 5b. Unchanged fields with workerReply < 2 chars -> 400 UNRESOLVED_FEEDBACK_ITEMS
    await assert.rejects(
      submitCaseV1(
        db,
        worker1,
        caseId,
        parseSubmitCaseBodyV1(
          {
            serverVersion: returned.serverVersion,
            resolutions: [
              { feedbackId: fbPhoto.id, workerReply: "好" },
              { feedbackId: fbModel.id, workerReply: "" },
              { feedbackId: fbCompleted.id, workerReply: " " },
            ],
          },
          caseId,
        ),
      ),
      (err) =>
        err.status === 400 &&
        err.errorCode === "UNRESOLVED_FEEDBACK_ITEMS" &&
        err.details.invalidFields.length === 3,
    );

    // 6. Worker edits photo + item model, leaves completedAt unchanged (will justify with >=2 char reply)
    const assetKey2 = `cases/${caseId}/photo-02.jpg`;
    await db.query(
      `INSERT INTO assets(key, case_id, uploaded_by, object_key, content_type, byte_size, sha256)
       VALUES ($1, $2, $3, $4, 'image/jpeg', 22345, $5)`,
      [assetKey2, caseId, worker1.userId, assetKey2, "b".repeat(64)],
    );

    const edited = await legacySaveCase(db, worker1, caseId, {
      serverVersion: returned.serverVersion,
      items: [
        {
          ...completeItem,
          id: "item-01",
          preset: 8,
          qty: 2,
          unit: "部",
          brand: "Daikin",
          model: "FXAQ25PVE-NEW",
          description: "清洗室內機去水泵及水盤",
        },
      ],
      photos: [
        {
          id: "photo-01",
          assetKey: assetKey2,
          name: "nameplate-clear.jpg",
          caption: "清晰重拍室外機銘牌",
        },
      ],
    });

    // 7. Worker resubmits (needsInfo -> submitted, round 2)
    const submitKey2 = "22222222-3333-4444-8555-666677778888";
    const submit2Body = parseSubmitCaseBodyV1(
      {
        serverVersion: edited.serverVersion,
        resolutions: [
          { feedbackId: fbPhoto.id, workerReply: "" }, // photo changed
          { feedbackId: fbModel.id, workerReply: "" }, // model changed
          { feedbackId: fbCompleted.id, workerReply: "已與物業核實確為 09:50 完工" }, // unchanged + >=2 char reply
        ],
      },
      caseId,
    );

    const submit2 = await submitCaseV1(db, worker1, caseId, submit2Body, {
      idempotencyKey: submitKey2,
    });

    assert.deepEqual(Object.keys(submit2).sort(), SUBMIT_RESPONSE_KEYS);
    assert.equal(submit2.status, "submitted");
    assert.equal(submit2.submissionRound, 2);
    assert.equal(submit2.serverVersion, edited.serverVersion + 1);
    assert.equal(submit2.ballState.ballOwnerRole, "office");
    assert.equal(submit2.ballState.stageLabel, "已補交 · 待維修部覆核");
    assert.equal(submit2.ballState.nextActionLabel, "請維修部核對師傅補交內容");
    assertNoSnakeCaseOrSlaKeys(submit2);

    // Idempotent retry of submit2 does not bump version or add a 3rd service snapshot
    const submit2Retry = await submitCaseV1(db, worker1, caseId, submit2Body, {
      idempotencyKey: submitKey2,
    });
    assert.equal(submit2Retry.serverVersion, submit2.serverVersion);
    assert.equal(submit2Retry.submissionRound, 2);

    const versions2 = await db.query(
      "SELECT revision FROM case_versions WHERE case_id = $1 AND kind = 'service' ORDER BY revision ASC",
      [caseId],
    );
    assert.deepEqual(
      versions2.rows.map((r) => r.revision),
      [0, 1],
    );

    // Verify case_feedback_items all marked addressed & resolved with timestamps & worker_reply
    const resolvedRows = await db.query(
      "SELECT id, addressed, resolved, resolved_at, worker_reply FROM case_feedback_items WHERE case_id = $1 ORDER BY created_at ASC",
      [caseId],
    );
    assert.equal(resolvedRows.rows.length, 3);
    for (const r of resolvedRows.rows) {
      assert.equal(r.addressed, true);
      assert.equal(r.resolved, true);
      assert.ok(r.resolved_at != null);
    }
    const completedFbRow = resolvedRows.rows.find((r) => r.id === fbCompleted.id);
    assert.equal(completedFbRow.worker_reply, "已與物業核實確為 09:50 完工");

    // Verify workspace reflects 0 unresolved feedback items and resubmission ballState
    const wsAfterResubmit = await getWorkspaceV1(db, office1, { statusFilter: "submitted" });
    const resubmittedSummary = wsAfterResubmit.cases.find((c) => c.id === caseId);
    assert.ok(resubmittedSummary);
    assert.equal(resubmittedSummary.unresolvedFeedbackCount, 0);
    assert.equal(resubmittedSummary.ballState.stageLabel, "已補交 · 待維修部覆核");
    assertNoSnakeCaseOrSlaKeys(wsAfterResubmit);
  } finally {
    await db.close();
  }
});

test("Return & submit reject invalid whitelists, references, role/status violations, missing fields, and version conflicts", async () => {
  const db = await createPgliteFixture();
  try {
    const caseId = "4fa85f64-5717-4562-b3fc-2c963f66afa7";

    // Schema-level rejections for return body -> 400 INVALID_RETURN_ITEMS
    const invalidReturnPayloads = [
      // Empty items
      { serverVersion: 1, items: [] },
      // Business field "price"
      {
        serverVersion: 1,
        items: [{ fieldKey: "price", itemId: "item-01", photoId: null, reasonCode: "other", instruction: "修改單價" }],
      },
      // Unknown fieldKey
      {
        serverVersion: 1,
        items: [{ fieldKey: "unknownField", itemId: null, photoId: null, reasonCode: "other", instruction: "不明欄位" }],
      },
      // Item-level field with itemId: null
      {
        serverVersion: 1,
        items: [{ fieldKey: "model", itemId: null, photoId: null, reasonCode: "equipmentMismatch", instruction: "缺少項目編號" }],
      },
      // Item-level field "brand" with itemId: null
      {
        serverVersion: 1,
        items: [{ fieldKey: "brand", itemId: null, photoId: null, reasonCode: "equipmentMismatch", instruction: "缺少項目編號" }],
      },
      // Non-item field with non-null itemId
      {
        serverVersion: 1,
        items: [{ fieldKey: "notes", itemId: "item-01", photoId: null, reasonCode: "unclearDescription", instruction: "不應傳 itemId" }],
      },
      // Whitespace-only instruction
      {
        serverVersion: 1,
        items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "unclearDescription", instruction: "   \t\n  " }],
      },
    ];

    for (const payload of invalidReturnPayloads) {
      assert.throws(
        () => parseReturnCaseBodyV1(payload, caseId),
        (err) => err.status === 400 && err.errorCode === "INVALID_RETURN_ITEMS",
      );
    }

    // Extra property on top-level body -> 400 INVALID_REQUEST_BODY
    assert.throws(
      () =>
        parseReturnCaseBodyV1(
          {
            serverVersion: 1,
            slaOverride: true,
            items: [
              { fieldKey: "notes", itemId: null, photoId: null, reasonCode: "other", instruction: "補充說明" },
            ],
          },
          caseId,
        ),
      (err) => err.status === 400 && err.errorCode === "INVALID_REQUEST_BODY",
    );

    // Invalid X-Idempotency-Key -> 400 INVALID_REQUEST_BODY
    assert.throws(
      () => parseOptionalIdempotencyKey("NOT-A-UUID-V4", caseId),
      (err) => err.status === 400 && err.errorCode === "INVALID_REQUEST_BODY",
    );

    // Incomplete draft case cannot submit -> 400 MISSING_REQUIRED_FIELDS
    const incompleteDraft = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: caseId,
        date: "2026-11-27",
        customerType: "property",
        address: "嘉享灣",
      }),
    );

    await assert.rejects(
      submitCaseV1(
        db,
        worker1,
        caseId,
        parseSubmitCaseBodyV1({ serverVersion: incompleteDraft.serverVersion, resolutions: [] }, caseId),
      ),
      (err) =>
        err.status === 400 &&
        err.errorCode === "MISSING_REQUIRED_FIELDS" &&
        err.details.invalidFields.length > 0,
    );

    // Non-owner worker2 & office1 cannot submit worker1's case -> 403 FORBIDDEN_ROLE_OR_STATUS
    await assert.rejects(
      submitCaseV1(
        db,
        worker2,
        caseId,
        parseSubmitCaseBodyV1({ serverVersion: incompleteDraft.serverVersion, resolutions: [] }, caseId),
      ),
      (err) => err.status === 403 && err.errorCode === "FORBIDDEN_ROLE_OR_STATUS",
    );
    await assert.rejects(
      submitCaseV1(
        db,
        office1,
        caseId,
        parseSubmitCaseBodyV1({ serverVersion: incompleteDraft.serverVersion, resolutions: [] }, caseId),
      ),
      (err) => err.status === 403 && err.errorCode === "FORBIDDEN_ROLE_OR_STATUS",
    );

    // Complete another case & test legacy signature compatibility + domain itemId/photoId + version conflict
    const caseId2 = "5fa85f64-5717-4562-b3fc-2c963f66afa8";
    const { saved: saved2 } = await seedCompleteWorkerCaseWithPhoto(db, caseId2);

    // Stale version on submit -> 409 VERSION_CONFLICT
    await assert.rejects(
      submitCaseV1(
        db,
        worker1,
        caseId2,
        parseSubmitCaseBodyV1({ serverVersion: saved2.serverVersion + 99, resolutions: [] }, caseId2),
      ),
      (err) =>
        err.status === 409 &&
        err.errorCode === "VERSION_CONFLICT" &&
        err.details.expectedServerVersion === saved2.serverVersion + 99 &&
        err.details.currentServerVersion === saved2.serverVersion,
    );

    // A historical voided signature must not block submission.
    await db.query(
      `UPDATE cases SET data = jsonb_set(data, '{fieldQuote}', '{"signatureStatus":"voidedByEdit"}'::jsonb) WHERE id = $1`,
      [caseId2],
    );
    const submitted2 = await submitCaseV1(
      db,
      worker1,
      caseId2,
      parseSubmitCaseBodyV1({ serverVersion: saved2.serverVersion, resolutions: [] }, caseId2),
    );

    // Worker cannot call return -> 403 FORBIDDEN_ROLE_OR_STATUS
    await assert.rejects(
      returnCaseV1(
        db,
        worker1,
        caseId2,
        parseReturnCaseBodyV1(
          {
            serverVersion: submitted2.serverVersion,
            items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "other", instruction: "無權操作" }],
          },
          caseId2,
        ),
      ),
      (err) => err.status === 403 && err.errorCode === "FORBIDDEN_ROLE_OR_STATUS",
    );

    // Nonexistent itemId -> 400 INVALID_RETURN_ITEMS
    await assert.rejects(
      returnCaseV1(
        db,
        office1,
        caseId2,
        parseReturnCaseBodyV1(
          {
            serverVersion: submitted2.serverVersion,
            items: [{ fieldKey: "qty", itemId: "item-does-not-exist", photoId: null, reasonCode: "quantityDiscrepancy", instruction: "核實數量" }],
          },
          caseId2,
        ),
      ),
      (err) => err.status === 400 && err.errorCode === "INVALID_RETURN_ITEMS",
    );

    // Nonexistent photoId -> 400 INVALID_RETURN_ITEMS
    await assert.rejects(
      returnCaseV1(
        db,
        office1,
        caseId2,
        parseReturnCaseBodyV1(
          {
            serverVersion: submitted2.serverVersion,
            items: [{ fieldKey: "photos", itemId: null, photoId: "photo-does-not-exist", reasonCode: "blurryPhoto", instruction: "補拍相片" }],
          },
          caseId2,
        ),
      ),
      (err) => err.status === 400 && err.errorCode === "INVALID_RETURN_ITEMS",
    );

    // Stale version on return -> 409 VERSION_CONFLICT
    await assert.rejects(
      returnCaseV1(
        db,
        office1,
        caseId2,
        parseReturnCaseBodyV1(
          {
            serverVersion: submitted2.serverVersion - 1,
            items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "unclearDescription", instruction: "補充描述" }],
          },
          caseId2,
        ),
      ),
      (err) =>
        err.status === 409 &&
        err.errorCode === "VERSION_CONFLICT" &&
        err.details.caseId === caseId2 &&
        err.details.expectedServerVersion === submitted2.serverVersion - 1 &&
        err.details.currentServerVersion === submitted2.serverVersion,
    );

    // Return succeeds once; returning again while already needsInfo -> 403 FORBIDDEN_ROLE_OR_STATUS
    const returned2 = await returnCaseV1(
      db,
      office1,
      caseId2,
      parseReturnCaseBodyV1(
        {
          serverVersion: submitted2.serverVersion,
          items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "unclearDescription", instruction: "補充描述" }],
        },
        caseId2,
      ),
    );
    await assert.rejects(
      returnCaseV1(
        db,
        office1,
        caseId2,
        parseReturnCaseBodyV1(
          {
            serverVersion: returned2.serverVersion,
            items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "unclearDescription", instruction: "重複退回" }],
          },
          caseId2,
        ),
      ),
      (err) => err.status === 403 && err.errorCode === "FORBIDDEN_ROLE_OR_STATUS",
    );
  } finally {
    await db.close();
  }
});

test("HTTP route handlers for POST /api/v1/cases/[caseId]/return and /submit enforce auth, origin, idempotency, and ErrorEnvelope", async () => {
  process.env.BETTER_AUTH_SECRET ||= "test-only-secret-more-than-32-characters";
  process.env.BETTER_AUTH_URL ||= "http://localhost:3000";

  const pglite = await createPgliteFixture();
  const prevPool = globalThis.maintenancePool;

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
    const returnRoute = await import("../app/api/v1/cases/[caseId]/return/route.ts");
    const submitRoute = await import("../app/api/v1/cases/[caseId]/submit/route.ts");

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
      return res.headers.get("set-auth-token");
    }

    const officeToken = await signInBearer(office1.phone);
    const workerToken = await signInBearer(worker1.phone);

    const caseId = "6fa85f64-5717-4562-b3fc-2c963f66afa9";
    const { saved } = await seedCompleteWorkerCaseWithPhoto(pglite, caseId);

    // 1. Missing Origin -> 403 FORBIDDEN_ORIGIN
    const badOriginRes = await submitRoute.POST(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}/submit`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${workerToken}`,
          "content-type": "application/json",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ serverVersion: saved.serverVersion, resolutions: [] }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(badOriginRes.status, 403);
    const badOriginBody = await badOriginRes.json();
    assertErrorEnvelopeShape(badOriginBody);
    assert.equal(badOriginBody.errorCode, "FORBIDDEN_ORIGIN");

    // 2. Unauthenticated -> 401 UNAUTHORIZED
    const unauthRes = await returnRoute.POST(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}/return`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ serverVersion: saved.serverVersion, items: [] }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(unauthRes.status, 401);
    const unauthBody = await unauthRes.json();
    assertErrorEnvelopeShape(unauthBody);
    assert.equal(unauthBody.errorCode, "UNAUTHORIZED");

    // 3. Authenticated worker submits via HTTP -> 200
    const submitRes = await submitRoute.POST(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}/submit`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${workerToken}`,
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-idempotency-key": "77777777-8888-4999-8aaa-bbbbbbbbbbbb",
        },
        body: JSON.stringify({ serverVersion: saved.serverVersion, resolutions: [] }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.headers.get("cache-control"), "private, no-store");
    const submitPayload = await submitRes.json();
    assert.deepEqual(Object.keys(submitPayload).sort(), SUBMIT_RESPONSE_KEYS);
    assert.equal(submitPayload.status, "submitted");
    assert.equal(submitPayload.submissionRound, 1);
    assertNoSnakeCaseOrSlaKeys(submitPayload);

    // 4. Authenticated office returns via HTTP -> 200
    const returnRes = await returnRoute.POST(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}/return`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${officeToken}`,
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-idempotency-key": "88888888-9999-4aaa-8bbb-cccccccccccc",
        },
        body: JSON.stringify({
          serverVersion: submitPayload.serverVersion,
          items: [
            {
              fieldKey: "notes",
              itemId: null,
              photoId: null,
              reasonCode: "unclearDescription",
              instruction: "請補充室內機出風溫度讀數。",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(returnRes.status, 200);
    assert.equal(returnRes.headers.get("cache-control"), "private, no-store");
    const returnPayload = await returnRes.json();
    assert.deepEqual(Object.keys(returnPayload).sort(), RETURN_RESPONSE_KEYS);
    assert.equal(returnPayload.status, "needsInfo");
    assert.equal(returnPayload.feedbackItems.length, 1);
    assertNoSnakeCaseOrSlaKeys(returnPayload);

    // 5. Invalid return body over HTTP -> 400 ErrorEnvelope
    const badReturnRes = await returnRoute.POST(
      new Request(`http://localhost:3000/api/v1/cases/${caseId}/return`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${officeToken}`,
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          serverVersion: returnPayload.serverVersion,
          items: [
            {
              fieldKey: "price",
              itemId: "item-01",
              photoId: null,
              reasonCode: "other",
              instruction: "不可退回商務欄位",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    assert.equal(badReturnRes.status, 400);
    const badReturnBody = await badReturnRes.json();
    assertErrorEnvelopeShape(badReturnBody);
    assert.equal(badReturnBody.errorCode, "INVALID_RETURN_ITEMS");
  } finally {
    globalThis.maintenancePool = prevPool;
    await pglite.close();
  }
});
