import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  confirmCaseV1,
  fetchCaseDetailV1,
  fetchWorkspaceV1,
  generateDocumentV1,
  patchCaseV1,
} from "../src/api/v1/client";
import {
  MOCK_CASE_DETAIL_APPROVED,
  MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS,
  MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM,
  MOCK_CASE_DETAIL_ISSUED,
  MOCK_CASE_DETAIL_OFFICE,
  MOCK_DOCUMENT_FORBIDDEN_ERROR,
  MOCK_FIELD_READONLY_ERROR,
  MOCK_MANAGER_WORKSPACE,
  MOCK_MISSING_CONFIRMATION_FIELDS_ERROR,
  MOCK_REMARK_OVERFLOWS_ERROR,
  MOCK_REVISION_NOT_FOUND_ERROR,
  MOCK_VERSION_CONFLICT_ERROR,
  MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks";
import {
  CORRECTION_REASON_OPTIONS,
  L0_FIELD_KEYS,
  L1_FIELD_KEYS,
  L2_FIELD_KEYS,
  computePendingCorrections,
  getCorrectionReasonLabel,
  getFieldPermissionState,
  getFieldTier,
  makeCorrectionKey,
} from "../src/features/in-place-correction/permissionMatrix";
import {
  L0LockedBanner,
  L1CorrectionDiffInline,
  L1PendingCorrectionsSummary,
  L2CommercialSectionHeader,
} from "../src/features/in-place-correction/OfficeFieldTierControls";
import {
  ConfirmCaseDialog,
  FormalDocumentIssuePanel,
} from "../src/features/in-place-correction/ConfirmAndIssuePanel";
import { WorkerCorrectionNoticeCard } from "../src/features/in-place-correction/WorkerCorrectionNoticeCard";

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

const EXPECTED_PATCH_RESPONSE_KEYS = [
  "ballState",
  "caseId",
  "lastEditedById",
  "lastEditedByName",
  "pendingCorrections",
  "serverVersion",
  "serviceNo",
  "status",
  "updatedAt",
];

const EXPECTED_PENDING_CORRECTION_KEYS = [
  "currentDraftValue",
  "fieldKey",
  "itemId",
  "reasonCode",
  "workerOriginalValue",
];

const EXPECTED_CONFIRM_RESPONSE_KEYS = [
  "approvedAt",
  "ballState",
  "caseId",
  "confirmedByName",
  "invoiceRef",
  "recordedCorrectionCount",
  "ref",
  "rev",
  "serverVersion",
  "serviceNo",
  "status",
  "workerNoticeQueued",
];

const EXPECTED_DOCUMENT_RESPONSE_KEYS = [
  "assetKey",
  "ballState",
  "byteSize",
  "caseId",
  "caseStatus",
  "downloadUrl",
  "fileName",
  "generatedAt",
  "kind",
  "revision",
  "serverVersion",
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

test("Loop 3 permissionMatrix enforces L0/L1/L2 tiers across worker, office, and manager roles", () => {
  for (const key of L0_FIELD_KEYS) {
    assert.equal(getFieldTier(key), "L0");
    const officeWorkerCase = getFieldPermissionState("office", "worker", "submitted", key);
    assert.equal(officeWorkerCase.editable, false, `Office must not edit worker L0 field ${key}`);
    assert.equal(officeWorkerCase.lockedReason, "workerFactLocked");
    assert.equal(officeWorkerCase.canQuickReturn, true);
    assert.equal(officeWorkerCase.tracksInPlaceCorrection, false);

    const managerWorkerCase = getFieldPermissionState("manager", "worker", "draft", key);
    assert.equal(managerWorkerCase.editable, false);
    assert.equal(managerWorkerCase.canQuickReturn, true);
  }

  // Photos caption polish allowed while add/delete is locked
  assert.equal(
    getFieldPermissionState("office", "worker", "submitted", "photos").canEditPhotoCaptionOnly,
    true,
  );

  // Office-created case allows office to edit startedAt/completedAt/photos
  assert.equal(
    getFieldPermissionState("office", "office", "draft", "startedAt").editable,
    true,
  );
  assert.equal(
    getFieldPermissionState("office", "office", "draft", "completedAt").editable,
    true,
  );

  // L1 fields editable by office/manager with in-place tracking on worker cases
  for (const key of L1_FIELD_KEYS) {
    assert.equal(getFieldTier(key), "L1");
    const officeWorkerL1 = getFieldPermissionState("office", "worker", "submitted", key);
    assert.equal(officeWorkerL1.editable, true);
    assert.equal(officeWorkerL1.tracksInPlaceCorrection, true);

    const officeOwnL1 = getFieldPermissionState("office", "office", "draft", key);
    assert.equal(officeOwnL1.editable, true);
    assert.equal(officeOwnL1.tracksInPlaceCorrection, false);

    const workerL1 = getFieldPermissionState("worker", "worker", "editing", key);
    assert.equal(workerL1.editable, true);
    assert.equal(workerL1.tracksInPlaceCorrection, false);
  }

  // L2 commercial fields editable by office/manager (no diff tracking) and forbidden for worker
  for (const key of L2_FIELD_KEYS) {
    assert.equal(getFieldTier(key), "L2");
    const officeL2 = getFieldPermissionState("office", "worker", "submitted", key);
    assert.equal(officeL2.editable, true);
    assert.equal(officeL2.tracksInPlaceCorrection, false);

    const workerL2 = getFieldPermissionState("worker", "worker", "editing", key);
    assert.equal(workerL2.editable, false, `Worker must not edit L2 field ${key}`);
    assert.equal(workerL2.lockedReason, "officeCommercialOnly");
  }

  // Readonly statuses lock fields
  assert.equal(
    getFieldPermissionState("office", "worker", "issued", "customer").lockedReason,
    "statusReadOnly",
  );
  assert.equal(
    getFieldPermissionState("worker", "worker", "submitted", "notes").lockedReason,
    "statusReadOnly",
  );
});

test("computePendingCorrections extracts scalar & item L1 diffs and exposes all 6 CorrectionReasonCode labels", () => {
  assert.equal(CORRECTION_REASON_OPTIONS.length, 6);
  assert.deepEqual(
    CORRECTION_REASON_OPTIONS.map((opt) => opt.code),
    [
      "typoCleanup",
      "inferredFromPhoto",
      "customerMasterAligned",
      "unitQuantityNormalized",
      "wordingRefined",
      "other",
    ],
  );
  for (const opt of CORRECTION_REASON_OPTIONS) {
    assert.ok(getCorrectionReasonLabel(opt.code, "zh-HK").length > 0);
    assert.ok(getCorrectionReasonLabel(opt.code, "zh-CN").length > 0);
    assert.ok(getCorrectionReasonLabel(opt.code, "en").length > 0);
  }

  const reasonMap = {
    [makeCorrectionKey("model", "item-01")]: "inferredFromPhoto",
    [makeCorrectionKey("customer", null)]: "customerMasterAligned",
    [makeCorrectionKey("notes", null)]: "wordingRefined",
  };
  const diffs = computePendingCorrections(
    MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3,
    MOCK_CASE_DETAIL_OFFICE,
    reasonMap,
  );

  assert.equal(diffs.length, 3);
  const customerDiff = diffs.find((d) => d.fieldKey === "customer");
  assert.ok(customerDiff);
  assert.equal(customerDiff.itemId, null);
  assert.equal(customerDiff.workerOriginalValue, "嘉享灣管理處");
  assert.equal(customerDiff.currentDraftValue, "嘉享灣物業服務處");
  assert.equal(customerDiff.reasonCode, "customerMasterAligned");

  const modelDiff = diffs.find((d) => d.fieldKey === "model");
  assert.ok(modelDiff);
  assert.equal(modelDiff.itemId, "item-01");
  assert.equal(modelDiff.workerOriginalValue, "");
  assert.equal(modelDiff.currentDraftValue, "FXAQ25PVE");
  assert.equal(modelDiff.reasonCode, "inferredFromPhoto");

  // Identical snapshot returns empty array
  assert.deepEqual(
    computePendingCorrections(
      MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3,
      MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3,
    ),
    [],
  );
});

test("Loop 3 v1 client (patchCaseV1, confirmCaseV1, generateDocumentV1) enforces camelCase, zero SLA keys, headers, idempotency, and full lifecycle", async () => {
  const seenRequests = [];
  const transport = createMockV1Transport({
    role: "office",
    scenario: "success",
    onRequest: (path, init) => {
      const headers = new Headers(init?.headers);
      seenRequests.push({
        path,
        method: init?.method,
        workspaceRole: headers.get("X-Workspace-Role"),
        idempotencyKey: headers.get("X-Idempotency-Key"),
      });
    },
  });

  // 1. Manager workspace view works via X-Workspace-Role
  const managerWs = await fetchWorkspaceV1({
    transport: createMockV1Transport({ role: "manager", scenario: "success" }),
  });
  assert.equal(managerWs.staff.role, "manager");
  assert.equal(managerWs.staff.staffCode, "M001");

  // 2. PATCH L1/L2 fields with correctionReasons + idempotency key
  const patchBody = {
    serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion,
    fields: {
      customer: "嘉享灣物業服務處",
      notes: "室內機水盤淤塞，已拆洗水泵及試水正常。",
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
      {
        fieldKey: "model",
        itemId: "item-01",
        reasonCode: "inferredFromPhoto",
      },
      {
        fieldKey: "customer",
        itemId: null,
        reasonCode: "customerMasterAligned",
      },
    ],
  };

  const patchIdem = "11111111-2222-4333-8444-555566667777";
  const patchRes = await patchCaseV1(MOCK_CASE_DETAIL_OFFICE.id, patchBody, {
    workspaceRole: "manager",
    idempotencyKey: patchIdem,
    transport,
  });
  const patchReplay = await patchCaseV1(MOCK_CASE_DETAIL_OFFICE.id, patchBody, {
    workspaceRole: "manager",
    idempotencyKey: patchIdem,
    transport,
  });

  assert.deepEqual(patchReplay, patchRes);
  assert.equal(seenRequests[0].method, "PATCH");
  assert.equal(seenRequests[0].workspaceRole, "manager");
  assert.equal(seenRequests[0].idempotencyKey, patchIdem);
  assert.deepEqual(Object.keys(patchRes).sort(), EXPECTED_PATCH_RESPONSE_KEYS);
  assert.deepEqual(Object.keys(patchRes.ballState).sort(), EXPECTED_BALL_STATE_KEYS);
  assert.equal(patchRes.status, "draft");
  assert.ok(patchRes.pendingCorrections.length >= 2);
  for (const pc of patchRes.pendingCorrections) {
    assert.deepEqual(Object.keys(pc).sort(), EXPECTED_PENDING_CORRECTION_KEYS);
  }

  // 3. POST /confirm archives correction triples and moves to approved
  const confirmIdem = "22222222-2222-4333-8444-555566667777";
  const confirmRes = await confirmCaseV1(
    MOCK_CASE_DETAIL_OFFICE.id,
    { serverVersion: patchRes.serverVersion },
    {
      workspaceRole: "manager",
      idempotencyKey: confirmIdem,
      transport,
    },
  );
  const confirmReplay = await confirmCaseV1(
    MOCK_CASE_DETAIL_OFFICE.id,
    { serverVersion: patchRes.serverVersion },
    {
      workspaceRole: "manager",
      idempotencyKey: confirmIdem,
      transport,
    },
  );

  assert.deepEqual(confirmReplay, confirmRes);
  assert.deepEqual(Object.keys(confirmRes).sort(), EXPECTED_CONFIRM_RESPONSE_KEYS);
  assert.deepEqual(Object.keys(confirmRes.ballState).sort(), EXPECTED_BALL_STATE_KEYS);
  assert.equal(confirmRes.status, "approved");
  assert.equal(confirmRes.recordedCorrectionCount, patchRes.pendingCorrections.length);
  assert.equal(confirmRes.workerNoticeQueued, true);

  // Worker can read archived inPlaceCorrections from GET /cases/{caseId}
  const workerDetailAfterConfirm = await fetchCaseDetailV1(
    MOCK_CASE_DETAIL_OFFICE.id,
    {
      transport: (path, init) => {
        const headers = new Headers(init?.headers);
        headers.set("X-Workspace-Role", "worker");
        return transport(path, { ...init, headers });
      },
    },
  );
  assert.equal(
    workerDetailAfterConfirm.inPlaceCorrections.length,
    confirmRes.recordedCorrectionCount,
  );
  assert.equal(workerDetailAfterConfirm.discountAmount, null);

  // 4. POST /documents (invoice) transitions approved -> issued and ballOwnerRole -> none
  const docRes = await generateDocumentV1(
    MOCK_CASE_DETAIL_OFFICE.id,
    { kind: "invoice", revision: null },
    { workspaceRole: "office", transport },
  );
  assert.deepEqual(Object.keys(docRes).sort(), EXPECTED_DOCUMENT_RESPONSE_KEYS);
  assert.deepEqual(Object.keys(docRes.ballState).sort(), EXPECTED_BALL_STATE_KEYS);
  assert.equal(docRes.kind, "invoice");
  assert.equal(docRes.caseStatus, "issued");
  assert.equal(docRes.ballState.ballOwnerRole, "none");

  // 5. Worker can generate service PDF on approved/issued case
  const workerServiceDoc = await generateDocumentV1(
    MOCK_CASE_DETAIL_OFFICE.id,
    { kind: "service", revision: null },
    { workspaceRole: "worker", transport },
  );
  assert.equal(workerServiceDoc.kind, "service");

  // Verify 100% camelCase and ZERO SLA keys across all Loop 3 fixtures and responses
  const payloads = [
    MOCK_MANAGER_WORKSPACE,
    MOCK_CASE_DETAIL_APPROVED,
    MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS,
    MOCK_CASE_DETAIL_ISSUED,
    MOCK_FIELD_READONLY_ERROR,
    MOCK_MISSING_CONFIRMATION_FIELDS_ERROR,
    MOCK_REMARK_OVERFLOWS_ERROR,
    MOCK_DOCUMENT_FORBIDDEN_ERROR,
    MOCK_REVISION_NOT_FOUND_ERROR,
    patchBody,
    patchRes,
    confirmRes,
    docRes,
  ];
  const forbiddenSlaRe = /(sla|overdue|businessWaitingMinutes)/i;
  for (const payload of payloads) {
    for (const { key, path } of collectAllObjectKeys(payload)) {
      assert.equal(
        key.includes("_"),
        false,
        `Found non-camelCase snake_case key ${path}`,
      );
      assert.doesNotMatch(key, forbiddenSlaRe, `Found forbidden SLA key ${path}`);
    }
  }
});

test("Loop 3 error envelopes: 403 FIELD_READONLY_FOR_ROLE, 400 MISSING_CONFIRMATION_FIELDS, 400 REMARK_OVERFLOWS_SINGLE_PAGE, 404 REVISION_NOT_FOUND, 409 VERSION_CONFLICT", async () => {
  const transport = createMockV1Transport({ role: "office", scenario: "success" });

  // 403 FIELD_READONLY_FOR_ROLE: office attempts to alter L0 startedAt on worker case
  await assert.rejects(
    () =>
      patchCaseV1(
        MOCK_CASE_DETAIL_OFFICE.id,
        {
          serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion,
          fields: { startedAt: "2026-11-27T08:00" },
        },
        { workspaceRole: "office", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 403);
      assert.equal(err.errorCode, "FIELD_READONLY_FOR_ROLE");
      return true;
    },
  );

  // 403 FIELD_READONLY_FOR_ROLE: office attempts to delete worker photo
  await assert.rejects(
    () =>
      patchCaseV1(
        MOCK_CASE_DETAIL_OFFICE.id,
        {
          serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion,
          fields: { photos: [] },
        },
        { workspaceRole: "office", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 403);
      assert.equal(err.errorCode, "FIELD_READONLY_FOR_ROLE");
      return true;
    },
  );

  // 409 VERSION_CONFLICT on PATCH
  await assert.rejects(
    () =>
      patchCaseV1(
        MOCK_CASE_DETAIL_OFFICE.id,
        {
          serverVersion: 99,
          fields: { notes: "stale edit" },
        },
        { workspaceRole: "office", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 409);
      assert.equal(err.errorCode, "VERSION_CONFLICT");
      return true;
    },
  );

  // 400 MISSING_CONFIRMATION_FIELDS
  await assert.rejects(
    () =>
      confirmCaseV1(
        MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM.id,
        { serverVersion: MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM.serverVersion },
        { workspaceRole: "office", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "MISSING_CONFIRMATION_FIELDS");
      return true;
    },
  );

  // 403 DOCUMENT_NOT_READY_OR_FORBIDDEN: worker tries to generate invoice
  await assert.rejects(
    () =>
      generateDocumentV1(
        MOCK_CASE_DETAIL_APPROVED.id,
        { kind: "invoice", revision: null },
        { workspaceRole: "worker", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 403);
      assert.equal(err.errorCode, "DOCUMENT_NOT_READY_OR_FORBIDDEN");
      return true;
    },
  );

  // 404 REVISION_NOT_FOUND
  await assert.rejects(
    () =>
      generateDocumentV1(
        MOCK_CASE_DETAIL_APPROVED.id,
        { kind: "quotation", revision: 9 },
        { workspaceRole: "office", transport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 404);
      assert.equal(err.errorCode, "REVISION_NOT_FOUND");
      return true;
    },
  );

  // 400 REMARK_OVERFLOWS_SINGLE_PAGE (error scenario transport)
  const overflowTransport = createMockV1Transport({
    role: "office",
    scenario: "error",
    errorStatus: 400,
    errorEnvelope: MOCK_REMARK_OVERFLOWS_ERROR,
  });
  await assert.rejects(
    () =>
      generateDocumentV1(
        MOCK_CASE_DETAIL_APPROVED.id,
        { kind: "quotation", revision: null },
        { workspaceRole: "office", transport: overflowTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "REMARK_OVERFLOWS_SINGLE_PAGE");
      return true;
    },
  );
});

test("OfficeFieldTierControls renders L0 lock banner + quick return, L1 diff + 6 reason options, L1 summary 4 states, and L2 section header", () => {
  const l0Html = renderToStaticMarkup(
    React.createElement(L0LockedBanner, {
      fieldKey: "startedAt",
      canQuickReturn: true,
      onQuickReturn: () => {},
    }),
  );
  assert.match(l0Html, /data-field-tier="L0"/);
  assert.doesNotMatch(l0Html, /🔒/);
  assert.match(l0Html, /由師傅修改/);
  assert.match(l0Html, /有問題？點此按欄位退回/);

  const l1DiffHtml = renderToStaticMarkup(
    React.createElement(L1CorrectionDiffInline, {
      fieldKey: "model",
      itemId: "item-01",
      workerOriginalValue: "FXAQ20PV",
      currentDraftValue: "FXAQ25PVE",
      reasonCode: "inferredFromPhoto",
      onChangeReason: () => {},
    }),
  );
  assert.match(l1DiffHtml, /l1-diff-card/);
  assert.match(l1DiffHtml, /師傅原填：/);
  assert.match(l1DiffHtml, /FXAQ20PV/);
  assert.match(l1DiffHtml, /FXAQ25PVE/);
  assert.match(l1DiffHtml, /依銘牌／現場相片補全/);

  const l2Html = renderToStaticMarkup(
    React.createElement(L2CommercialSectionHeader, {
      title: "商務定價與優惠核定",
    }),
  );
  assert.match(l2Html, /data-field-tier="L2"/);
  assert.match(l2Html, /L2 商務核定/);

  // L1PendingCorrectionsSummary 4 UI states
  const loadingHtml = renderToStaticMarkup(
    React.createElement(L1PendingCorrectionsSummary, {
      pendingCorrections: [],
      isLoading: true,
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /aria-busy="true"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(L1PendingCorrectionsSummary, {
      pendingCorrections: [],
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(L1PendingCorrectionsSummary, {
      pendingCorrections: [],
      error: new ApiV1Error(403, MOCK_FIELD_READONLY_ERROR),
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /FIELD_READONLY_FOR_ROLE/);
  assert.match(errorHtml, /重試/);

  const successHtml = renderToStaticMarkup(
    React.createElement(L1PendingCorrectionsSummary, {
      pendingCorrections: [
        {
          fieldKey: "model",
          itemId: "item-01",
          workerOriginalValue: "",
          currentDraftValue: "FXAQ25PVE",
          reasonCode: "inferredFromPhoto",
        },
      ],
      onChangeReason: () => {},
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /FXAQ25PVE/);
});

test("ConfirmCaseDialog & FormalDocumentIssuePanel render all 4 UI states (Loading, Empty, Error, Success)", () => {
  // ConfirmCaseDialog Loading / Empty / Error / Success
  const confirmLoading = renderToStaticMarkup(
    React.createElement(ConfirmCaseDialog, {
      caseId: MOCK_CASE_DETAIL_OFFICE.id,
      serverVersion: 2,
      pendingCorrections: [],
      isLoading: true,
      onConfirm: () => {},
    }),
  );
  assert.match(confirmLoading, /data-ui-state="loading"/);
  assert.match(confirmLoading, /aria-busy="true"/);

  const confirmEmpty = renderToStaticMarkup(
    React.createElement(ConfirmCaseDialog, {
      caseId: MOCK_CASE_DETAIL_OFFICE.id,
      serverVersion: 2,
      pendingCorrections: [],
      onConfirm: () => {},
    }),
  );
  assert.match(confirmEmpty, /data-ui-state="empty"/);

  const confirmError = renderToStaticMarkup(
    React.createElement(ConfirmCaseDialog, {
      caseId: MOCK_CASE_DETAIL_OFFICE.id,
      serverVersion: 2,
      pendingCorrections: [],
      error: new ApiV1Error(400, MOCK_MISSING_CONFIRMATION_FIELDS_ERROR),
      onConfirm: () => {},
      onRetry: () => {},
    }),
  );
  assert.match(confirmError, /data-ui-state="error"/);
  assert.match(confirmError, /MISSING_CONFIRMATION_FIELDS/);
  assert.match(confirmError, /重試/);

  const confirmSuccess = renderToStaticMarkup(
    React.createElement(ConfirmCaseDialog, {
      caseId: MOCK_CASE_DETAIL_OFFICE.id,
      serverVersion: 5,
      pendingCorrections: [],
      confirmResult: {
        caseId: MOCK_CASE_DETAIL_OFFICE.id,
        serviceNo: "CT-MNA-0128",
        ref: "CT-MNA26-Q-S-042",
        invoiceRef: "CT-MNA26-I-S-042",
        rev: 0,
        status: "approved",
        serverVersion: 6,
        approvedAt: "2026-11-27T03:10:00.000Z",
        confirmedByName: "陳美玲",
        ballState: MOCK_CASE_DETAIL_APPROVED.ballState,
        recordedCorrectionCount: 2,
        workerNoticeQueued: true,
      },
      onConfirm: () => {},
    }),
  );
  assert.match(confirmSuccess, /data-ui-state="success"/);
  assert.match(confirmSuccess, /已自動歸檔 2 條糾正三元組並向師傅發送免操作知會/);

  // FormalDocumentIssuePanel Loading / Empty / Error / Success
  const docLoading = renderToStaticMarkup(
    React.createElement(FormalDocumentIssuePanel, {
      caseId: MOCK_CASE_DETAIL_APPROVED.id,
      caseStatus: "approved",
      role: "office",
      issuedDocuments: [],
      isLoading: true,
      loadingKind: "invoice",
      onGenerate: () => {},
    }),
  );
  assert.match(docLoading, /data-ui-state="loading"/);

  const docEmpty = renderToStaticMarkup(
    React.createElement(FormalDocumentIssuePanel, {
      caseId: MOCK_CASE_DETAIL_APPROVED.id,
      caseStatus: "approved",
      role: "office",
      issuedDocuments: [],
      onGenerate: () => {},
    }),
  );
  assert.match(docEmpty, /data-ui-state="empty"/);
  assert.match(docEmpty, /data-doc-kind="service"/);
  assert.doesNotMatch(docEmpty, /data-doc-kind="confirmation"/);
  assert.match(docEmpty, /data-doc-kind="quotation"/);
  assert.match(docEmpty, /data-doc-kind="invoice"/);

  const docWorkerOnly = renderToStaticMarkup(
    React.createElement(FormalDocumentIssuePanel, {
      caseId: MOCK_CASE_DETAIL_APPROVED.id,
      caseStatus: "approved",
      role: "worker",
      issuedDocuments: [],
      onGenerate: () => {},
    }),
  );
  assert.match(docWorkerOnly, /data-doc-kind="service"/);
  assert.doesNotMatch(docWorkerOnly, /data-doc-kind="invoice"/);

  const docError = renderToStaticMarkup(
    React.createElement(FormalDocumentIssuePanel, {
      caseId: MOCK_CASE_DETAIL_APPROVED.id,
      caseStatus: "approved",
      role: "office",
      issuedDocuments: [],
      error: new ApiV1Error(400, MOCK_REMARK_OVERFLOWS_ERROR),
      onGenerate: () => {},
      onRetry: () => {},
    }),
  );
  assert.match(docError, /data-ui-state="error"/);
  assert.match(docError, /REMARK_OVERFLOWS_SINGLE_PAGE/);

  const docSuccess = renderToStaticMarkup(
    React.createElement(FormalDocumentIssuePanel, {
      caseId: MOCK_CASE_DETAIL_ISSUED.id,
      caseStatus: "issued",
      role: "office",
      issuedDocuments: MOCK_CASE_DETAIL_ISSUED.versionMeta.issuedDocuments,
      latestGenerated: {
        caseId: MOCK_CASE_DETAIL_ISSUED.id,
        kind: "invoice",
        revision: 0,
        fileName: "CT-MNA26-I-S-039.pdf",
        assetKey: "documents/8ef30cb9-a262-4a17-98cb-7b418ebbf3fb/invoice-r0.pdf",
        downloadUrl: "/api/assets/documents%2F8ef30cb9-a262-4a17-98cb-7b418ebbf3fb%2Finvoice-r0.pdf",
        byteSize: 84512,
        generatedAt: "2026-11-27T03:25:00.000Z",
        caseStatus: "issued",
        serverVersion: 7,
        ballState: MOCK_CASE_DETAIL_ISSUED.ballState,
      },
      onGenerate: () => {},
    }),
  );
  assert.match(docSuccess, /data-ui-state="success"/);
  assert.match(docSuccess, /CT-MNA26-I-S-039\.pdf/);
  assert.match(docSuccess, /82\.5 KB/);
  assert.match(docSuccess, /已簽發單據 · 流程完成/);
});

test("WorkerCorrectionNoticeCard renders collapsible notice in all 4 UI states (Loading, Empty, Error, Success)", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(WorkerCorrectionNoticeCard, {
      inPlaceCorrections: [],
      isLoading: true,
    }),
  );
  assert.match(loadingHtml, /維修部資料整理記錄（免操作）/);
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /aria-busy="true"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(WorkerCorrectionNoticeCard, {
      inPlaceCorrections: MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS.inPlaceCorrections,
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /無需任何操作/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(WorkerCorrectionNoticeCard, {
      inPlaceCorrections: [],
      error: new ApiV1Error(409, MOCK_VERSION_CONFLICT_ERROR),
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /VERSION_CONFLICT/);
  assert.match(errorHtml, /重試/);

  const successHtml = renderToStaticMarkup(
    React.createElement(WorkerCorrectionNoticeCard, {
      inPlaceCorrections: MOCK_CASE_DETAIL_APPROVED.inPlaceCorrections,
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /僅供參考，無需您重新提交/);
  assert.match(successHtml, /嘉享灣管理處/);
  assert.match(successHtml, /嘉享灣物業服務處/);
  assert.match(successHtml, /FXAQ25PVE/);
  assert.match(successHtml, /陳美玲/);
  assert.match(successHtml, /依銘牌／現場相片補全/);
});

test("Workspace.jsx integrates Loop 3 permission controls, confirmation dialog, formal PDF issuance, and worker correction notice", async () => {
  const source = await readFile(
    new URL("../src/Workspace.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /in-place-correction\.css/);
  assert.match(source, /usePatchCaseV1Mutation/);
  assert.match(source, /useConfirmCaseV1Mutation/);
  assert.match(source, /useGenerateDocumentV1Mutation/);
  assert.match(source, /L0LockedBanner/);
  assert.match(source, /L1CorrectionDiffInline/);
  assert.match(source, /L1PendingCorrectionsSummary/);
  assert.match(source, /L2CommercialSectionHeader/);
  assert.match(source, /ConfirmCaseDialog/);
  assert.match(source, /FormalDocumentIssuePanel/);
  assert.match(source, /WorkerCorrectionNoticeCard/);
  assert.match(source, /getFieldPermissionState/);
  assert.match(source, /computePendingCorrections/);
});
