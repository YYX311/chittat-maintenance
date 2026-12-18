import { grantFixtureOffice } from './office-intake-fixture.mjs';
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { createProject } from "../lib/project-service.ts";
import {
  confirmCaseV1,
  generateDocumentV1,
  patchCaseV1,
} from "../lib/v1/correction-confirm-service.ts";
import { v1ErrorResponse } from "../lib/v1/http.ts";
import { submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseConfirmCaseBodyV1,
  parseCreateCaseBodyV1,
  parseGenerateDocumentBodyV1,
  parsePatchCaseBodyV1,
  parseSubmitCaseBodyV1,
} from "../lib/v1/schemas.ts";
import {
  createCaseV1,
  getCaseDetailV1,
} from "../lib/v1/workspace-service.ts";

const PATCH_RESPONSE_KEYS = [
  "caseId",
  "serviceNo",
  "status",
  "serverVersion",
  "updatedAt",
  "lastEditedById",
  "lastEditedByName",
  "ballState",
  "pendingCorrections",
].sort();

const PENDING_CORRECTION_KEYS = [
  "fieldKey",
  "itemId",
  "workerOriginalValue",
  "currentDraftValue",
  "reasonCode",
].sort();

const CONFIRM_RESPONSE_KEYS = [
  "caseId",
  "serviceNo",
  "ref",
  "invoiceRef",
  "rev",
  "status",
  "serverVersion",
  "approvedAt",
  "confirmedByName",
  "ballState",
  "recordedCorrectionCount",
  "workerNoticeQueued",
].sort();

const DOCUMENT_RESPONSE_KEYS = [
  "caseId",
  "kind",
  "revision",
  "fileName",
  "assetKey",
  "downloadUrl",
  "byteSize",
  "generatedAt",
  "caseStatus",
  "serverVersion",
  "ballState",
].sort();

const IN_PLACE_CORRECTION_KEYS = [
  "id",
  "fieldKey",
  "itemId",
  "workerOriginalValue",
  "officeFinalValue",
  "reasonCode",
  "correctedByName",
  "correctedAt",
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

async function captureV1Error(fn) {
  try {
    await fn();
    assert.fail("Expected function to throw an ApiV1HttpError");
  } catch (err) {
    const res = v1ErrorResponse(err);
    const body = await res.json();
    assertErrorEnvelopeShape(body);
    return { status: res.status, body };
  }
}

function createMemoryStore() {
  const objects = new Map();
  return {
    objects,
    async put(key, bytes) {
      objects.set(key, new Uint8Array(bytes));
    },
    async get(key) {
      const found = objects.get(key);
      if (!found) throw new Error("asset-missing");
      return found;
    },
    async remove(key) {
      objects.delete(key);
    },
  };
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

const office1 = {
  userId: "a1b2c3d4-1111-4222-8333-444455556666",
  staffCode: "O001",
  name: "陳美玲",
  email: "o001@staff.invalid",
  phone: "+85290000003",
  role: "office",
  canWork: true,
};

const manager1 = {
  userId: "b1b2c3d4-1111-4222-8333-444455557777",
  staffCode: "M001",
  name: "王經理",
  email: "m001@staff.invalid",
  phone: "+85290000004",
  role: "manager",
  canWork: false,
};

async function seedSubmittedWorkerCase(db, caseId, overrides = {}) {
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
      occupant: "陳先生",
      phone: "+85223456789",
    }),
  );

  const assetKey = `cases/${caseId}/photo-01.jpg`;
  await db.query(
    `INSERT INTO assets(key, case_id, uploaded_by, object_key, content_type, byte_size, sha256)
     VALUES ($1, $2, $3, $4, 'image/jpeg', 12345, $5)`,
    [assetKey, caseId, worker1.userId, assetKey, "a".repeat(64)],
  );

  const items = overrides.items ?? [
    {
      id: "item-01",
      preset: 8,
      description: "清洗室內機去水泵及水盤",
      model: "FXAQ-OLD",
      brand: "Daikin",
      unit: "部",
      reference: "",
      qty: 2,
      customReferenceUnitPrice: null,
      price: null,
    },
  ];

  const patched = await patchCaseV1(
    db,
    worker1,
    caseId,
    parsePatchCaseBodyV1({
      serverVersion: created.serverVersion,
      fields: {
        brand: "Daikin",
        material: "去水喉清潔劑 1 支",
        notes: "室內機水盤淤塞，已拆洗水泵。",
        startedAt: "2026-11-27T09:05",
        completedAt: "2026-11-27T09:50",
        timeConfirmed: { startedAt: true, completedAt: true },
        serviceRemark1: "現場測試去水暢順",
        items,
        photos: [
          {
            id: "photo-01",
            assetKey,
            name: "indoor_plate.jpg",
            caption: "室內機銘牌",
          },
        ],
      },
    }),
  );

  const submitted = await submitCaseV1(
    db,
    worker1,
    caseId,
    parseSubmitCaseBodyV1({
      serverVersion: patched.serverVersion,
      resolutions: [],
    }),
  );

  return { created, patched, submitted, assetKey };
}

test("migration 024 creates case_correction_triples & index cleanly with zero SLA or Loops 4-8 tables", async () => {
  const db = await createPgliteFixture({ maxMigration: "024" });
  try {
    const cols = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'case_correction_triples'
       ORDER BY ordinal_position`,
    );
    assert.deepEqual(
      cols.rows.map((r) => r.column_name),
      [
        "id",
        "case_id",
        "service_revision",
        "confirmation_revision",
        "field_key",
        "item_id",
        "worker_original_value",
        "office_final_value",
        "reason_code",
        "case_context",
        "photo_asset_keys",
        "worker_user_id",
        "office_user_id",
        "corrected_at",
      ],
    );

    const idx = await db.query(
      `SELECT indexname FROM pg_indexes
       WHERE tablename = 'case_correction_triples' AND indexname = 'case_correction_triples_case_idx'`,
    );
    assert.equal(idx.rows.length, 1);

    const forbiddenTables = await db.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'sla_policies',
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

test("PATCH /api/v1/cases/{caseId} enforces 3-tier L0/L1/L2 permissions, strict schema, asset ownership, optimistic lock & idempotency", async () => {
  const db = await createPgliteFixture();
  try {
    const caseId = "3fa85f64-5717-4562-b3fc-2c963f66a301";
    const { submitted, assetKey } = await seedSubmittedWorkerCase(db, caseId);

    // 1. Strict schema rejects unknown keys like customerSignature
    const unknownKeyErr = await captureV1Error(() =>
      parsePatchCaseBodyV1(
        {
          serverVersion: submitted.serverVersion,
          fields: { customerSignature: "forged-sig" },
        },
        caseId,
      ),
    );
    assert.equal(unknownKeyErr.status, 400);
    assert.equal(unknownKeyErr.body.errorCode, "INVALID_REQUEST_BODY");

    // 2. Invalid field value (qty > 10000 and bad discountAmount) -> 400 INVALID_FIELD_VALUE
    const invalidQtyErr = await captureV1Error(() =>
      parsePatchCaseBodyV1(
        {
          serverVersion: submitted.serverVersion,
          fields: {
            items: [
              {
                id: "item-01",
                preset: 8,
                description: "清洗",
                model: "FXAQ25PVE",
                brand: "Daikin",
                unit: "部",
                reference: "",
                qty: 10001,
                customReferenceUnitPrice: null,
                price: "650.00",
              },
            ],
          },
        },
        caseId,
      ),
    );
    assert.equal(invalidQtyErr.status, 400);
    assert.equal(invalidQtyErr.body.errorCode, "INVALID_FIELD_VALUE");
    assert.equal(invalidQtyErr.body.details.invalidFields[0].fieldKey, "qty");
    assert.equal(invalidQtyErr.body.details.invalidFields[0].itemId, "item-01");

    const invalidDiscountErr = await captureV1Error(() =>
      parsePatchCaseBodyV1(
        {
          serverVersion: submitted.serverVersion,
          fields: { discountAmount: "not-a-number" },
        },
        caseId,
      ),
    );
    assert.equal(invalidDiscountErr.status, 400);
    assert.equal(invalidDiscountErr.body.errorCode, "INVALID_FIELD_VALUE");

    // 3. L0 lock: Office cannot modify startedAt, completedAt, timeConfirmed, or add/delete photos on worker case
    const l0StartedErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: { startedAt: "2026-11-27T08:00" },
        }),
      ),
    );
    assert.equal(l0StartedErr.status, 403);
    assert.equal(l0StartedErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.equal(l0StartedErr.body.details.invalidFields[0].fieldKey, "startedAt");

    const l0CompletedErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: { completedAt: "2026-11-27T11:00" },
        }),
      ),
    );
    assert.equal(l0CompletedErr.status, 403);
    assert.equal(l0CompletedErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.equal(l0CompletedErr.body.details.invalidFields[0].fieldKey, "completedAt");

    const l0TimeConfirmedErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: { timeConfirmed: { startedAt: false, completedAt: false } },
        }),
      ),
    );
    assert.equal(l0TimeConfirmedErr.status, 403);
    assert.equal(l0TimeConfirmedErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.equal(l0TimeConfirmedErr.body.details.invalidFields[0].fieldKey, "timeConfirmed");

    const l0PhotoDeleteErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: { photos: [] },
        }),
      ),
    );
    assert.equal(l0PhotoDeleteErr.status, 403);
    assert.equal(l0PhotoDeleteErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.equal(l0PhotoDeleteErr.body.details.invalidFields[0].fieldKey, "photos");

    const l0PhotoAddErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: {
            photos: [
              { id: "photo-01", assetKey, name: "indoor_plate.jpg", caption: "室內機銘牌" },
              { id: "photo-02", assetKey: `cases/${caseId}/extra.jpg`, name: "extra.jpg", caption: "" },
            ],
          },
        }),
      ),
    );
    assert.equal(l0PhotoAddErr.status, 403);
    assert.equal(l0PhotoAddErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");

    // 4. Office CAN edit photo caption on existing worker photo + edit L1 & L2 fields
    const idempKey = "11111111-1111-4111-8111-111111111111";
    const officePatchBody = parsePatchCaseBodyV1({
      serverVersion: submitted.serverVersion,
      fields: {
        address: "嘉享灣（西灣河）",
        photos: [
          {
            id: "photo-01",
            assetKey,
            name: "indoor_plate.jpg",
            caption: "室內機銘牌及清洗後水盤",
          },
        ],
        items: [
          {
            id: "item-01",
            preset: 8,
            description: "清洗室內機去水泵及水盤",
            model: "FXAQ25PVE",
            brand: "Daikin",
            unit: "部",
            reference: "",
            qty: 2,
            customReferenceUnitPrice: null,
            price: "650.00",
          },
        ],
        discountAmount: "50.00",
        chargeAmount: "1250.00",
        remark: "付款期：發票日起 30 天內",
      },
      correctionReasons: [
        { fieldKey: "address", itemId: null, reasonCode: "customerMasterAligned" },
        { fieldKey: "model", itemId: "item-01", reasonCode: "inferredFromPhoto" },
      ],
    });

    const patchRes = await patchCaseV1(db, office1, caseId, officePatchBody, {
      idempotencyKey: idempKey,
    });
    assert.deepEqual(Object.keys(patchRes).sort(), PATCH_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(patchRes.ballState).sort(), BALL_STATE_KEYS);
    assertNoSnakeCaseOrSlaKeys(patchRes);

    assert.equal(patchRes.serverVersion, submitted.serverVersion + 1);
    assert.equal(patchRes.lastEditedById, office1.userId);
    assert.equal(patchRes.lastEditedByName, office1.name);
    assert.equal(patchRes.pendingCorrections.length, 2);

    for (const pc of patchRes.pendingCorrections) {
      assert.deepEqual(Object.keys(pc).sort(), PENDING_CORRECTION_KEYS);
    }

    const addressDiff = patchRes.pendingCorrections.find((c) => c.fieldKey === "address");
    assert.deepEqual(addressDiff, {
      fieldKey: "address",
      itemId: null,
      workerOriginalValue: "嘉享灣",
      currentDraftValue: "嘉享灣（西灣河）",
      reasonCode: "customerMasterAligned",
    });

    const modelDiff = patchRes.pendingCorrections.find((c) => c.fieldKey === "model");
    assert.deepEqual(modelDiff, {
      fieldKey: "model",
      itemId: "item-01",
      workerOriginalValue: "FXAQ-OLD",
      currentDraftValue: "FXAQ25PVE",
      reasonCode: "inferredFromPhoto",
    });

    // 5. Idempotency replay returns identical response without bumping version
    const patchReplay = await patchCaseV1(db, office1, caseId, officePatchBody, {
      idempotencyKey: idempKey,
    });
    assert.deepEqual(patchReplay, patchRes);

    // 6. Version conflict returns 409 VERSION_CONFLICT
    const conflictErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: submitted.serverVersion,
          fields: { notes: "stale edit" },
        }),
      ),
    );
    assert.equal(conflictErr.status, 409);
    assert.equal(conflictErr.body.errorCode, "VERSION_CONFLICT");
    assert.equal(conflictErr.body.details.expectedServerVersion, submitted.serverVersion);
    assert.equal(conflictErr.body.details.currentServerVersion, patchRes.serverVersion);

    // 7. Worker cannot edit submitted case -> 403 CASE_NOT_EDITABLE
    const workerNotEditableErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        worker1,
        caseId,
        parsePatchCaseBodyV1({
          serverVersion: patchRes.serverVersion,
          fields: { notes: "late edit" },
        }),
      ),
    );
    assert.equal(workerNotEditableErr.status, 403);
    assert.equal(workerNotEditableErr.body.errorCode, "CASE_NOT_EDITABLE");

    // 8. Worker L2 commercial field locks on a draft case in editing status
    const draftCaseId = "3fa85f64-5717-4562-b3fc-2c963f66a302";
    const workerDraft = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: draftCaseId,
        date: "2026-11-27",
        customerType: "property",
        address: "太古城",
      }),
    );

    const workerL2TopErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        worker1,
        draftCaseId,
        parsePatchCaseBodyV1({
          serverVersion: workerDraft.serverVersion,
          fields: { projectCode: "KHW-2026", discountAmount: "100.00" },
        }),
      ),
    );
    assert.equal(workerL2TopErr.status, 403);
    assert.equal(workerL2TopErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.deepEqual(
      workerL2TopErr.body.details.invalidFields.map((f) => f.fieldKey).sort(),
      ["discountAmount", "projectCode"],
    );

    const workerL2PriceErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        worker1,
        draftCaseId,
        parsePatchCaseBodyV1({
          serverVersion: workerDraft.serverVersion,
          fields: {
            items: [
              {
                id: "item-01",
                preset: 8,
                description: "清洗",
                model: "FXAQ25",
                brand: "Daikin",
                unit: "部",
                reference: "",
                qty: 1,
                customReferenceUnitPrice: null,
                price: "500.00",
              },
            ],
          },
        }),
      ),
    );
    assert.equal(workerL2PriceErr.status, 403);
    assert.equal(workerL2PriceErr.body.errorCode, "FIELD_READONLY_FOR_ROLE");
    assert.equal(workerL2PriceErr.body.details.invalidFields[0].fieldKey, "price");
    assert.equal(workerL2PriceErr.body.details.invalidFields[0].itemId, "item-01");

    // 9. Foreign photo assetKey rejected with 400 INVALID_FIELD_VALUE
    const foreignAssetErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        worker1,
        draftCaseId,
        parsePatchCaseBodyV1({
          serverVersion: workerDraft.serverVersion,
          fields: {
            photos: [
              {
                id: "photo-99",
                assetKey, // belongs to caseId, NOT draftCaseId
                name: "stolen.jpg",
                caption: "",
              },
            ],
          },
        }),
      ),
    );
    assert.equal(foreignAssetErr.status, 400);
    assert.equal(foreignAssetErr.body.errorCode, "INVALID_FIELD_VALUE");

    // 10. Office cannot edit worker editing case -> 403 CASE_NOT_EDITABLE
    const officeEditingErr = await captureV1Error(() =>
      patchCaseV1(
        db,
        office1,
        draftCaseId,
        parsePatchCaseBodyV1({
          serverVersion: workerDraft.serverVersion,
          fields: { remark: "too early" },
        }),
      ),
    );
    assert.equal(officeEditingErr.status, 403);
    assert.equal(officeEditingErr.body.errorCode, "CASE_NOT_EDITABLE");

    // 11. Internal _pendingCorrectionReasons is NEVER exposed on GET /api/v1/cases/{caseId}
    const detail = await getCaseDetailV1(db, office1, caseId);
    assert.equal("_pendingCorrectionReasons" in detail, false);
    assertNoSnakeCaseOrSlaKeys(detail);
  } finally {
    await db.close();
  }
});

test("POST /api/v1/cases/{caseId}/confirm validates gates, persists correction triples atomically, queues worker notice & populates GET detail", async () => {
  const db = await createPgliteFixture();
  try {
    const project = await createProject(db, office1, {
      code: "KHW-2026",
      name: "嘉享灣年度冷氣保養",
      property: "嘉享灣",
      contractRef: "CT-MAINT-2026-09",
      coverage: "expired",
      coverageNotes: "保養已屆滿",
      brand: "Daikin",
      itemTerms: "30 Days",
    });

    const caseId = "3fa85f64-5717-4562-b3fc-2c963f66a310";
    const { submitted, assetKey } = await seedSubmittedWorkerCase(db, caseId);

    // 1. Worker cannot confirm -> 403 FORBIDDEN_ROLE_OR_STATUS
    const workerConfirmErr = await captureV1Error(() =>
      confirmCaseV1(
        db,
        worker1,
        caseId,
        parseConfirmCaseBodyV1({ serverVersion: submitted.serverVersion }),
      ),
    );
    assert.equal(workerConfirmErr.status, 403);
    assert.equal(workerConfirmErr.body.errorCode, "FORBIDDEN_ROLE_OR_STATUS");

    // 2. Missing Project Code & item prices -> 400 MISSING_CONFIRMATION_FIELDS
    const missingFieldsErr = await captureV1Error(() =>
      confirmCaseV1(
        db,
        office1,
        caseId,
        parseConfirmCaseBodyV1({ serverVersion: submitted.serverVersion }),
      ),
    );
    assert.equal(missingFieldsErr.status, 400);
    assert.equal(missingFieldsErr.body.errorCode, "MISSING_CONFIRMATION_FIELDS");
    assert.ok(missingFieldsErr.body.details.invalidFields.length >= 1);

    // 3. Patch with L1 corrections + valid L2 Project Code & price, plus pending priceDrafts check
    const patchWithDraft = await patchCaseV1(
      db,
      office1,
      caseId,
      parsePatchCaseBodyV1({
        serverVersion: submitted.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          contractRef: project.contractRef,
          coverage: "expired",
          paymentTerms: "30 Days",
          address: "嘉享灣 2 座",
          priceDrafts: { "item-01": "650." },
          items: [
            {
              id: "item-01",
              preset: 8,
              description: "清洗室內機去水泵及水盤",
              model: "FXAQ25PVE",
              brand: "Daikin",
              unit: "部",
              reference: "",
              qty: 2,
              customReferenceUnitPrice: null,
              price: "650.00",
            },
          ],
        },
        correctionReasons: [
          { fieldKey: "model", itemId: "item-01", reasonCode: "inferredFromPhoto" },
          { fieldKey: "address", itemId: null, reasonCode: "customerMasterAligned" },
        ],
      }),
    );

    // Uncommitted priceDrafts blocks confirm -> 400 MISSING_CONFIRMATION_FIELDS
    const draftPriceErr = await captureV1Error(() =>
      confirmCaseV1(
        db,
        office1,
        caseId,
        parseConfirmCaseBodyV1({ serverVersion: patchWithDraft.serverVersion }),
      ),
    );
    assert.equal(draftPriceErr.status, 400);
    assert.equal(draftPriceErr.body.errorCode, "MISSING_CONFIRMATION_FIELDS");

    // Clear priceDrafts
    const readyPatch = await patchCaseV1(
      db,
      office1,
      caseId,
      parsePatchCaseBodyV1({
        serverVersion: patchWithDraft.serverVersion,
        fields: { priceDrafts: {} },
      }),
    );

    // 4. Version conflict -> 409 VERSION_CONFLICT
    const staleConfirmErr = await captureV1Error(() =>
      confirmCaseV1(
        db,
        office1,
        caseId,
        parseConfirmCaseBodyV1({ serverVersion: patchWithDraft.serverVersion }),
      ),
    );
    assert.equal(staleConfirmErr.status, 409);
    assert.equal(staleConfirmErr.body.errorCode, "VERSION_CONFLICT");

    // 5. Confirm with idempotency key succeeds and persists 2 correction triples
    const confirmIdempKey = "22222222-2222-4222-8222-222222222222";
    const confirmed = await confirmCaseV1(
      db,
      office1,
      caseId,
      parseConfirmCaseBodyV1({ serverVersion: readyPatch.serverVersion }),
      { idempotencyKey: confirmIdempKey },
    );

    assert.deepEqual(Object.keys(confirmed).sort(), CONFIRM_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(confirmed.ballState).sort(), BALL_STATE_KEYS);
    assertNoSnakeCaseOrSlaKeys(confirmed);

    assert.equal(confirmed.caseId, caseId);
    assert.match(confirmed.ref, /^CT-MNA\d{2}-Q-S-\d{3}$/);
    assert.equal(confirmed.invoiceRef, confirmed.ref.replace("-Q-", "-I-"));
    assert.equal(confirmed.rev, 0);
    assert.equal(confirmed.status, "approved");
    assert.equal(confirmed.serverVersion, readyPatch.serverVersion + 1);
    assert.equal(confirmed.confirmedByName, office1.name);
    assert.equal(confirmed.ballState.ballOwnerRole, "office");
    assert.equal(confirmed.ballState.nextActionCode, "issueDocuments");
    assert.equal(confirmed.recordedCorrectionCount, 2);
    assert.equal(confirmed.workerNoticeQueued, true);

    // 6. Idempotency replay returns identical response without duplicating triples
    const confirmReplay = await confirmCaseV1(
      db,
      office1,
      caseId,
      parseConfirmCaseBodyV1({ serverVersion: readyPatch.serverVersion }),
      { idempotencyKey: confirmIdempKey },
    );
    assert.deepEqual(confirmReplay, confirmed);

    // 7. Verify DB rows in case_correction_triples & audit_events
    const tripleRows = await db.query(
      `SELECT * FROM case_correction_triples WHERE case_id = $1 ORDER BY field_key ASC`,
      [caseId],
    );
    assert.equal(tripleRows.rows.length, 2);
    const modelTriple = tripleRows.rows.find((r) => r.field_key === "model");
    assert.equal(modelTriple.item_id, "item-01");
    assert.equal(modelTriple.worker_original_value, "FXAQ-OLD");
    assert.equal(modelTriple.office_final_value, "FXAQ25PVE");
    assert.equal(modelTriple.reason_code, "inferredFromPhoto");
    assert.equal(modelTriple.service_revision, 0);
    assert.equal(modelTriple.confirmation_revision, 0);
    assert.equal(modelTriple.worker_user_id, worker1.userId);
    assert.equal(modelTriple.office_user_id, office1.userId);
    assert.deepEqual(modelTriple.photo_asset_keys, [assetKey]);
    // Verify case_context excludes raw PII fields like phone/occupant
    assert.equal("phone" in modelTriple.case_context, false);
    assert.equal("occupant" in modelTriple.case_context, false);

    const noticeAudit = await db.query(
      `SELECT detail FROM audit_events WHERE case_id = $1 AND action = 'in-place-correction-notice'`,
      [caseId],
    );
    assert.equal(noticeAudit.rows.length, 1);
    assert.equal(noticeAudit.rows[0].detail.actionRequired, false);
    assert.equal(noticeAudit.rows[0].detail.count, 2);
    assert.equal(noticeAudit.rows[0].detail.targetWorkerUserId, worker1.userId);

    // 8. Subsequent GET /api/v1/cases/{caseId} populates inPlaceCorrections for BOTH office and worker
    const officeDetail = await getCaseDetailV1(db, office1, caseId);
    assertNoSnakeCaseOrSlaKeys(officeDetail);
    assert.equal(officeDetail.inPlaceCorrections.length, 2);
    for (const corr of officeDetail.inPlaceCorrections) {
      assert.deepEqual(Object.keys(corr).sort(), IN_PLACE_CORRECTION_KEYS);
    }

    const workerDetail = await getCaseDetailV1(db, worker1, caseId);
    assertNoSnakeCaseOrSlaKeys(workerDetail);
    assert.equal(workerDetail.inPlaceCorrections.length, 2);
    // Worker still gets commercial pricing redacted to null
    assert.equal(workerDetail.discountAmount, null);
    assert.equal(workerDetail.chargeAmount, null);
    assert.equal(workerDetail.priceDrafts, null);
    assert.equal(workerDetail.items[0].price, null);

    // 9. The office sets formal prices and confirms custom work directly.
    const quoteGateCaseId = "3fa85f64-5717-4562-b3fc-2c963f66a311";
    const { submitted: customSubmitted } = await seedSubmittedWorkerCase(db, quoteGateCaseId, {
      items: [
        {
          id: "item-custom",
          preset: 14,
          description: "自訂冷氣系統改造工程",
          model: "VRV-IV",
          brand: "Daikin",
          unit: "項",
          reference: "",
          qty: 1,
          customReferenceUnitPrice: "6500.00",
          price: null,
        },
      ],
    });

    const customPatch = await patchCaseV1(
      db,
      office1,
      quoteGateCaseId,
      parsePatchCaseBodyV1({
        serverVersion: customSubmitted.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          items: [
            {
              id: "item-custom",
              preset: 14,
              description: "自訂冷氣系統改造工程",
              model: "VRV-IV",
              brand: "Daikin",
              unit: "項",
              reference: "",
              qty: 1,
              customReferenceUnitPrice: "6500.00",
              price: "6500.00",
            },
          ],
        },
      }),
    );
    assert.equal(customPatch.fieldQuote, undefined);
    const confirmedCustom = await confirmCaseV1(
      db,
      office1,
      quoteGateCaseId,
      parseConfirmCaseBodyV1({ serverVersion: customPatch.serverVersion }),
    );
    assert.equal(confirmedCustom.status, "approved");
  } finally {
    await db.close();
  }
});

test("POST /api/v1/cases/{caseId}/documents enforces role/readiness, transitions approved->issued for BOTH invoice and quotation, and maps errors", async () => {
  const db = await createPgliteFixture();
  const store = createMemoryStore();
  try {
    const project = await createProject(db, manager1, {
      code: "TC-2026",
      name: "太古城冷氣維修合約",
      property: "太古城",
      contractRef: "CT-TC-2026-01",
      coverage: "expired",
      coverageNotes: "",
      brand: "Daikin",
      itemTerms: "30 Days",
    });

    // Case A: test worker service PDF, office confirmation PDF, and invoice PDF triggering approved -> issued
    const caseA = "3fa85f64-5717-4562-b3fc-2c963f66a320";
    const { submitted: subA } = await seedSubmittedWorkerCase(db, caseA);

    // Worker can generate service PDF on submitted case
    const workerServiceDoc = await generateDocumentV1(
      db,
      store,
      worker1,
      caseA,
      parseGenerateDocumentBodyV1({ kind: "service", revision: null }),
    );
    assert.deepEqual(Object.keys(workerServiceDoc).sort(), DOCUMENT_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(workerServiceDoc.ballState).sort(), BALL_STATE_KEYS);
    assertNoSnakeCaseOrSlaKeys(workerServiceDoc);
    assert.equal(workerServiceDoc.kind, "service");
    assert.equal(workerServiceDoc.revision, 0);
    assert.equal(workerServiceDoc.caseStatus, "submitted");
    assert.ok(workerServiceDoc.byteSize > 100);
    assert.ok(workerServiceDoc.downloadUrl.startsWith("/api/assets/"));

    // Worker is forbidden from generating confirmation/quotation/invoice
    for (const forbiddenKind of ["confirmation", "quotation", "invoice"]) {
      const err = await captureV1Error(() =>
        generateDocumentV1(
          db,
          store,
          worker1,
          caseA,
          parseGenerateDocumentBodyV1({ kind: forbiddenKind, revision: null }),
        ),
      );
      assert.equal(err.status, 403);
      assert.equal(err.body.errorCode, "DOCUMENT_NOT_READY_OR_FORBIDDEN");
    }

    // Office cannot generate quotation before confirmation -> 403 DOCUMENT_NOT_READY_OR_FORBIDDEN
    const notReadyErr = await captureV1Error(() =>
      generateDocumentV1(
        db,
        store,
        office1,
        caseA,
        parseGenerateDocumentBodyV1({ kind: "quotation", revision: null }),
      ),
    );
    assert.equal(notReadyErr.status, 403);
    assert.equal(notReadyErr.body.errorCode, "DOCUMENT_NOT_READY_OR_FORBIDDEN");

    // Prepare & confirm Case A (zero L1 diffs -> workerNoticeQueued: false)
    assert.equal(workerServiceDoc.serverVersion, subA.serverVersion + 1);
    const patchA = await patchCaseV1(
      db,
      office1,
      caseA,
      parsePatchCaseBodyV1({
        serverVersion: workerServiceDoc.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          items: [
            {
              id: "item-01",
              preset: 8,
              description: "清洗室內機去水泵及水盤",
              model: "FXAQ-OLD",
              brand: "Daikin",
              unit: "部",
              reference: "",
              qty: 2,
              customReferenceUnitPrice: null,
              price: "650.00",
            },
          ],
        },
      }),
    );
    const confA = await confirmCaseV1(
      db,
      office1,
      caseA,
      parseConfirmCaseBodyV1({ serverVersion: patchA.serverVersion }),
    );
    assert.equal(confA.recordedCorrectionCount, 0);
    assert.equal(confA.workerNoticeQueued, false);

    // Non-existent revision -> 404 REVISION_NOT_FOUND
    const revNotFoundErr = await captureV1Error(() =>
      generateDocumentV1(
        db,
        store,
        office1,
        caseA,
        parseGenerateDocumentBodyV1({ kind: "invoice", revision: 99 }),
      ),
    );
    assert.equal(revNotFoundErr.status, 404);
    assert.equal(revNotFoundErr.body.errorCode, "REVISION_NOT_FOUND");

    // Office generates confirmation PDF (maps to confirmed-service); case remains approved
    const confirmationDoc = await generateDocumentV1(
      db,
      store,
      office1,
      caseA,
      parseGenerateDocumentBodyV1({ kind: "confirmation", revision: null }),
    );
    assert.deepEqual(Object.keys(confirmationDoc).sort(), DOCUMENT_RESPONSE_KEYS);
    assertNoSnakeCaseOrSlaKeys(confirmationDoc);
    assert.equal(confirmationDoc.kind, "confirmation");
    assert.equal(confirmationDoc.caseStatus, "approved");
    assert.equal(confirmationDoc.ballState.ballOwnerRole, "office");

    // Office generates INVOICE PDF -> transitions approved -> issued & ballOwnerRole === "none"!
    const invoiceDoc = await generateDocumentV1(
      db,
      store,
      office1,
      caseA,
      parseGenerateDocumentBodyV1({ kind: "invoice", revision: 0 }),
    );
    assert.deepEqual(Object.keys(invoiceDoc).sort(), DOCUMENT_RESPONSE_KEYS);
    assert.deepEqual(Object.keys(invoiceDoc.ballState).sort(), BALL_STATE_KEYS);
    assertNoSnakeCaseOrSlaKeys(invoiceDoc);
    assert.equal(invoiceDoc.kind, "invoice");
    assert.equal(invoiceDoc.revision, 0);
    assert.equal(invoiceDoc.fileName, `${confA.invoiceRef}.pdf`);
    assert.equal(invoiceDoc.caseStatus, "issued");
    assert.equal(invoiceDoc.ballState.ballOwnerRole, "none");
    assert.equal(invoiceDoc.ballState.nextActionCode, "none");
    assert.equal(invoiceDoc.ballState.waitingMinutes, 0);

    // Repeating invoice request reuses cached PDF asset without bumping version
    const invoiceDocCached = await generateDocumentV1(
      db,
      store,
      office1,
      caseA,
      parseGenerateDocumentBodyV1({ kind: "invoice", revision: 0 }),
    );
    assert.equal(invoiceDocCached.assetKey, invoiceDoc.assetKey);
    assert.equal(invoiceDocCached.serverVersion, invoiceDoc.serverVersion);
    assert.equal(invoiceDocCached.caseStatus, "issued");

    // Verify CaseDetailV1.versionMeta.issuedDocuments includes mapped "confirmation" + "invoice" + "service"
    const detailAfterDocs = await getCaseDetailV1(db, office1, caseA);
    assertNoSnakeCaseOrSlaKeys(detailAfterDocs);
    const issuedKinds = detailAfterDocs.versionMeta.issuedDocuments.map((d) => d.kind).sort();
    assert.ok(issuedKinds.includes("confirmation"));
    assert.ok(issuedKinds.includes("invoice"));
    assert.ok(issuedKinds.includes("service"));

    // Case B: test QUOTATION PDF triggering approved -> issued
    const caseB = "3fa85f64-5717-4562-b3fc-2c963f66a321";
    const { submitted: subB } = await seedSubmittedWorkerCase(db, caseB);
    const patchB = await patchCaseV1(
      db,
      office1,
      caseB,
      parsePatchCaseBodyV1({
        serverVersion: subB.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          remark: "標準報價條款，有效期 30 日。",
          items: [
            {
              id: "item-01",
              preset: 8,
              description: "清洗室內機去水泵及水盤",
              model: "FXAQ25PVE",
              brand: "Daikin",
              unit: "部",
              reference: "",
              qty: 1,
              customReferenceUnitPrice: null,
              price: "650.00",
            },
          ],
        },
      }),
    );
    const confB = await confirmCaseV1(
      db,
      office1,
      caseB,
      parseConfirmCaseBodyV1({ serverVersion: patchB.serverVersion }),
    );
    const quoteDoc = await generateDocumentV1(
      db,
      store,
      office1,
      caseB,
      parseGenerateDocumentBodyV1({ kind: "quotation", revision: null }),
    );
    assert.deepEqual(Object.keys(quoteDoc).sort(), DOCUMENT_RESPONSE_KEYS);
    assertNoSnakeCaseOrSlaKeys(quoteDoc);
    assert.equal(quoteDoc.kind, "quotation");
    assert.equal(quoteDoc.fileName, `${confB.ref}.pdf`);
    assert.equal(quoteDoc.caseStatus, "issued");
    assert.equal(quoteDoc.ballState.ballOwnerRole, "none");
    assert.equal(quoteDoc.ballState.nextActionCode, "none");

    // Case C: test 400 REMARK_OVERFLOWS_SINGLE_PAGE when quotation remark exceeds single-page PDF layout
    const caseC = "3fa85f64-5717-4562-b3fc-2c963f66a322";
    const { submitted: subC } = await seedSubmittedWorkerCase(db, caseC);
    const hugeRemark = Array.from({ length: 45 }, (_, i) => `${i + 1}. 備註條款內容過長測試段落`).join("\n");
    const patchC = await patchCaseV1(
      db,
      office1,
      caseC,
      parsePatchCaseBodyV1({
        serverVersion: subC.serverVersion,
        fields: {
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          remark: hugeRemark,
          items: [
            {
              id: "item-01",
              preset: 8,
              description: "清洗室內機去水泵及水盤",
              model: "FXAQ25PVE",
              brand: "Daikin",
              unit: "部",
              reference: "",
              qty: 1,
              customReferenceUnitPrice: null,
              price: "650.00",
            },
          ],
        },
      }),
    );
    await confirmCaseV1(
      db,
      office1,
      caseC,
      parseConfirmCaseBodyV1({ serverVersion: patchC.serverVersion }),
    );

    const overflowErr = await captureV1Error(() =>
      generateDocumentV1(
        db,
        store,
        office1,
        caseC,
        parseGenerateDocumentBodyV1({ kind: "quotation", revision: null }),
      ),
    );
    assert.equal(overflowErr.status, 400);
    assert.equal(overflowErr.body.errorCode, "REMARK_OVERFLOWS_SINGLE_PAGE");
    assert.equal(overflowErr.body.details.invalidFields[0].fieldKey, "remark");
  } finally {
    await db.close();
  }
});

test("Editing work items leaves archived signature metadata untouched", async () => {
  const db = await createPgliteFixture();
  try {
    const caseId = "3fa85f64-5717-4562-b3fc-2c963f66a330";
    const created = await createCaseV1(
      db,
      worker1,
      parseCreateCaseBodyV1({
        clientId: caseId,
        date: "2026-11-27",
        customerType: "property",
        address: "嘉享灣",
      }),
    );

    // Seed initial signed fieldQuote directly on draft case
    await db.query(
      `UPDATE cases
       SET data = jsonb_set(
         jsonb_set(data, '{items}', $2::jsonb),
         '{fieldQuote}',
         $3::jsonb
       )
       WHERE id = $1`,
      [
        caseId,
        JSON.stringify([
          {
            ...completeItem,
            id: "item-01",
            preset: 8,
            qty: 1,
            unit: "部",
            brand: "Daikin",
            model: "FXAQ25",
            description: "清洗室內機",
            price: "",
          },
        ]),
        JSON.stringify({
          signatureStatus: "signed",
          signerName: "張國榮",
          signerRole: "propertyStaff",
          signedAt: "2026-11-27T01:18:00.000Z",
          signatureAssetUrl: `/api/assets/cases%2F${caseId}%2Fsig01.png`,
        }),
      ],
    );

    // The edit ignores retired quote inputs and leaves archived metadata intact.
    const patched = await patchCaseV1(
      db,
      worker1,
      caseId,
      parsePatchCaseBodyV1({
        serverVersion: created.serverVersion,
        fields: {
          ...completeFields,
          items: [
            {
              id: "item-01",
              preset: 8,
              description: "清洗室內機（加洗去水喉）",
              model: "FXAQ25",
              brand: "Daikin",
              unit: "部",
              reference: "",
              qty: 2,
              customReferenceUnitPrice: null,
              price: null,
            },
          ],
        },
      }),
    );

    assertNoSnakeCaseOrSlaKeys(patched);
    assert.equal(patched.fieldQuote, undefined);
    const stored = await db.query("SELECT data FROM cases WHERE id = $1", [caseId]);
    assert.equal(stored.rows[0].data.fieldQuote.signatureStatus, "signed");
    assert.equal(stored.rows[0].data.items[0].customReferenceUnitPrice, undefined);
  } finally {
    await db.close();
  }
});
