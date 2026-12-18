import { grantFixtureOffice } from './office-intake-fixture.mjs';
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { createProject } from "../lib/project-service.ts";
import { confirmCaseV1, patchCaseV1 } from "../lib/v1/correction-confirm-service.ts";
import { computeSha256Hex } from "../src/sha256.ts";
import { v1ErrorResponse } from "../lib/v1/http.ts";
import { syncBatchV1, uploadCaseAssetV1 } from "../lib/v1/offline-sync-service.ts";
import { submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseCaseAssetUploadFormV1,
  parseRequiredIdempotencyKey,
  parseSyncBatchBodyV1,
} from "../lib/v1/schemas.ts";
import { createCaseV1, getCaseDetailV1 } from "../lib/v1/workspace-service.ts";

const ASSET_RESPONSE_KEYS = [
  "assetKey",
  "url",
  "sha256",
  "byteSize",
  "mimeType",
  "deduplicated",
].sort();

const SYNC_BATCH_RESPONSE_KEYS = [
  "batchId",
  "processedAt",
  "appliedCount",
  "conflictCount",
  "rejectedCount",
  "results",
].sort();

const SYNC_RESULT_KEYS = [
  "operationId",
  "caseId",
  "serviceNo",
  "outcome",
  "newServerVersion",
  "newStatus",
  "errorCode",
  "errorMessage",
  "conflictDetail",
].sort();

const CONFLICT_DETAIL_KEYS = [
  "currentServerVersion",
  "currentStatus",
  "lastEditedByName",
  "updatedAt",
  "conflictingFields",
].sort();

const CONFLICT_FIELD_KEYS = ["fieldKey", "itemId", "clientValue", "serverValue"].sort();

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

function makeJpegBytes(seed = 1, size = 1024) {
  const bytes = new Uint8Array(size);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  for (let i = 3; i < size; i += 1) {
    bytes[i] = (i * 17 + seed) & 0xff;
  }
  return bytes;
}

function makePngBytes(seed = 2, size = 1024) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  for (let i = 8; i < size; i += 1) {
    bytes[i] = (i * 23 + seed) & 0xff;
  }
  return bytes;
}

function makeWebpBytes(seed = 3, size = 1024) {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x00, 0x04, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  for (let i = 12; i < size; i += 1) {
    bytes[i] = (i * 29 + seed) & 0xff;
  }
  return bytes;
}

function makeMemoryStore() {
  const files = new Map();
  return {
    files,
    putCount: 0,
    async put(key, bytes, contentType) {
      assert.match(key, /^cases\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/);
      this.putCount += 1;
      files.set(key, { bytes: new Uint8Array(bytes), contentType });
    },
    async get(key) {
      const entry = files.get(key);
      if (!entry) throw new Error("asset-missing");
      return entry.bytes;
    },
  };
}

async function makeDb({ maxMigration = null } = {}) {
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

async function seedStaff(db, id, name, email, staffCode, role) {
  await db.query(
    `INSERT INTO "user"(id, name, email, "emailVerified") VALUES ($1, $2, $3, true)`,
    [id, name, email],
  );
  await db.query(
    `INSERT INTO employees(user_id, staff_code, role, active) VALUES ($1, $2, $3, true)`,
    [id, staffCode, role],
  );
  await grantFixtureOffice(db, id, role);
  return { userId: id, name, email, staffCode, role, canWork: true };
}

async function setupHarness({ maxMigration = null } = {}) {
  const db = await makeDb({ maxMigration });
  const worker = await seedStaff(db, "u-w1", "陳師傅", "w1@chittat.hk", "W01", "worker");
  const worker2 = await seedStaff(db, "u-w2", "林師傅", "w2@chittat.hk", "W02", "worker");
  const office = await seedStaff(db, "u-o1", "陳美玲", "o1@chittat.hk", "O01", "office");
  const manager = await seedStaff(db, "u-m1", "王經理", "m1@chittat.hk", "M01", "manager");
  const project = await createProject(db, office, {
    code: "PRJ-L5",
    name: "海濱廣場",
    property: "海濱廣場物業",
    contractRef: "CON-L5-01",
    coverage: "expired",
    coverageNotes: "已過保養期",
    brand: "Daikin",
    itemTerms: "30 days",
    previousCodes: [],
    active: true,
  });
  const store = makeMemoryStore();
  return { db, worker, worker2, office, manager, project, store };
}

function makeCreatePayload(overrides = {}) {
  return {
    date: "2026-11-27",
    customerType: "property",
    address: "九龍灣宏照道 18 號",
    tower: "A座",
    floor: "12樓",
    flat: "1203室",
    customer: "海濱廣場物業",
    contact: "李小姐",
    occupant: "張先生",
    phone: "91234567",
    ...overrides,
  };
}

function makeSyncOp(overrides) {
  return {
    operationId: "11111111-1111-4111-8111-111111111111",
    kind: "createCase",
    caseId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    baseServerVersion: null,
    queuedAt: "2026-11-27T04:55:00.000Z",
    retryCount: 0,
    createPayload: makeCreatePayload(),
    patchPayload: null,
    submitPayload: null,
    ...overrides,
  };
}

test("Loop 5 migration 026 creates idempotency_records, assets metadata & unique dedup index, and NO Loop 6-8 or SLA tables", async () => {
  const { db } = await setupHarness({ maxMigration: "026" });

  const tablesRes = await db.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  const tableNames = new Set(tablesRes.rows.map((r) => r.table_name));
  assert.ok(tableNames.has("idempotency_records"));

  // Forbidden Loop 6-8 and SLA tables must NOT exist
  for (const forbidden of [
    "sla_policies",
    "push_subscriptions",
    "staff_notifications",
    "domain_events_outbox",
    "analytics_snapshots",
    "shadow_risk_predictions",
  ]) {
    assert.ok(!tableNames.has(forbidden), `Forbidden table "${forbidden}" must not exist in Loop 5`);
  }

  const assetColsRes = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'assets'`,
  );
  const assetCols = new Set(assetColsRes.rows.map((r) => r.column_name));
  assert.ok(assetCols.has("sha256"));
  assert.ok(assetCols.has("asset_kind"));
  assert.ok(assetCols.has("original_byte_size"));
  assert.ok(assetCols.has("captured_at"));

  const idxRes = await db.query(
    `SELECT indexname FROM pg_indexes WHERE tablename IN ('assets', 'idempotency_records')`,
  );
  const idxNames = new Set(idxRes.rows.map((r) => r.indexname));
  assert.ok(idxNames.has("assets_case_sha256_kind_uidx"));
  assert.ok(idxNames.has("idempotency_records_actor_created_idx"));
});

test("Interface 5.1: JPEG/PNG/WebP uploads, SHA-256 deduplication, X-Idempotency-Key replay & conflict", async () => {
  const { db, worker, office, store } = await setupHarness();
  const caseId = "10000000-0000-4000-8000-000000000001";
  await createCaseV1(db, worker, {
    clientId: caseId,
    date: "2026-11-27",
    customerType: "property",
    address: "九龍灣宏照道 18 號",
  });

  // 1. Valid JPEG upload via parseCaseAssetUploadFormV1
  const jpgBytes = makeJpegBytes(11, 2048);
  const jpgSha = await computeSha256Hex(jpgBytes);
  const form = new FormData();
  form.set("file", new File([jpgBytes], "site-1.jpg", { type: "image/jpeg" }));
  form.set("sha256", jpgSha);
  form.set("originalByteSize", "4850000");
  form.set("capturedAt", "2026-11-27T04:12:00.000Z");

  const parsedInput = await parseCaseAssetUploadFormV1(form, caseId);
  const idemp1 = parseRequiredIdempotencyKey("20000000-0000-4000-8000-000000000001", caseId);

  const res1 = await uploadCaseAssetV1(db, store, worker, caseId, parsedInput, idemp1);
  assert.deepEqual(Object.keys(res1).sort(), ASSET_RESPONSE_KEYS);
  assert.equal(res1.deduplicated, false);
  assert.equal(res1.mimeType, "image/jpeg");
  assert.equal(res1.byteSize, jpgBytes.length);
  assert.equal(res1.sha256, jpgSha);
  assert.equal(res1.url, `/api/assets/${encodeURIComponent(res1.assetKey)}`);
  assert.equal(store.putCount, 1);
  assertNoSnakeCaseOrSlaKeys(res1);

  // Verify DB metadata persisted
  const assetRow = await db.query(
    `SELECT asset_kind, original_byte_size, captured_at FROM assets WHERE key = $1`,
    [res1.assetKey],
  );
  assert.equal(assetRow.rows[0].asset_kind, "photo");
  assert.equal(Number(assetRow.rows[0].original_byte_size), 4850000);
  assert.ok(assetRow.rows[0].captured_at);

  // 2. Duplicate SHA-256 with a NEW X-Idempotency-Key -> deduplicated: true, same assetKey, no second store.put
  const idemp2 = "20000000-0000-4000-8000-000000000002";
  const res2 = await uploadCaseAssetV1(db, store, worker, caseId, parsedInput, idemp2);
  assert.deepEqual(Object.keys(res2).sort(), ASSET_RESPONSE_KEYS);
  assert.equal(res2.deduplicated, true);
  assert.equal(res2.assetKey, res1.assetKey);
  assert.equal(store.putCount, 1);

  // 3. Exact X-Idempotency-Key replay -> deduplicated: true, same assetKey
  const resReplay = await uploadCaseAssetV1(db, store, worker, caseId, parsedInput, idemp1);
  assert.equal(resReplay.deduplicated, true);
  assert.equal(resReplay.assetKey, res1.assetKey);
  assert.equal(store.putCount, 1);

  // 4. Valid PNG & WebP uploads succeed
  const pngBytes = makePngBytes(22, 1500);
  const pngSha = await computeSha256Hex(pngBytes);
  const pngRes = await uploadCaseAssetV1(
    db,
    store,
    worker,
    caseId,
    { bytes: pngBytes, mimeType: "image/png", sha256: pngSha, originalByteSize: null, capturedAt: null },
    "20000000-0000-4000-8000-000000000003",
  );
  assert.equal(pngRes.deduplicated, false);
  assert.equal(pngRes.mimeType, "image/png");

  const webpBytes = makeWebpBytes(33, 1600);
  const webpSha = await computeSha256Hex(webpBytes);
  const webpRes = await uploadCaseAssetV1(
    db,
    store,
    worker,
    caseId,
    { bytes: webpBytes, mimeType: "image/webp", sha256: webpSha, originalByteSize: null, capturedAt: null },
    "20000000-0000-4000-8000-000000000004",
  );
  assert.equal(webpRes.deduplicated, false);
  assert.equal(webpRes.mimeType, "image/webp");
  assert.equal(store.putCount, 3);

  // 5. Same X-Idempotency-Key with DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker,
        caseId,
        { bytes: pngBytes, mimeType: "image/png", sha256: pngSha, originalByteSize: null, capturedAt: null },
        idemp1,
      ),
    409,
    "IDEMPOTENCY_CONFLICT",
  );

  // 6. Office can upload to office-sourced draft case
  const officeCaseId = "10000000-0000-4000-8000-000000000099";
  await createCaseV1(db, office, {
    clientId: officeCaseId,
    date: "2026-11-27",
    customerType: "property",
  });
  const officeRes = await uploadCaseAssetV1(
    db,
    store,
    office,
    officeCaseId,
    parsedInput,
    "20000000-0000-4000-8000-000000000005",
  );
  assert.equal(officeRes.deduplicated, false);
});

test("Interface 5.1 error cases: 400 INVALID_IMAGE_FORMAT_OR_HASH, 403 PHOTO_UPLOAD_FORBIDDEN, 404 CASE_NOT_FOUND", async () => {
  const { db, worker, worker2, office, store } = await setupHarness();
  const caseId = "10000000-0000-4000-8000-000000000002";
  await createCaseV1(db, worker, {
    clientId: caseId,
    date: "2026-11-27",
    customerType: "property",
  });

  const validJpg = makeJpegBytes(44, 1024);
  const validSha = await computeSha256Hex(validJpg);

  // Office forbidden from uploading site photos onto worker-sourced case
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        office,
        caseId,
        { bytes: validJpg, mimeType: "image/jpeg", sha256: validSha, originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000010",
      ),
    403,
    "PHOTO_UPLOAD_FORBIDDEN",
  );

  // Worker2 cannot see Worker1's case -> 404 CASE_NOT_FOUND
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker2,
        caseId,
        { bytes: validJpg, mimeType: "image/jpeg", sha256: validSha, originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000011",
      ),
    404,
    "CASE_NOT_FOUND",
  );

  // Non-existent case -> 404 CASE_NOT_FOUND
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker,
        "10000000-0000-4000-8000-000000000404",
        { bytes: validJpg, mimeType: "image/jpeg", sha256: validSha, originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000012",
      ),
    404,
    "CASE_NOT_FOUND",
  );

  // Bad magic bytes (claiming JPEG with PNG bytes) -> 400 INVALID_IMAGE_FORMAT_OR_HASH
  const pngBytes = makePngBytes(55, 512);
  const pngSha = await computeSha256Hex(pngBytes);
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker,
        caseId,
        { bytes: pngBytes, mimeType: "image/jpeg", sha256: pngSha, originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000013",
      ),
    400,
    "INVALID_IMAGE_FORMAT_OR_HASH",
  );

  // Mismatched SHA-256 -> 400 INVALID_IMAGE_FORMAT_OR_HASH
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker,
        caseId,
        { bytes: validJpg, mimeType: "image/jpeg", sha256: "0".repeat(64), originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000014",
      ),
    400,
    "INVALID_IMAGE_FORMAT_OR_HASH",
  );

  // Oversized > 20MB -> 400 INVALID_IMAGE_FORMAT_OR_HASH
  const huge = new Uint8Array(20_971_521);
  huge[0] = 0xff;
  huge[1] = 0xd8;
  huge[2] = 0xff;
  await expectApiError(
    () =>
      uploadCaseAssetV1(
        db,
        store,
        worker,
        caseId,
        { bytes: huge, mimeType: "image/jpeg", sha256: "a".repeat(64), originalByteSize: null, capturedAt: null },
        "20000000-0000-4000-8000-000000000015",
      ),
    400,
    "INVALID_IMAGE_FORMAT_OR_HASH",
  );

  // Unknown multipart field rejected
  const badForm = new FormData();
  badForm.set("file", new File([validJpg], "a.jpg", { type: "image/jpeg" }));
  badForm.set("sha256", validSha);
  badForm.set("extraField", "nope");
  await expectApiError(() => parseCaseAssetUploadFormV1(badForm, caseId), 400, "INVALID_REQUEST_BODY");

  // Missing required X-Idempotency-Key rejected
  await expectApiError(() => parseRequiredIdempotencyKey(null, caseId), 400, "INVALID_REQUEST_BODY");
});

test("Interface 5.2: Sequential multi-op batch (createCase -> patchCase -> submitCase -> withdrawCase) in one transaction", async () => {
  const { db, worker } = await setupHarness();
  const caseId = "30000000-0000-4000-8000-000000000001";
  const fields = {
    ...completeFields,
    customerType: "property",
    address: "九龍灣宏照道 18 號",
    customer: "海濱廣場物業",
    brand: "Daikin",
    material: "銅喉",
  };
  const item = {
    id: "item-sync-1",
    preset: 8,
    description: "清洗室內機去水泵及水盤",
    unit: "部",
    reference: "REF-01",
    qty: 1,
    ...completeItem,
    customReferenceUnitPrice: null,
    price: null,
  };

  const batchBody = parseSyncBatchBodyV1({
    batchId: "40000000-0000-4000-8000-000000000001",
    offlineDurationMs: 120_000,
    operations: [
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000001",
        kind: "createCase",
        caseId,
        baseServerVersion: null,
        createPayload: makeCreatePayload({
          date: fields.date,
          customerType: fields.customerType,
          address: fields.address,
          tower: fields.tower,
          floor: fields.floor,
          flat: fields.flat,
          customer: fields.customer,
          contact: fields.contact,
          occupant: fields.occupant,
          phone: fields.phone,
        }),
        patchPayload: null,
        submitPayload: null,
      }),
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000002",
        kind: "patchCase",
        caseId,
        baseServerVersion: 0,
        createPayload: null,
        patchPayload: {
          fields: {
            brand: fields.brand,
            material: fields.material,
            notes: fields.notes,
            startedAt: fields.startedAt,
            completedAt: fields.completedAt,
            timeConfirmed: fields.timeConfirmed,
            items: [item],
          },
          correctionReasons: [],
        },
        submitPayload: null,
      }),
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000003",
        kind: "submitCase",
        caseId,
        baseServerVersion: 1,
        createPayload: null,
        patchPayload: null,
        submitPayload: { resolutions: [] },
      }),
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000004",
        kind: "withdrawCase",
        caseId,
        baseServerVersion: 2,
        createPayload: null,
        patchPayload: null,
        submitPayload: null,
      }),
    ],
  });

  const res = await db.transaction((tx) => syncBatchV1(tx, worker, batchBody));
  assert.deepEqual(Object.keys(res).sort(), SYNC_BATCH_RESPONSE_KEYS);
  assert.equal(res.batchId, batchBody.batchId);
  assert.equal(res.appliedCount, 4);
  assert.equal(res.conflictCount, 0);
  assert.equal(res.rejectedCount, 0);
  assert.equal(res.results.length, 4);

  for (const entry of res.results) {
    assert.deepEqual(Object.keys(entry).sort(), SYNC_RESULT_KEYS);
    assert.equal(entry.outcome, "applied");
    assert.equal(entry.errorCode, null);
    assert.equal(entry.errorMessage, null);
    assert.equal(entry.conflictDetail, null);
  }
  assert.equal(res.results[0].newStatus, "editing");
  assert.equal(res.results[0].newServerVersion, 0);
  assert.equal(res.results[1].newStatus, "editing");
  assert.equal(res.results[1].newServerVersion, 1);
  assert.equal(res.results[2].newStatus, "submitted");
  assert.equal(res.results[2].newServerVersion, 2);
  assert.equal(res.results[3].newStatus, "editing");
  assert.equal(res.results[3].newServerVersion, 3);
  assertNoSnakeCaseOrSlaKeys(res);

  // Replaying exact same operations returns outcome: "duplicate" without mutating DB
  const replayRes = await db.transaction((tx) =>
    syncBatchV1(tx, worker, {
      ...batchBody,
      batchId: "40000000-0000-4000-8000-000000000002",
    }),
  );
  assert.equal(replayRes.appliedCount, 0);
  assert.equal(replayRes.conflictCount, 0);
  assert.equal(replayRes.rejectedCount, 0);
  assert.ok(replayRes.results.every((r) => r.outcome === "duplicate"));
  const detail = await getCaseDetailV1(db, worker, caseId);
  assert.equal(detail.serverVersion, 3);
  assert.equal(detail.status, "editing");
});

test("Interface 5.2: Partial conflict isolation via SAVEPOINT & office-approved conflict diff", async () => {
  const { db, worker, office, project } = await setupHarness();

  // Case A: valid editing case at version 0
  const caseA = "30000000-0000-4000-8000-000000000010";
  await createCaseV1(db, worker, {
    clientId: caseA,
    date: "2026-11-27",
    customerType: "property",
    address: "九龍灣 A",
  });

  // Case B: submitted and approved by office (serverVersion bumped)
  const caseB = "30000000-0000-4000-8000-000000000011";
  const fields = {
    ...completeFields,
    customerType: "property",
    address: "九龍灣宏照道 18 號",
    customer: "海濱廣場物業",
    brand: "Daikin",
    material: "銅喉",
  };
  const itemB1 = {
    id: "item-b1",
    preset: 8,
    description: "清洗室內機去水泵及水盤",
    unit: "部",
    reference: "REF-B1",
    qty: 1,
    ...completeItem,
    customReferenceUnitPrice: null,
    price: null,
  };
  await createCaseV1(db, worker, {
    clientId: caseB,
    date: fields.date,
    customerType: fields.customerType,
    address: fields.address,
    tower: fields.tower,
    floor: fields.floor,
    flat: fields.flat,
    customer: fields.customer,
    contact: fields.contact,
    occupant: fields.occupant,
    phone: fields.phone,
  });
  await patchCaseV1(db, worker, caseB, {
    serverVersion: 0,
    fields: {
      brand: fields.brand,
      material: fields.material,
      notes: "室內機水盤淤塞，已拆洗水泵及試水正常。",
      startedAt: fields.startedAt,
      completedAt: fields.completedAt,
      timeConfirmed: fields.timeConfirmed,
      items: [itemB1],
    },
  });
  await submitCaseV1(db, worker, caseB, { serverVersion: 1, resolutions: [] });
  await patchCaseV1(db, office, caseB, {
    serverVersion: 2,
    fields: {
      projectId: project.id,
      projectCode: project.code,
      items: [
        {
          ...itemB1,
          price: "650.00",
        },
      ],
    },
  });
  const confirmed = await confirmCaseV1(db, office, caseB, { serverVersion: 3 });
  assert.equal(confirmed.status, "approved");
  assert.equal(confirmed.serverVersion, 4);

  // Batch contains:
  // 1) valid patch on Case A (baseServerVersion: 0) -> applied
  // 2) stale patch on Case B (baseServerVersion: 1, offline note edit) -> conflict with conflictingFields
  // 3) forbidden patch on Case A (worker trying to edit L2 discountAmount at version 1) -> rejected
  const batchBody = parseSyncBatchBodyV1({
    batchId: "40000000-0000-4000-8000-000000000010",
    offlineDurationMs: 300_000,
    operations: [
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000011",
        kind: "patchCase",
        caseId: caseA,
        baseServerVersion: 0,
        createPayload: null,
        patchPayload: {
          fields: { notes: "離線同步成功寫入備註" },
          correctionReasons: [],
        },
        submitPayload: null,
      }),
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000012",
        kind: "patchCase",
        caseId: caseB,
        baseServerVersion: 1,
        createPayload: null,
        patchPayload: {
          fields: { notes: "室內機水盤清洗完畢，補記：已加防塞片。" },
          correctionReasons: [],
        },
        submitPayload: null,
      }),
      makeSyncOp({
        operationId: "50000000-0000-4000-8000-000000000013",
        kind: "patchCase",
        caseId: caseA,
        baseServerVersion: 1,
        createPayload: null,
        patchPayload: {
          fields: { discountAmount: "50.00" },
          correctionReasons: [],
        },
        submitPayload: null,
      }),
    ],
  });

  const res = await db.transaction((tx) => syncBatchV1(tx, worker, batchBody));
  assert.equal(res.appliedCount, 1);
  assert.equal(res.conflictCount, 1);
  assert.equal(res.rejectedCount, 1);
  assertNoSnakeCaseOrSlaKeys(res);

  // Op 1 applied & committed despite Op 2 conflict and Op 3 rejection
  assert.equal(res.results[0].outcome, "applied");
  assert.equal(res.results[0].newServerVersion, 1);
  const caseADetail = await getCaseDetailV1(db, worker, caseA);
  assert.equal(caseADetail.serverVersion, 1);
  assert.equal(caseADetail.notes, "離線同步成功寫入備註");

  // Op 2 conflict with exact conflictDetail & conflictingFields
  const conflictRes = res.results[1];
  assert.equal(conflictRes.outcome, "conflict");
  assert.equal(conflictRes.errorCode, "VERSION_CONFLICT");
  assert.equal(conflictRes.newServerVersion, 4);
  assert.equal(conflictRes.newStatus, "approved");
  assert.ok(conflictRes.conflictDetail);
  assert.deepEqual(Object.keys(conflictRes.conflictDetail).sort(), CONFLICT_DETAIL_KEYS);
  assert.equal(conflictRes.conflictDetail.currentServerVersion, 4);
  assert.equal(conflictRes.conflictDetail.currentStatus, "approved");
  assert.equal(conflictRes.conflictDetail.conflictingFields.length, 1);
  assert.deepEqual(
    Object.keys(conflictRes.conflictDetail.conflictingFields[0]).sort(),
    CONFLICT_FIELD_KEYS,
  );
  assert.equal(conflictRes.conflictDetail.conflictingFields[0].fieldKey, "notes");
  assert.equal(conflictRes.conflictDetail.conflictingFields[0].itemId, null);
  assert.equal(
    conflictRes.conflictDetail.conflictingFields[0].clientValue,
    "室內機水盤清洗完畢，補記：已加防塞片。",
  );
  assert.equal(
    conflictRes.conflictDetail.conflictingFields[0].serverValue,
    "室內機水盤淤塞，已拆洗水泵及試水正常。",
  );

  // Op 3 rejected
  assert.equal(res.results[2].outcome, "rejected");
  assert.equal(res.results[2].errorCode, "FIELD_READONLY_FOR_ROLE");
  assert.equal(res.results[2].conflictDetail, null);
});

test("Interface 5.2 schema validation rejects >25 ops, 0 ops, mismatched payloads, and unknown keys with 400 INVALID_SYNC_BATCH", async () => {
  // 0 operations
  await expectApiError(
    () =>
      parseSyncBatchBodyV1({
        batchId: "40000000-0000-4000-8000-000000000020",
        offlineDurationMs: 1000,
        operations: [],
      }),
    400,
    "INVALID_SYNC_BATCH",
  );

  // 26 operations (> 25)
  const ops26 = Array.from({ length: 26 }, (_, idx) =>
    makeSyncOp({
      operationId: `50000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
    }),
  );
  await expectApiError(
    () =>
      parseSyncBatchBodyV1({
        batchId: "40000000-0000-4000-8000-000000000021",
        offlineDurationMs: 1000,
        operations: ops26,
      }),
    400,
    "INVALID_SYNC_BATCH",
  );

  // Mismatched payload: patchCase with patchPayload: null
  await expectApiError(
    () =>
      parseSyncBatchBodyV1({
        batchId: "40000000-0000-4000-8000-000000000022",
        offlineDurationMs: 1000,
        operations: [
          makeSyncOp({
            kind: "patchCase",
            baseServerVersion: 0,
            createPayload: null,
            patchPayload: null,
            submitPayload: null,
          }),
        ],
      }),
    400,
    "INVALID_SYNC_BATCH",
  );

  // createCase with non-null baseServerVersion
  await expectApiError(
    () =>
      parseSyncBatchBodyV1({
        batchId: "40000000-0000-4000-8000-000000000023",
        offlineDurationMs: 1000,
        operations: [
          makeSyncOp({
            kind: "createCase",
            baseServerVersion: 0,
            createPayload: makeCreatePayload(),
            patchPayload: null,
            submitPayload: null,
          }),
        ],
      }),
    400,
    "INVALID_SYNC_BATCH",
  );

  // Unknown top-level key
  await expectApiError(
    () =>
      parseSyncBatchBodyV1({
        batchId: "40000000-0000-4000-8000-000000000024",
        offlineDurationMs: 1000,
        extraKey: true,
        operations: [makeSyncOp()],
      }),
    400,
    "INVALID_SYNC_BATCH",
  );
});
