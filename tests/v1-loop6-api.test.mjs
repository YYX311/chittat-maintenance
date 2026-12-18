import { grantFixtureOffice } from './office-intake-fixture.mjs';
import { assignOfficeCase, listOfficeAssignments } from "../lib/office-assignments.ts";
import { getResearchOverviewV1 } from "../lib/v1/research-workbench-service.ts";
import { officeIntakeMetrics } from "../lib/office-intake-metrics.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { createProject } from "../lib/project-service.ts";
import { confirmCaseV1, patchCaseV1 } from "../lib/v1/correction-confirm-service.ts";
import { v1ErrorResponse } from "../lib/v1/http.ts";
import {
  dispatchPushForUserV1,
  listNotificationsV1,
  managePushSubscriptionV1,
  markNotificationsReadV1,
  runDailyOfficeDigestAndKeepaliveV1,
} from "../lib/v1/notifications-service.ts";
import { returnCaseV1, submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseMarkNotificationsReadBodyV1,
  parseNotificationsQueryV1,
  parsePushSubscriptionBodyV1,
} from "../lib/v1/schemas.ts";
import {
  base64UrlToBytes,
  buildVapidAuthHeader,
  bytesToBase64Url,
  deliverWebPushMessage,
  encryptWebPushPayload,
  getVapidConfig,
  toArrayBuffer,
} from "../lib/v1/web-push-crypto.ts";
import { createCaseV1 } from "../lib/v1/workspace-service.ts";

const PUSH_SUB_RESPONSE_KEYS = [
  "vapidPublicKey",
  "subscribed",
  "subscriptionId",
  "dailyDigestEnabled",
  "iosAddToHomeScreenRequired",
].sort();

const NOTIFICATIONS_LIST_KEYS = [
  "unreadCount",
  "actionRequiredUnreadCount",
  "nextCursor",
  "items",
].sort();

const NOTIFICATION_ITEM_KEYS = [
  "id",
  "kind",
  "actionRequired",
  "caseId",
  "serviceNo",
  "title",
  "body",
  "targetFieldKey",
  "readAt",
  "createdAt",
].sort();

const MARK_READ_RESPONSE_KEYS = ["markedCount", "remainingUnreadCount"].sort();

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
  const office = await seedStaff(db, "u-o1", "陳美玲", "o1@chittat.hk", "O01", "office");
  const manager = await seedStaff(db, "u-m1", "王經理", "m1@chittat.hk", "M01", "manager");
  const project = await createProject(db, office, {
    code: "PRJ-L6",
    name: "海濱廣場",
    property: "海濱廣場物業",
    contractRef: "CON-L6-01",
    coverage: "expired",
    coverageNotes: "已過保養期",
    brand: "Daikin",
    itemTerms: "30 days",
    previousCodes: [],
    active: true,
  });
  return { db, worker, office, manager, project };
}

async function generateSubscriberKeys() {
  const kp = await globalThis.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const rawPub = new Uint8Array(await globalThis.crypto.subtle.exportKey("raw", kp.publicKey));
  const authBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(authBytes);
  return {
    keyPair: kp,
    rawPub,
    authBytes,
    p256dhKey: bytesToBase64Url(rawPub),
    authKey: bytesToBase64Url(authBytes),
  };
}

async function decryptAes128GcmPayload(encryptedBody, subscriberKeyPair, uaPublicKeyBytes, authSecretBytes) {
  const subtle = globalThis.crypto.subtle;
  const encoder = new TextEncoder();

  const salt = encryptedBody.subarray(0, 16);
  const rs = new DataView(encryptedBody.buffer, encryptedBody.byteOffset + 16, 4).getUint32(0, false);
  assert.equal(rs, 4096);
  const idlen = encryptedBody[20];
  assert.equal(idlen, 65);
  const asPublicKeyBytes = encryptedBody.subarray(21, 21 + idlen);
  const ciphertext = encryptedBody.subarray(21 + idlen);

  const asPubKey = await subtle.importKey(
    "raw",
    toArrayBuffer(asPublicKeyBytes),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await subtle.deriveBits({ name: "ECDH", public: asPubKey }, subscriberKeyPair.privateKey, 256),
  );

  const hmac = async (key, data) => {
    const k = await subtle.importKey("raw", toArrayBuffer(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await subtle.sign("HMAC", k, toArrayBuffer(data)));
  };
  const concat = (...parts) => {
    const len = parts.reduce((acc, p) => acc + p.length, 0);
    const out = new Uint8Array(len);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }
    return out;
  };

  const prkKey = await hmac(authSecretBytes, ecdhSecret);
  const keyInfo = concat(encoder.encode("WebPush: info\0"), uaPublicKeyBytes, asPublicKeyBytes);
  const ikm = (await hmac(prkKey, concat(keyInfo, new Uint8Array([0x01])))).subarray(0, 32);

  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(encoder.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([0x01])))).subarray(0, 16);
  const nonce = (await hmac(prk, concat(encoder.encode("Content-Encoding: nonce\0"), new Uint8Array([0x01])))).subarray(0, 12);

  const aesKey = await subtle.importKey("raw", toArrayBuffer(cek), { name: "AES-GCM" }, false, ["decrypt"]);
  const paddedPlaintext = new Uint8Array(
    await subtle.decrypt({ name: "AES-GCM", iv: toArrayBuffer(nonce) }, aesKey, toArrayBuffer(ciphertext)),
  );
  assert.equal(paddedPlaintext[paddedPlaintext.length - 1], 0x02);
  return new TextDecoder().decode(paddedPlaintext.subarray(0, paddedPlaintext.length - 1));
}

async function createAndSubmitCase(db, worker, clientId, { customQuote = false } = {}) {
  const created = await createCaseV1(db, worker, {
    clientId,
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
  });

  const base = completeFields;
  const item = {
    ...completeItem,
    id: "item-1",
    preset: customQuote ? 14 : 1,
    description: customQuote ? "自訂冷氣壓縮機更換" : "檢查及清潔冷氣機濾網",
    model: "FTXM35",
    brand: "Daikin",
    qty: 1,
    unit: "部",
    reference: "RM-1203",
    customReferenceUnitPrice: customQuote ? "8800" : null,
    price: null,
  };

  const patched = await patchCaseV1(db, worker, created.id, {
    serverVersion: created.serverVersion,
    fields: {
      date: base.date,
      address: "九龍灣宏照道 18 號",
      tower: base.tower,
      floor: base.floor,
      flat: base.flat,
      customerType: "property",
      customer: "海濱廣場物業",
      contact: base.contact,
      occupant: base.occupant,
      phone: base.phone,
      brand: "Daikin",
      material: "R32",
      notes: base.notes,
      startedAt: base.startedAt,
      completedAt: base.completedAt,
      timeConfirmed: { startedAt: true, completedAt: true },
      items: [item],
    },
  });

  const submitted = await submitCaseV1(db, worker, created.id, {
    serverVersion: patched.serverVersion,
    resolutions: [],
  });
  return { caseId: created.id, submitted };
}

test("Loop 6 migration 027 creates push_subscriptions, staff_notifications, indexes, and NO Loop 7-8 or SLA tables", async () => {
  const { db } = await setupHarness({ maxMigration: "027" });

  const tablesRes = await db.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  const tableNames = new Set(tablesRes.rows.map((r) => r.table_name));
  assert.ok(tableNames.has("push_subscriptions"));
  assert.ok(tableNames.has("staff_notifications"));

  for (const forbidden of [
    "domain_events_outbox",
    "analytics_snapshots",
    "shadow_risk_predictions",
    "sla_policies",
  ]) {
    assert.ok(!tableNames.has(forbidden), `Table ${forbidden} must NOT exist in Loop 6`);
  }

  const indexesRes = await db.query(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
  );
  const indexNames = new Set(indexesRes.rows.map((r) => r.indexname));
  assert.ok(indexNames.has("push_subscriptions_user_active_idx"));
  assert.ok(indexNames.has("staff_notifications_recipient_created_idx"));
  assert.ok(indexNames.has("staff_notifications_recipient_unread_idx"));
});

test("Pure Web Crypto VAPID ES256 JWT signs verifiably and RFC 8291 aes128gcm round-trips cleanly", async () => {
  const vapid = getVapidConfig();
  assert.ok(vapid.publicKey.length >= 40 && vapid.publicKey.length <= 256);

  const endpoint = "https://fcm.googleapis.com/fcm/send/test-token-123456";
  const authHeader = await buildVapidAuthHeader({
    endpoint,
    subject: vapid.subject,
    publicKeyBase64Url: vapid.publicKey,
    privateKeyBase64Url: vapid.privateKey,
    ttlSeconds: 3600,
    nowSeconds: 1_800_000_000,
  });

  assert.match(authHeader.authorization, /^vapid t=[^,]+, k=.+$/);
  const [headerB64, payloadB64, sigB64] = authHeader.jwt.split(".");
  assert.ok(headerB64 && payloadB64 && sigB64);

  const decodedHeader = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
  const decodedPayload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  assert.equal(decodedHeader.alg, "ES256");
  assert.equal(decodedHeader.typ, "JWT");
  assert.equal(decodedPayload.aud, "https://fcm.googleapis.com");
  assert.equal(decodedPayload.sub, vapid.subject);
  assert.equal(decodedPayload.exp, 1_800_003_600);

  // Verify ES256 signature with crypto.subtle.verify
  const pubBytes = base64UrlToBytes(vapid.publicKey);
  const verifyKey = await globalThis.crypto.subtle.importKey(
    "raw",
    toArrayBuffer(pubBytes),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const sigBytes = base64UrlToBytes(sigB64);
  const valid = await globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    verifyKey,
    toArrayBuffer(sigBytes),
    toArrayBuffer(new TextEncoder().encode(`${headerB64}.${payloadB64}`)),
  );
  assert.equal(valid, true);

  // RFC 8291 aes128gcm encryption + decryption round-trip
  const sub = await generateSubscriberKeys();
  const payloadObj = { title: "CT-MNA-0001 需補充現場資料", kind: "caseReturned" };
  const encrypted = await encryptWebPushPayload({
    payload: payloadObj,
    p256dhBase64Url: sub.p256dhKey,
    authBase64Url: sub.authKey,
  });
  assert.ok(encrypted.byteLength > 86);

  const decryptedJson = await decryptAes128GcmPayload(
    encrypted,
    sub.keyPair,
    sub.rawPub,
    sub.authBytes,
  );
  assert.deepEqual(JSON.parse(decryptedJson), payloadObj);
});

test("Interface 6.1: getPublicKey, upsert, unsubscribe, worker dailyDigest clamp, iOS A2HS guidance, and 400 validation", async () => {
  const { db, worker, office } = await setupHarness();
  const sub = await generateSubscriberKeys();
  const endpoint = "https://web.push.apple.com/QHS_test_endpoint_1234567890";

  // 1. iOS non-standalone getPublicKey -> iosAddToHomeScreenRequired = true
  const iosGetKeyBody = parsePushSubscriptionBodyV1({
    action: "getPublicKey",
    endpoint: null,
    p256dhKey: null,
    authKey: null,
    platform: "ios",
    isStandalonePwa: false,
    dailyDigestEnabled: true,
  });
  const iosGetKeyRes = await managePushSubscriptionV1(db, worker, iosGetKeyBody);
  assert.deepEqual(Object.keys(iosGetKeyRes).sort(), PUSH_SUB_RESPONSE_KEYS);
  assert.equal(iosGetKeyRes.subscribed, false);
  assert.equal(iosGetKeyRes.subscriptionId, null);
  assert.equal(iosGetKeyRes.iosAddToHomeScreenRequired, true);
  assertNoSnakeCaseOrSlaKeys(iosGetKeyRes);

  // 2. Worker upsert with dailyDigestEnabled: true -> forced to false
  const workerUpsert = await managePushSubscriptionV1(
    db,
    worker,
    parsePushSubscriptionBodyV1({
      action: "upsert",
      endpoint,
      p256dhKey: sub.p256dhKey,
      authKey: sub.authKey,
      platform: "ios",
      isStandalonePwa: true,
      dailyDigestEnabled: true,
    }),
  );
  assert.deepEqual(Object.keys(workerUpsert).sort(), PUSH_SUB_RESPONSE_KEYS);
  assert.equal(workerUpsert.subscribed, true);
  assert.ok(workerUpsert.subscriptionId);
  assert.equal(workerUpsert.dailyDigestEnabled, false);
  assert.equal(workerUpsert.iosAddToHomeScreenRequired, false);
  assertNoSnakeCaseOrSlaKeys(workerUpsert);

  // 3. Office upsert with dailyDigestEnabled: true -> stays true
  const officeEndpoint = "https://fcm.googleapis.com/fcm/send/office-endpoint-001";
  const officeUpsert = await managePushSubscriptionV1(
    db,
    office,
    parsePushSubscriptionBodyV1({
      action: "upsert",
      endpoint: officeEndpoint,
      p256dhKey: sub.p256dhKey,
      authKey: sub.authKey,
      platform: "desktop",
      isStandalonePwa: false,
      dailyDigestEnabled: true,
    }),
  );
  assert.equal(officeUpsert.subscribed, true);
  assert.equal(officeUpsert.dailyDigestEnabled, true);
  assert.equal(officeUpsert.iosAddToHomeScreenRequired, false);

  // 4. Unsubscribe marks active = false
  const unsubRes = await managePushSubscriptionV1(
    db,
    worker,
    parsePushSubscriptionBodyV1({
      action: "unsubscribe",
      endpoint,
      p256dhKey: null,
      authKey: null,
      platform: "ios",
      isStandalonePwa: true,
      dailyDigestEnabled: false,
    }),
  );
  assert.deepEqual(Object.keys(unsubRes).sort(), PUSH_SUB_RESPONSE_KEYS);
  assert.equal(unsubRes.subscribed, false);
  assert.equal(unsubRes.subscriptionId, null);
  assert.equal(unsubRes.dailyDigestEnabled, false);

  // 5. Validation errors -> 400 INVALID_PUSH_SUBSCRIPTION
  await expectApiError(
    () =>
      parsePushSubscriptionBodyV1({
        action: "upsert",
        endpoint: "http://insecure.example.com/push",
        p256dhKey: sub.p256dhKey,
        authKey: sub.authKey,
        platform: "desktop",
        isStandalonePwa: false,
        dailyDigestEnabled: true,
      }),
    400,
    "INVALID_PUSH_SUBSCRIPTION",
  );
  await expectApiError(
    () =>
      parsePushSubscriptionBodyV1({
        action: "upsert",
        endpoint: officeEndpoint,
        p256dhKey: null,
        authKey: sub.authKey,
        platform: "desktop",
        isStandalonePwa: false,
        dailyDigestEnabled: true,
      }),
    400,
    "INVALID_PUSH_SUBSCRIPTION",
  );
});

test("Four office accounts share intake but only the current handler receives a worker's reply after transfer", async (t) => {
  const { db, worker, office, manager } = await setupHarness();
  t.after(() => db.close());
  await db.query("UPDATE employees SET office_intake_member=false WHERE user_id=$1", [manager.userId]);
  const team = [office];
  for (const code of ["O02", "O03", "O04"]) {
    team.push(await seedStaff(db, code, code, code + "@example.invalid", code, "office"));
  }
  await db.query("UPDATE employees SET accepting_office_cases=false WHERE user_id=$1", [team[1].userId]);
  const secondWorker = await seedStaff(db, "W02", "W02", "w02@example.invalid", "W02", "worker");
  const query = parseNotificationsQueryV1(new URLSearchParams());
  async function actionableCases(staff) {
    const inbox = await listNotificationsV1(db, staff, query);
    return inbox.items.filter(item => item.actionRequired).map(item => item.caseId);
  }
  const { caseId, submitted } = await createAndSubmitCase(db, worker, "77777777-7777-4777-8777-777777777777");
  for (const member of team) assert.deepEqual(await actionableCases(member), [caseId]);
  const waiting = await listOfficeAssignments(db);
  assert.equal(waiting.staff.length,4);
  assert.equal("suggestions" in waiting,false);
  const outsider = await seedStaff(db,"outside","outside","outside@example.invalid","outside","office");
  await db.query("UPDATE employees SET office_intake_member=false WHERE user_id=$1", [outsider.userId]);
  await assert.rejects(assignOfficeCase(db, outsider, caseId, submitted.serverVersion, ""), /forbidden/);
  await assert.rejects(assignOfficeCase(db, office, caseId, submitted.serverVersion, outsider.staffCode), /invalid-assignee/);
  await assignOfficeCase(db, office, caseId, submitted.serverVersion, "");
  const directory = (await listOfficeAssignments(db)).staff;
  assert.equal(directory.find(person=>person.code===office.staffCode).pending,1);
  for (const member of team.slice(1)) assert.deepEqual(await actionableCases(member), []);
  assert.ok(!directory.some(p=>p.code===outsider.staffCode));
  const returned = await returnCaseV1(db, office, caseId, {
    serverVersion: submitted.serverVersion + 1,
    items: [{ fieldKey: "notes", itemId: null, photoId: null, reasonCode: "unclearDescription", instruction: "請補充型號" }],
  });
  assert.deepEqual(await actionableCases(worker), [caseId]);
  assert.deepEqual(await actionableCases(secondWorker), []);
  const nextHandler = team[1];
  await assignOfficeCase(db, office, caseId, returned.serverVersion, nextHandler.staffCode);
  const patched = await patchCaseV1(db, worker, caseId, {
    serverVersion: returned.serverVersion + 1, fields: { notes: "已補充型號 A" },
  });
  const reply = await submitCaseV1(db, worker, caseId, {
    serverVersion: patched.serverVersion,
    resolutions: [{ feedbackId: returned.feedbackItems[0].id, workerReply: "已補充型號" }],
  });
  for (const member of team) {
    assert.deepEqual(await actionableCases(member), member === nextHandler ? [caseId] : []);
  }
  assert.deepEqual(await actionableCases(worker), []);
  const day = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const metrics = await officeIntakeMetrics(db,day,day,false);
  assert.equal(metrics.claims,1);
  assert.equal(metrics.transfers,1);
  assert.equal(metrics.timedClaims,1);
  assert.equal(metrics.resubmissions,1);
  assert.equal(metrics.reviewedReplies,0);
  const phone = "+85255550001";
  const overview = await getResearchOverviewV1(db,{...office,phone},
    {from:day,to:day,excludeTest:false},{researchAdminPhone:phone});
  assert.equal(overview.northStarKpis.firstPassYield.currentValue,0);
  assert.equal(overview.northStarKpis.firstPassYield.sampleSize,1);
  const events = await db.query("SELECT event_type FROM domain_events_outbox WHERE case_id=$1 AND event_type LIKE 'case.office%' ORDER BY occurred_at", [caseId]);
  assert.deepEqual(events.rows.map(r=>r.event_type),["case.officeClaimed","case.officeTransferred"]);
  await assignOfficeCase(db, nextHandler, caseId, reply.serverVersion, office.staffCode);
  await assignOfficeCase(db, office, caseId, reply.serverVersion+1, nextHandler.staffCode);
  assert.deepEqual(await actionableCases(nextHandler), [caseId]);
  assert.deepEqual(await actionableCases(office), []);
});

test("Real workflow triggers (submit, custom work, return, confirm with L1 correction) write staff_notifications + 6.2/6.3 pagination & read", async () => {
  const { db, worker, office, manager, project } = await setupHarness();

  const { caseId: c1, submitted: s1 } = await createAndSubmitCase(
    db, worker, "11111111-1111-4111-8111-111111111111", { customQuote: false },
  );
  const query = parseNotificationsQueryV1(new URLSearchParams());
  assert.equal((await listNotificationsV1(db, office, query)).unreadCount, 1);
  assert.equal((await listNotificationsV1(db, manager, query)).unreadCount, 1);

  await assignOfficeCase(db, office, c1, s1.serverVersion, "");
  await assert.rejects(assignOfficeCase(db, manager, c1, s1.serverVersion, manager.staffCode), /conflict/);
  const officeList1 = await listNotificationsV1(db, office, query);
  assert.deepEqual(Object.keys(officeList1).sort(), NOTIFICATIONS_LIST_KEYS);
  assert.equal(officeList1.actionRequiredUnreadCount, 1);
  assert.equal(officeList1.items[0].caseId, c1);
  assert.equal(officeList1.items[0].kind, "caseSubmitted");
  assert.deepEqual(Object.keys(officeList1.items[0]).sort(), NOTIFICATION_ITEM_KEYS);
  assertNoSnakeCaseOrSlaKeys(officeList1);
  assert.equal((await listNotificationsV1(db, manager, query)).unreadCount, 0);

  const { caseId: c2, submitted: s2 } = await createAndSubmitCase(
    db, worker, "22222222-2222-4222-8222-222222222222", { customQuote: true },
  );
  assert.equal((await listNotificationsV1(db, office, query)).unreadCount, 2);

  // 3. Return case -> caseReturned (actionRequired: true) for worker
  // Register worker push sub first so notificationQueued becomes true
  const sub = await generateSubscriberKeys();
  await managePushSubscriptionV1(
    db,
    worker,
    parsePushSubscriptionBodyV1({
      action: "upsert",
      endpoint: "https://fcm.googleapis.com/fcm/send/worker-sub-001",
      p256dhKey: sub.p256dhKey,
      authKey: sub.authKey,
      platform: "android",
      isStandalonePwa: true,
      dailyDigestEnabled: false,
    }),
  );

  const returned = await returnCaseV1(db, office, c1, {
    serverVersion: s1.serverVersion + 1,
    items: [
      {
        fieldKey: "notes",
        itemId: null,
        photoId: null,
        reasonCode: "unclearDescription",
        instruction: "請補充壓縮機型號及現場情況",
      },
    ],
  });
  assert.equal(returned.notificationQueued, true);
  const returnQuery = parseNotificationsQueryV1(new URLSearchParams());
  const pendingReturn = await listNotificationsV1(db, worker, returnQuery);
  assert.equal(pendingReturn.actionRequiredUnreadCount, 1);
  assert.equal(pendingReturn.items[0].caseId, c1);

  // Worker resolves & resubmits, then office makes an L1 correction & confirms -> inPlaceCorrectionNotice (actionRequired: false)
  const workerPatched = await patchCaseV1(db, worker, c1, {
    serverVersion: returned.serverVersion,
    fields: { notes: "已補充壓縮機型號及現場檢查情況" },
  });
  const resubmitted = await submitCaseV1(db, worker, c1, {
    serverVersion: workerPatched.serverVersion,
    resolutions: [{ feedbackId: returned.feedbackItems[0].id, workerReply: "已補充說明" }],
  });
  assert.equal((await listNotificationsV1(db, worker, returnQuery)).unreadCount, 0);
  assert.equal((await markNotificationsReadV1(db, worker, {
    markAll: false, notificationIds: [pendingReturn.items[0].id],
  })).markedCount, 0);

  const officePatched = await patchCaseV1(db, office, c1, {
    serverVersion: resubmitted.serverVersion,
    fields: {
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      contractRef: project.contractRef,
      coverage: "expired",
      coverageNotes: project.coverageNotes,
      paymentTerms: "30 days",
      notes: "維修部潤飾：已完成現場壓縮機檢查及濾網清潔",
      items: [
        {
          ...completeItem,
          id: "item-1",
          preset: 1,
          description: "檢查及清潔冷氣機濾網",
          model: "FTXM35",
          brand: "Daikin",
          qty: 1,
          unit: "部",
          reference: "RM-1203",
          customReferenceUnitPrice: null,
          price: "1200",
        },
      ],
    },
    correctionReasons: [{ fieldKey: "notes", itemId: null, reasonCode: "wordingRefined" }],
  });

  const confirmed = await confirmCaseV1(db, office, c1, {
    serverVersion: officePatched.serverVersion,
  });
  assert.equal(confirmed.recordedCorrectionCount, 1);
  assert.equal(confirmed.workerNoticeQueued, true);

  assert.deepEqual((await listNotificationsV1(db, office, query)).items.map(item => item.caseId), [c2]);

  // A completed return stays out of the inbox, including when a new return on
  // a different case is waiting for the same worker.
  await returnCaseV1(db, office, c2, {
    serverVersion: s2.serverVersion,
    items: [{fieldKey: "notes", itemId: null, photoId: null,
      reasonCode: "unclearDescription", instruction: "請核對第二宗的現場記錄"}],
  });
  const workerPage1 = await listNotificationsV1(
    db,
    worker,
    parseNotificationsQueryV1(new URLSearchParams({ limit: "1" })),
  );
  assert.equal(workerPage1.unreadCount, 2);
  assert.equal(workerPage1.actionRequiredUnreadCount, 1);
  assert.equal(workerPage1.items.length, 1);
  assert.ok(workerPage1.nextCursor);

  const workerPage2 = await listNotificationsV1(
    db,
    worker,
    parseNotificationsQueryV1(new URLSearchParams({ limit: "1", cursor: workerPage1.nextCursor })),
  );
  assert.equal(workerPage2.items.length, 1);
  assert.equal(workerPage2.nextCursor, null);
  assert.notEqual(workerPage1.items[0].id, workerPage2.items[0].id);

  const kinds = new Set([workerPage1.items[0].kind, workerPage2.items[0].kind]);
  assert.deepEqual(kinds, new Set(["caseReturned", "inPlaceCorrectionNotice"]));
  assert.equal([workerPage1.items[0], workerPage2.items[0]].find(item => item.kind === "caseReturned").caseId, c2);

  // Interface 6.3: mark single notification read
  const markOne = await markNotificationsReadV1(
    db,
    worker,
    parseMarkNotificationsReadBodyV1({
      markAll: false,
      notificationIds: [workerPage1.items[0].id],
    }),
  );
  assert.deepEqual(Object.keys(markOne).sort(), MARK_READ_RESPONSE_KEYS);
  assert.equal(markOne.markedCount, 1);
  assert.equal(markOne.remainingUnreadCount, 1);
  assertNoSnakeCaseOrSlaKeys(markOne);

  // unreadOnly=1 returns only remaining unread item
  const unreadOnlyList = await listNotificationsV1(
    db,
    worker,
    parseNotificationsQueryV1(new URLSearchParams({ unreadOnly: "1" })),
  );
  assert.equal(unreadOnlyList.items.length, 1);
  assert.equal(unreadOnlyList.items[0].id, workerPage2.items[0].id);

  // markAll: true marks remaining unread
  const markAllRes = await markNotificationsReadV1(
    db,
    worker,
    parseMarkNotificationsReadBodyV1({ markAll: true, notificationIds: [] }),
  );
  assert.equal(markAllRes.markedCount, 1);
  assert.equal(markAllRes.remainingUnreadCount, 0);

  const sameAccountInOffice = { ...office, role: "worker", canWork: true };
  const defaultQuery = parseNotificationsQueryV1(new URLSearchParams());
  assert.ok((await listNotificationsV1(db, sameAccountInOffice, defaultQuery)).items.every(item => item.kind !== "caseSubmitted"));
  assert.ok((await listNotificationsV1(db, worker, defaultQuery)).items.every(item => item.kind !== "caseSubmitted"));

  // 6.2 & 6.3 validation errors
  await expectApiError(
    () => parseNotificationsQueryV1(new URLSearchParams({ limit: "99" })),
    400,
    "INVALID_PAGINATION_CURSOR",
  );
  await expectApiError(
    () => parseNotificationsQueryV1(new URLSearchParams({ cursor: "not-a-valid-cursor" })),
    400,
    "INVALID_PAGINATION_CURSOR",
  );
  await expectApiError(
    () => parseMarkNotificationsReadBodyV1({ markAll: false, notificationIds: [] }),
    400,
    "EMPTY_NOTIFICATION_IDS",
  );
  await expectApiError(
    () =>
      parseMarkNotificationsReadBodyV1({
        markAll: true,
        notificationIds: [workerPage1.items[0].id],
      }),
    400,
    "INVALID_REQUEST_BODY",
  );
});

test("dispatchPushForUserV1 auto-deactivates 404/410 endpoints and runDailyOfficeDigestAndKeepaliveV1 creates digest & delivers push", async () => {
  const { db, worker, office } = await setupHarness();
  const sub1 = await generateSubscriberKeys();
  const sub2 = await generateSubscriberKeys();

  const aliveEndpoint = "https://fcm.googleapis.com/fcm/send/alive-office-sub";
  const goneEndpoint = "https://fcm.googleapis.com/fcm/send/expired-office-sub";

  await managePushSubscriptionV1(
    db,
    office,
    parsePushSubscriptionBodyV1({
      action: "upsert",
      endpoint: aliveEndpoint,
      p256dhKey: sub1.p256dhKey,
      authKey: sub1.authKey,
      platform: "desktop",
      isStandalonePwa: false,
      dailyDigestEnabled: true,
    }),
  );
  await managePushSubscriptionV1(
    db,
    office,
    parsePushSubscriptionBodyV1({
      action: "upsert",
      endpoint: goneEndpoint,
      p256dhKey: sub2.p256dhKey,
      authKey: sub2.authKey,
      platform: "android",
      isStandalonePwa: true,
      dailyDigestEnabled: true,
    }),
  );

  // Create 1 submitted case so backlog > 0
  await createAndSubmitCase(db, worker, "33333333-3333-4333-8333-333333333333");

  const deliveredRequests = [];
  const mockFetch = async (url, init) => {
    deliveredRequests.push({ url: String(url), headers: init.headers, body: init.body });
    if (String(url) === goneEndpoint) {
      return new Response("Gone", { status: 410 });
    }
    return new Response("", { status: 201 });
  };

  const summary = await runDailyOfficeDigestAndKeepaliveV1(db, {
    now: new Date("2026-11-28T01:00:00.000Z"),
    fetchImpl: mockFetch,
  });

  assert.equal(summary.ok, true);
  assert.equal(summary.submittedCount, 1);
  assert.equal(summary.totalPending, 1);
  assert.equal(summary.notificationsCreated, 2); // office + manager
  assert.equal(summary.pushDelivered, 1);
  assert.equal(summary.pushDeactivated, 1);
  assert.equal(deliveredRequests.length, 2);
  for (const req of deliveredRequests) {
    assert.equal(req.headers["Content-Encoding"], "aes128gcm");
    assert.match(req.headers.Authorization, /^vapid t=.+, k=.+$/);
  }

  // Verify goneEndpoint was automatically deactivated (active = false), aliveEndpoint stays active = true
  const subsRes = await db.query(
    `SELECT endpoint, active FROM push_subscriptions WHERE user_id = $1 ORDER BY endpoint ASC`,
    [office.userId],
  );
  const byEndpoint = new Map(subsRes.rows.map((r) => [r.endpoint, r.active]));
  assert.equal(byEndpoint.get(aliveEndpoint), true);
  assert.equal(byEndpoint.get(goneEndpoint), false);

  // Verify 404 also auto-deactivates via direct dispatchPushForUserV1
  const res404 = await dispatchPushForUserV1(
    db,
    office.userId,
    { title: "Test 404" },
    {
      fetchImpl: async () => new Response("Not Found", { status: 404 }),
    },
  );
  assert.equal(res404.attempted, 1);
  assert.equal(res404.deactivated, 1);

  const after404 = await db.query(
    `SELECT active FROM push_subscriptions WHERE endpoint = $1`,
    [aliveEndpoint],
  );
  assert.equal(after404.rows[0].active, false);

  // Verify office received the dailyOfficeDigest notification with actionRequired = false
  const officeNotifs = await listNotificationsV1(
    db,
    office,
    parseNotificationsQueryV1(new URLSearchParams()),
  );
  const digest = officeNotifs.items.find((n) => n.kind === "dailyOfficeDigest");
  assert.ok(digest);
  assert.equal(digest.actionRequired, false);
  assert.equal(digest.caseId, null);
  assertNoSnakeCaseOrSlaKeys(officeNotifs);

  // Direct deliverWebPushMessage smoke check
  const direct = await deliverWebPushMessage({
    subscription: {
      endpoint: aliveEndpoint,
      p256dhKey: sub1.p256dhKey,
      authKey: sub1.authKey,
    },
    payload: { title: "Ping" },
    fetchImpl: async () => new Response("", { status: 201 }),
  });
  assert.deepEqual(direct, { ok: true, status: 201, expired: false });
});
