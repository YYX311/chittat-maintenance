import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  syncBatchV1,
  uploadCaseAssetV1,
} from "../src/api/v1/client.ts";
import {
  MOCK_CASE_DETAIL_APPROVED,
  MOCK_CASE_DETAIL_OFFICE,
  MOCK_CASE_DETAIL_WORKER_DRAFT,
  MOCK_SYNC_BATCH_MIXED_RESPONSE,
  MOCK_SYNC_CONFLICT_DETAIL,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks.ts";
import { computeSha256Hex } from "../src/sha256.ts";
import { createOfflineSyncStore } from "../src/features/offline-sync/offlineDb.ts";
import { compressFieldPhoto } from "../src/features/offline-sync/photoCompressor.ts";
import {
  UNAUTHORIZED_SYNC_MESSAGE,
  buildResolvedConflictOperation,
  flushOfflineQueues,
} from "../src/features/offline-sync/syncOrchestrator.ts";
import { OfflineSyncBar } from "../src/features/offline-sync/OfflineSyncBar.tsx";
import { SyncConflictDrawer } from "../src/features/offline-sync/SyncConflictDrawer.tsx";

const root = new URL("../", import.meta.url);

const FORBIDDEN_SLA_KEY_RE = /(^sla|Sla|businessWaitingMinutes|Overdue$)/;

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

test("PWA manifest, icons, Service Worker security rules, and layout metadata are valid", async () => {
  const manifestRaw = await readFile(
    new URL("public/manifest.webmanifest", root),
    "utf8",
  );
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.name && manifest.short_name);
  assert.ok(manifest.background_color && manifest.theme_color);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192" && i.src === "/icons/icon-192.png"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.src === "/icons/icon-512.png"));

  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const icon192 = await readFile(new URL("public/icons/icon-192.png", root));
  const icon512 = await readFile(new URL("public/icons/icon-512.png", root));
  assert.deepEqual(icon192.subarray(0, 8), pngMagic);
  assert.deepEqual(icon512.subarray(0, 8), pngMagic);

  const swSource = await readFile(new URL("public/sw.js", root), "utf8");
  assert.match(swSource, /\/api\/assets\//);
  assert.match(swSource, /\/api\/v1\/research\//);
  assert.match(swSource, /\/api\/auth\//);
  assert.match(swSource, /\/api\//);
  assert.match(swSource, /addEventListener\("install"/);
  assert.match(swSource, /addEventListener\("activate"/);
  assert.match(swSource, /addEventListener\("fetch"/);

  const layoutSource = await readFile(new URL("app/layout.tsx", root), "utf8");
  assert.match(layoutSource, /manifest:\s*"\/manifest\.webmanifest"/);
  assert.match(layoutSource, /appleWebApp:/);
  assert.match(layoutSource, /themeColor:/);
  assert.match(layoutSource, /<html[^>]*suppressHydrationWarning/);
  assert.match(layoutSource, /<body[^>]*suppressHydrationWarning/);
});

test("§5.1 uploadCaseAssetV1 sends FormData + X-Idempotency-Key, deduplicates, and handles 400/403/404", async () => {
  let capturedHeaders = null;
  let capturedBody = null;
  const transport = createMockV1Transport({
    role: "worker",
    onRequest: (_path, init) => {
      capturedHeaders = new Headers(init?.headers);
      capturedBody = init?.body;
    },
  });

  const payloadBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0x33, 0x44]);
  const sha256 = await computeSha256Hex(payloadBytes);
  const blob = new Blob([payloadBytes], { type: "image/jpeg" });
  const caseId = MOCK_CASE_DETAIL_WORKER_DRAFT.id;

  // Missing/invalid idempotency key rejected client-side
  await assert.rejects(
    () =>
      uploadCaseAssetV1(
        caseId,
        { file: blob, fileName: "site.jpg", sha256 },
        { idempotencyKey: "not-a-uuid", transport },
      ),
    (err) => err instanceof ApiV1Error && err.errorCode === "INVALID_IDEMPOTENCY_KEY",
  );

  // Normal upload
  const first = await uploadCaseAssetV1(
    caseId,
    {
      file: blob,
      fileName: "site.jpg",
      sha256,
      originalByteSize: 2048000,
      capturedAt: "2026-11-27T01:12:00.000Z",
    },
    {
      workspaceRole: "worker",
      idempotencyKey: "11111111-2222-4333-8444-555566667777",
      transport,
    },
  );

  assert.ok(capturedBody instanceof FormData);
  assert.equal(
    capturedHeaders.get("X-Idempotency-Key"),
    "11111111-2222-4333-8444-555566667777",
  );
  assert.equal(capturedHeaders.get("Content-Type"), null);
  assert.equal(capturedBody.get("sha256"), sha256);
  assert.equal(capturedBody.get("originalByteSize"), "2048000");
  assert.equal(capturedBody.get("capturedAt"), "2026-11-27T01:12:00.000Z");

  assert.deepEqual(Object.keys(first).sort(), [
    "assetKey",
    "byteSize",
    "deduplicated",
    "mimeType",
    "sha256",
    "url",
  ]);
  assert.equal(first.deduplicated, false);
  assert.equal(first.sha256, sha256);
  assert.equal(first.mimeType, "image/jpeg");

  // Deduplicated upload on same (caseId, sha256)
  const second = await uploadCaseAssetV1(
    caseId,
    { file: blob, fileName: "site-retry.jpg", sha256 },
    {
      workspaceRole: "worker",
      idempotencyKey: "22222222-3333-4444-8555-666677778888",
      transport,
    },
  );
  assert.equal(second.deduplicated, true);
  assert.equal(second.assetKey, first.assetKey);

  // 400 INVALID_IMAGE_FORMAT_OR_HASH (hash mismatch)
  await assert.rejects(
    () =>
      uploadCaseAssetV1(
        caseId,
        { file: blob, fileName: "bad.jpg", sha256: "a".repeat(64) },
        {
          workspaceRole: "worker",
          idempotencyKey: "33333333-4444-4555-8666-777788889999",
          transport,
        },
      ),
    (err) => err instanceof ApiV1Error && err.status === 400 && err.errorCode === "INVALID_IMAGE_FORMAT_OR_HASH",
  );

  // 403 PHOTO_UPLOAD_FORBIDDEN (approved case locked)
  await assert.rejects(
    () =>
      uploadCaseAssetV1(
        MOCK_CASE_DETAIL_APPROVED.id,
        { file: blob, fileName: "locked.jpg", sha256 },
        {
          workspaceRole: "worker",
          idempotencyKey: "44444444-5555-4666-8777-888899990000",
          transport,
        },
      ),
    (err) => err instanceof ApiV1Error && err.status === 403 && err.errorCode === "PHOTO_UPLOAD_FORBIDDEN",
  );

  // 404 CASE_NOT_FOUND
  await assert.rejects(
    () =>
      uploadCaseAssetV1(
        "99999999-9999-4999-8999-999999999999",
        { file: blob, fileName: "missing.jpg", sha256 },
        {
          workspaceRole: "worker",
          idempotencyKey: "55555555-6666-4777-8888-999900001111",
          transport,
        },
      ),
    (err) => err instanceof ApiV1Error && err.status === 404 && err.errorCode === "CASE_NOT_FOUND",
  );

  for (const key of collectObjectKeys(first)) {
    assert.equal(FORBIDDEN_SLA_KEY_RE.test(key), false, `Forbidden SLA key: ${key}`);
  }
});

test("§5.2 syncBatchV1 matches exact camelCase schema, mixed outcomes, zero SLA keys, and 400/401 errors", async () => {
  const transport = createMockV1Transport({ role: "worker" });

  const createOpId = "aaaa1111-2222-4333-8444-555566667777";
  const newCaseId = "9b2f7c10-3333-4444-8555-666677778888";
  const conflictOpId = "bbbb2222-3333-4444-8555-666677778888";
  const rejectedOpId = "dddd4444-5555-4666-8777-888899990000";

  const response = await syncBatchV1(
    {
      batchId: "11112222-3333-4444-8555-666677778888",
      offlineDurationMs: 120000,
      operations: [
        {
          operationId: createOpId,
          kind: "createCase",
          caseId: newCaseId,
          baseServerVersion: null,
          queuedAt: "2026-11-27T04:50:00.000Z",
          retryCount: 0,
          createPayload: {
            date: "2026-11-27",
            customerType: "property",
            address: "太古城",
            tower: "恒山閣",
            floor: "12",
            flat: "B",
            customer: "太古城物業管理處",
            contact: "李小姐",
            occupant: "陳先生",
            phone: "+85291234567",
          },
          patchPayload: null,
          submitPayload: null,
        },
        {
          operationId: conflictOpId,
          kind: "patchCase",
          caseId: MOCK_CASE_DETAIL_OFFICE.id,
          baseServerVersion: 0, // stale vs serverVersion=4
          queuedAt: "2026-11-27T04:51:00.000Z",
          retryCount: 0,
          createPayload: null,
          patchPayload: {
            fields: { notes: "本地離線補充：已加防塞片。" },
            correctionReasons: [],
          },
          submitPayload: null,
        },
        {
          operationId: rejectedOpId,
          kind: "patchCase",
          caseId: "00000000-0000-4000-8000-000000000404",
          baseServerVersion: 1,
          queuedAt: "2026-11-27T04:52:00.000Z",
          retryCount: 0,
          createPayload: null,
          patchPayload: {
            fields: { notes: "不存在案件" },
            correctionReasons: [],
          },
          submitPayload: null,
        },
      ],
    },
    { workspaceRole: "worker", transport },
  );

  assert.deepEqual(Object.keys(response).sort(), [
    "appliedCount",
    "batchId",
    "conflictCount",
    "processedAt",
    "rejectedCount",
    "results",
  ]);
  assert.equal(response.appliedCount, 1);
  assert.equal(response.conflictCount, 1);
  assert.equal(response.rejectedCount, 1);
  assert.equal(response.results[0].outcome, "applied");
  assert.equal(response.results[1].outcome, "conflict");
  assert.ok(response.results[1].conflictDetail.conflictingFields.length >= 1);
  assert.equal(response.results[1].conflictDetail.conflictingFields[0].fieldKey, "notes");
  assert.equal(response.results[2].outcome, "rejected");
  assert.equal(response.results[2].errorCode, "CASE_NOT_FOUND");

  for (const item of response.results) {
    assert.deepEqual(Object.keys(item).sort(), [
      "caseId",
      "conflictDetail",
      "errorCode",
      "errorMessage",
      "newServerVersion",
      "newStatus",
      "operationId",
      "outcome",
      "serviceNo",
    ]);
  }

  // Replaying same operationId returns outcome === "duplicate"
  const replay = await syncBatchV1(
    {
      batchId: "22223333-4444-4555-8666-777788889999",
      offlineDurationMs: 1000,
      operations: [
        {
          operationId: createOpId,
          kind: "createCase",
          caseId: newCaseId,
          baseServerVersion: null,
          queuedAt: "2026-11-27T04:50:00.000Z",
          retryCount: 1,
          createPayload: {
            date: "2026-11-27",
            customerType: "property",
            address: "太古城",
            tower: "恒山閣",
            floor: "12",
            flat: "B",
            customer: "太古城物業管理處",
            contact: "李小姐",
            occupant: "陳先生",
            phone: "+85291234567",
          },
          patchPayload: null,
          submitPayload: null,
        },
      ],
    },
    { workspaceRole: "worker", transport },
  );
  assert.equal(replay.results[0].outcome, "duplicate");

  // 400 INVALID_SYNC_BATCH on empty operations
  await assert.rejects(
    () =>
      syncBatchV1(
        {
          batchId: "33334444-5555-4666-8777-888899990000",
          offlineDurationMs: 0,
          operations: [],
        },
        { workspaceRole: "worker", transport },
      ),
    (err) => err instanceof ApiV1Error && err.status === 400 && err.errorCode === "INVALID_SYNC_BATCH",
  );

  // Check zero SLA keys on both live mock response and static fixture
  for (const key of collectObjectKeys(response)) {
    assert.equal(FORBIDDEN_SLA_KEY_RE.test(key), false, `Forbidden SLA key: ${key}`);
  }
  for (const key of collectObjectKeys(MOCK_SYNC_BATCH_MIXED_RESPONSE)) {
    assert.equal(FORBIDDEN_SLA_KEY_RE.test(key), false, `Forbidden SLA key: ${key}`);
  }
});

test("offlineDb + photoCompressor + syncOrchestrator run serial photo upload -> batch sync -> conflict save -> 401 retention", async () => {
  const store = createOfflineSyncStore({ forceMemory: true });
  const transport = createMockV1Transport({ role: "worker" });

  // 1. Compress photo in Node fallback mode
  const rawPhoto = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x55, 0x66])], {
    type: "image/jpeg",
  });
  const compressed = await compressFieldPhoto(rawPhoto, {
    fileName: "pump.jpg",
    capturedAt: "2026-11-27T02:00:00.000Z",
  });
  assert.match(compressed.sha256, /^[0-9a-f]{64}$/);
  assert.equal(compressed.originalByteSize, rawPhoto.size);

  const workerCaseId = MOCK_CASE_DETAIL_WORKER_DRAFT.id;
  await store.enqueuePhoto({
    id: "photo-local-1",
    caseId: workerCaseId,
    idempotencyKey: "66666666-7777-4888-8999-000011112222",
    fileName: compressed.fileName,
    mimeType: compressed.mimeType,
    sha256: compressed.sha256,
    originalByteSize: compressed.originalByteSize,
    capturedAt: compressed.capturedAt,
    blob: compressed.file,
    queuedAt: "2026-11-27T02:01:00.000Z",
  });

  // Enqueue 1 valid patch referencing the local photo + 1 stale conflict patch
  await store.enqueueOperation({
    operationId: "77777777-8888-4999-8000-111122223333",
    kind: "patchCase",
    caseId: workerCaseId,
    baseServerVersion: MOCK_CASE_DETAIL_WORKER_DRAFT.serverVersion,
    queuedAt: "2026-11-27T02:02:00.000Z",
    retryCount: 0,
    createPayload: null,
    patchPayload: {
      fields: {
        notes: "已更換水泵並附上現場相片",
        photos: [
          {
            id: "photo-local-1",
            assetKey: "",
            name: "pump.jpg",
            caption: "現場水泵",
          },
        ],
      },
      correctionReasons: [],
    },
    submitPayload: null,
  });

  await store.enqueueOperation({
    operationId: "88888888-9999-4000-8111-222233334444",
    kind: "patchCase",
    caseId: MOCK_CASE_DETAIL_OFFICE.id,
    baseServerVersion: 1, // stale -> triggers conflict
    queuedAt: "2026-11-27T02:03:00.000Z",
    retryCount: 0,
    createPayload: null,
    patchPayload: {
      fields: {
        notes: "離線修改備註（應進入衝突隊列）",
      },
      correctionReasons: [],
    },
    submitPayload: null,
  });

  const callOrder = [];
  const summary = await flushOfflineQueues({
    db: store,
    workspaceRole: "worker",
    offlineDurationMs: 45000,
    uploadAsset: async (caseId, input, opts) => {
      callOrder.push(`photo:${caseId}`);
      return uploadCaseAssetV1(caseId, input, { ...opts, transport });
    },
    syncBatch: async (body, opts) => {
      callOrder.push(`batch:${body.operations.length}`);
      // Verify photo placeholder assetKey was patched before batch send
      const patchOp = body.operations.find((o) => o.caseId === workerCaseId);
      assert.ok(patchOp?.patchPayload?.fields?.photos?.[0]?.assetKey.startsWith(`cases/${workerCaseId}/`));
      return syncBatchV1(body, { ...opts, transport });
    },
  });

  assert.deepEqual(callOrder, [`photo:${workerCaseId}`, "batch:2"]);
  assert.equal(summary.photosUploaded, 1);
  assert.equal(summary.appliedCount, 1);
  assert.equal(summary.conflictCount, 1);
  assert.equal(summary.unauthorized, false);

  const countsAfter = await store.getCounts();
  assert.equal(countsAfter.outboxCount, 0);
  assert.equal(countsAfter.pendingPhotoCount, 0);
  assert.equal(countsAfter.conflictCount, 1);

  const conflicts = await store.listConflicts();
  assert.equal(conflicts.length, 1);
  const resolvedOp = buildResolvedConflictOperation(conflicts[0], {
    "notes:": "keepLocal",
  });
  assert.equal(resolvedOp.kind, "patchCase");
  assert.equal(
    resolvedOp.baseServerVersion,
    conflicts[0].conflictDetail.currentServerVersion,
  );
  assert.equal(
    resolvedOp.patchPayload?.fields?.notes,
    "離線修改備註（應進入衝突隊列）",
  );

  // Verify 401 UNAUTHORIZED preserves outbox intact
  await store.enqueueOperation(resolvedOp);
  const unauthSummary = await flushOfflineQueues({
    db: store,
    workspaceRole: "worker",
    offlineDurationMs: 5000,
    uploadAsset: async (caseId, input, opts) =>
      uploadCaseAssetV1(caseId, input, { ...opts, transport }),
    syncBatch: async () => {
      throw new ApiV1Error(401, {
        errorCode: "UNAUTHORIZED",
        message: UNAUTHORIZED_SYNC_MESSAGE,
        requestId: "req-401",
        details: {
          caseId: null,
          expectedServerVersion: null,
          currentServerVersion: null,
          invalidFields: [],
        },
      });
    },
  });

  assert.equal(unauthSummary.unauthorized, true);
  assert.equal(unauthSummary.errorCode, "UNAUTHORIZED");
  assert.equal(unauthSummary.errorMessage, UNAUTHORIZED_SYNC_MESSAGE);
  const outboxAfter401 = await store.listOutbox();
  assert.equal(outboxAfter401.length, 1);
  assert.equal(outboxAfter401[0].operationId, resolvedOp.operationId);
});

test("OfflineSyncBar renders all 4 explicit UI states (Loading, Empty, Error, Success)", () => {
  const baseProps = {
    isOnline: true,
    isSyncing: false,
    pendingOutboxCount: 0,
    pendingPhotoCount: 0,
    conflictCount: 0,
    onSyncNow: () => {},
  };

  const loadingHtml = renderToStaticMarkup(
    React.createElement(OfflineSyncBar, { ...baseProps, isSyncing: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /同步中…/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(OfflineSyncBar, baseProps),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /本機無待同步項目/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(OfflineSyncBar, {
      ...baseProps,
      pendingOutboxCount: 2,
      error: {
        errorCode: "UNAUTHORIZED",
        message: UNAUTHORIZED_SYNC_MESSAGE,
      },
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /UNAUTHORIZED/);
  assert.match(errorHtml, /登入已過期，請重新登入後繼續同步（本機草稿已保留）。/);
  assert.match(errorHtml, /重試同步/);

  const successHtml = renderToStaticMarkup(
    React.createElement(OfflineSyncBar, {
      ...baseProps,
      successMessage: "離線同步完成：上傳 1 張相片，已套用 2 項操作。",
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /離線同步完成/);
});

test("SyncConflictDrawer renders all 4 explicit UI states and field-by-field comparison", () => {
  const sampleConflict = {
    operationId: "bbbb2222-3333-4444-8555-666677778888",
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    serviceNo: "CT-MNA-0128",
    conflictDetail: MOCK_SYNC_CONFLICT_DETAIL,
    localOperation: {
      operationId: "bbbb2222-3333-4444-8555-666677778888",
      kind: "patchCase",
      caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      baseServerVersion: 4,
      queuedAt: "2026-11-27T04:50:00.000Z",
      retryCount: 0,
      createPayload: null,
      patchPayload: {
        fields: { notes: "室內機水盤清洗完畢，補記：已加防塞片。" },
        correctionReasons: [],
      },
      submitPayload: null,
    },
    errorMessage: "維修部已先一步確認此任務，請核對差異。",
    createdAt: "2026-11-27T05:00:00.000Z",
  };

  const baseProps = {
    open: true,
    conflicts: [sampleConflict],
    onClose: () => {},
    onResubmitConflict: () => {},
    onDiscardLocalConflict: () => {},
    onRetry: () => {},
  };

  const loadingHtml = renderToStaticMarkup(
    React.createElement(SyncConflictDrawer, { ...baseProps, isResolving: true }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(SyncConflictDrawer, { ...baseProps, conflicts: [] }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /目前沒有待處理的版本衝突/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(SyncConflictDrawer, {
      ...baseProps,
      error: {
        errorCode: "INVALID_SYNC_BATCH",
        message: "離線同步隊列格式不正確或單批超過 25 條。",
      },
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /INVALID_SYNC_BATCH/);
  assert.match(errorHtml, /重試提交/);

  const successHtml = renderToStaticMarkup(
    React.createElement(SyncConflictDrawer, baseProps),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /CT-MNA-0128/);
  assert.match(successHtml, /v6/);
  assert.match(successHtml, /陳美玲/);
  assert.match(successHtml, /現場備註/);
  assert.match(successHtml, /本地離線值/);
  assert.match(successHtml, /伺服器最新值/);
  assert.match(successHtml, /依所選方案基於最新 v6 重新提交/);
  assert.match(successHtml, /放棄本地修改並採用伺服器版本/);
});

test("Workspace.jsx integrates Loop 5 Service Worker, OfflineSyncBar, and SyncConflictDrawer", async () => {
  const source = await readFile(new URL("src/Workspace.jsx", root), "utf8");
  assert.match(source, /registerServiceWorker\("\/sw\.js"\)/);
  assert.match(source, /useUploadCaseAssetV1Mutation/);
  assert.match(source, /useSyncBatchV1Mutation/);
  assert.match(source, /<OfflineSyncBar/);
  assert.match(source, /<SyncConflictDrawer/);
});
