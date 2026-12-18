import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  returnCaseV1,
  submitCaseV1,
} from "../src/api/v1/client";
import {
  MOCK_CASE_DETAIL_NEEDS_INFO,
  MOCK_CASE_DETAIL_OFFICE,
  MOCK_INVALID_RETURN_ITEMS_ERROR,
  MOCK_UNRESOLVED_FEEDBACK_ERROR,
  MOCK_VERSION_CONFLICT_ERROR,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks";
import {
  ITEM_LEVEL_RETURN_FIELD_KEYS,
  MAX_RETURN_ITEMS,
  RETURNABLE_FIELD_KEYS,
  RETURN_REASON_OPTIONS,
  buildSubmitResolutions,
  canResubmitReturnedCase,
  resolveReturnAnchor,
  validateReturnBatch,
  validateReturnDraftItem,
} from "../src/features/structured-return/returnCatalog";
import {
  FieldReturnTriggerButton,
  OfficeReturnDrawer,
} from "../src/features/structured-return/OfficeReturnDrawer";
import {
  InlineReturnCallout,
  WorkerReturnNavigator,
  normalizeFeedbackItems,
} from "../src/features/structured-return/WorkerReturnNavigator";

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

const EXPECTED_RETURN_RESPONSE_KEYS = [
  "ballState",
  "caseId",
  "feedbackItems",
  "notificationQueued",
  "serverVersion",
  "serviceNo",
  "status",
  "updatedAt",
];

const EXPECTED_SUBMIT_RESPONSE_KEYS = [
  "ballState",
  "caseId",
  "serverVersion",
  "serviceNo",
  "status",
  "submissionRound",
  "submittedAt",
  "surveyPrompt",
];

const EXPECTED_FEEDBACK_ITEM_KEYS = [
  "addressed",
  "createdAt",
  "createdByName",
  "fieldKey",
  "id",
  "instruction",
  "itemId",
  "photoId",
  "reasonCode",
  "resolved",
  "resolvedAt",
  "submissionRound",
  "workerReply",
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

test("Loop 2 contract compliance: 100% camelCase, zero SLA keys, and exact schemas for return/submit and needsInfo mock fixtures", async () => {
  const officeTransport = createMockV1Transport({ role: "office", scenario: "success" });
  const returnReq = {
    serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion,
    items: [
      {
        fieldKey: "completedAt",
        itemId: null,
        photoId: null,
        reasonCode: "timeDiscrepancy",
        instruction: "完工時間早於開工時間，請核實現場實際完工時刻。",
      },
      {
        fieldKey: "model",
        itemId: "item-01",
        photoId: null,
        reasonCode: "equipmentMismatch",
        instruction: "請核對銘牌型號是否為 FXAQ25PVE。",
      },
      {
        fieldKey: "photos",
        itemId: null,
        photoId: "photo-01",
        reasonCode: "blurryPhoto",
        instruction: "銘牌相片反光模糊，請補拍一張清晰近照。",
      },
    ],
  };

  const returnRes = await returnCaseV1(MOCK_CASE_DETAIL_OFFICE.id, returnReq, {
    transport: officeTransport,
  });

  assert.deepEqual(Object.keys(returnRes).sort(), EXPECTED_RETURN_RESPONSE_KEYS);
  assert.equal(returnRes.status, "needsInfo");
  assert.deepEqual(
    Object.keys(returnRes.ballState).sort(),
    EXPECTED_BALL_STATE_KEYS,
  );
  assert.equal(returnRes.feedbackItems.length, 3);
  for (const fb of returnRes.feedbackItems) {
    assert.deepEqual(Object.keys(fb).sort(), EXPECTED_FEEDBACK_ITEM_KEYS);
  }

  const workerTransport = createMockV1Transport({ role: "worker", scenario: "success" });
  const submitReq = {
    serverVersion: MOCK_CASE_DETAIL_NEEDS_INFO.serverVersion,
    resolutions: MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems.map((fb) => ({
      feedbackId: fb.id,
      workerReply: "已現場覆核並更正資料。",
    })),
  };

  const submitRes = await submitCaseV1(MOCK_CASE_DETAIL_NEEDS_INFO.id, submitReq, {
    transport: workerTransport,
  });

  assert.deepEqual(Object.keys(submitRes).sort(), EXPECTED_SUBMIT_RESPONSE_KEYS);
  assert.equal(submitRes.status, "submitted");
  assert.deepEqual(
    Object.keys(submitRes.ballState).sort(),
    EXPECTED_BALL_STATE_KEYS,
  );
  assert.deepEqual(Object.keys(submitRes.surveyPrompt).sort(), [
    "caseVersion",
    "shouldPrompt",
  ]);

  // Verify needsInfo fixture includes field-level, item-level, and photo-level feedbackItems
  const needsInfoFeedback = MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems;
  assert.ok(
    needsInfoFeedback.some(
      (f) => f.fieldKey === "completedAt" && f.itemId === null && f.photoId === null,
    ),
  );
  assert.ok(
    needsInfoFeedback.some(
      (f) => f.fieldKey === "model" && f.itemId === "item-01" && f.photoId === null,
    ),
  );
  assert.ok(
    needsInfoFeedback.some(
      (f) => f.fieldKey === "photos" && f.itemId === null && f.photoId === "photo-01",
    ),
  );

  const payloads = [
    MOCK_CASE_DETAIL_NEEDS_INFO,
    MOCK_INVALID_RETURN_ITEMS_ERROR,
    MOCK_UNRESOLVED_FEEDBACK_ERROR,
    MOCK_VERSION_CONFLICT_ERROR,
    returnReq,
    returnRes,
    submitReq,
    submitRes,
  ];
  const forbiddenSlaRe = /(sla|overdue|businessWaitingMinutes)/i;

  for (const payload of payloads) {
    for (const { key, path } of collectAllObjectKeys(payload)) {
      assert.equal(
        key.includes("_"),
        false,
        `Found non-camelCase snake_case key ${path}`,
      );
      assert.doesNotMatch(
        key,
        forbiddenSlaRe,
        `Found forbidden SLA key ${path}`,
      );
    }
  }
});

test("returnCaseV1 & submitCaseV1 handle X-Idempotency-Key, Loading, Empty, Error (INVALID_RETURN_ITEMS / UNRESOLVED_FEEDBACK_ITEMS / VERSION_CONFLICT), and Success", async () => {
  const seenHeaders = [];
  const officeTransport = createMockV1Transport({
    role: "office",
    scenario: "success",
    onRequest: (path, init) => {
      const headers = new Headers(init?.headers);
      seenHeaders.push({
        path,
        method: init?.method,
        idempotencyKey: headers.get("X-Idempotency-Key"),
      });
    },
  });

  const idemKey = "99999999-1111-4222-8333-444444444444";
  const payload = {
    serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion,
    items: [
      {
        fieldKey: "notes",
        itemId: null,
        photoId: null,
        reasonCode: "unclearDescription",
        instruction: "請補充冷氣滴水位置與維修步驟。",
      },
    ],
  };

  // Success + X-Idempotency-Key replay
  const firstReturn = await returnCaseV1(MOCK_CASE_DETAIL_OFFICE.id, payload, {
    idempotencyKey: idemKey,
    transport: officeTransport,
  });
  const replayReturn = await returnCaseV1(MOCK_CASE_DETAIL_OFFICE.id, payload, {
    idempotencyKey: idemKey,
    transport: officeTransport,
  });
  assert.equal(seenHeaders[0].idempotencyKey, idemKey);
  assert.equal(seenHeaders[0].path, `/api/v1/cases/${MOCK_CASE_DETAIL_OFFICE.id}/return`);
  assert.deepEqual(replayReturn, firstReturn);

  // Error: INVALID_RETURN_ITEMS (400)
  const freshOfficeTransport = createMockV1Transport({ role: "office", scenario: "success" });
  await assert.rejects(
    () =>
      returnCaseV1(
        MOCK_CASE_DETAIL_OFFICE.id,
        { serverVersion: MOCK_CASE_DETAIL_OFFICE.serverVersion, items: [] },
        { transport: freshOfficeTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "INVALID_RETURN_ITEMS");
      return true;
    },
  );

  // Error: VERSION_CONFLICT (409)
  await assert.rejects(
    () =>
      returnCaseV1(
        MOCK_CASE_DETAIL_OFFICE.id,
        { ...payload, serverVersion: 999 },
        { transport: freshOfficeTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 409);
      assert.equal(err.errorCode, "VERSION_CONFLICT");
      assert.equal(err.details.expectedServerVersion, 999);
      assert.equal(err.details.currentServerVersion, MOCK_CASE_DETAIL_OFFICE.serverVersion);
      return true;
    },
  );

  // Error: UNRESOLVED_FEEDBACK_ITEMS (400) on submitCaseV1
  const workerTransport = createMockV1Transport({ role: "worker", scenario: "success" });
  await assert.rejects(
    () =>
      submitCaseV1(
        MOCK_CASE_DETAIL_NEEDS_INFO.id,
        {
          serverVersion: MOCK_CASE_DETAIL_NEEDS_INFO.serverVersion,
          resolutions: [
            {
              feedbackId: MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems[0].id,
              workerReply: "只處理了一項",
            },
          ],
        },
        { transport: workerTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 400);
      assert.equal(err.errorCode, "UNRESOLVED_FEEDBACK_ITEMS");
      return true;
    },
  );

  // Error: VERSION_CONFLICT (409) on submitCaseV1
  await assert.rejects(
    () =>
      submitCaseV1(
        MOCK_CASE_DETAIL_NEEDS_INFO.id,
        {
          serverVersion: 0,
          resolutions: MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems.map((fb) => ({
            feedbackId: fb.id,
            workerReply: "已修改",
          })),
        },
        { transport: workerTransport },
      ),
    (err) => {
      assert.ok(err instanceof ApiV1Error);
      assert.equal(err.status, 409);
      assert.equal(err.errorCode, "VERSION_CONFLICT");
      return true;
    },
  );

  // Submit success + X-Idempotency-Key
  const submitIdem = "88888888-1111-4222-8333-444444444444";
  const submitSeen = [];
  const workerTransport2 = createMockV1Transport({
    role: "worker",
    scenario: "success",
    onRequest: (path, init) => {
      const headers = new Headers(init?.headers);
      submitSeen.push({ path, key: headers.get("X-Idempotency-Key") });
    },
  });
  const submitBody = {
    serverVersion: MOCK_CASE_DETAIL_NEEDS_INFO.serverVersion,
    resolutions: MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems.map((fb) => ({
      feedbackId: fb.id,
      workerReply: "已於現場補拍並更正。",
    })),
  };
  const submitOk = await submitCaseV1(MOCK_CASE_DETAIL_NEEDS_INFO.id, submitBody, {
    idempotencyKey: submitIdem,
    transport: workerTransport2,
  });
  const submitReplay = await submitCaseV1(MOCK_CASE_DETAIL_NEEDS_INFO.id, submitBody, {
    idempotencyKey: submitIdem,
    transport: workerTransport2,
  });
  assert.equal(submitSeen[0].key, submitIdem);
  assert.equal(submitOk.status, "submitted");
  assert.equal(submitOk.ballState.ballOwnerRole, "office");
  assert.deepEqual(submitReplay, submitOk);

  // Loading scenario abort on returnCaseV1
  const loadingTransport = createMockV1Transport({
    role: "office",
    scenario: "loading",
    loadingDelayMs: 5_000,
  });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 15);
  await assert.rejects(
    () =>
      returnCaseV1(MOCK_CASE_DETAIL_OFFICE.id, payload, {
        transport: loadingTransport,
        signal: controller.signal,
      }),
    (err) => err instanceof ApiV1Error,
  );
});

test("returnCatalog enforces exact 26 returnable fields, 7 item-level keys, 9 reason codes, validation rules, anchor resolution, and resubmission gating", () => {
  assert.equal(RETURNABLE_FIELD_KEYS.length, 26);
  assert.equal(new Set(RETURNABLE_FIELD_KEYS).size, 26);
  assert.deepEqual([...ITEM_LEVEL_RETURN_FIELD_KEYS], [
    "preset",
    "description",
    "model",
    "brand",
    "qty",
    "unit",
    "reference",
  ]);
  assert.equal(RETURN_REASON_OPTIONS.length, 9);
  assert.deepEqual(
    RETURN_REASON_OPTIONS.map((o) => o.code),
    [
      "missingPhoto",
      "blurryPhoto",
      "equipmentMismatch",
      "quantityDiscrepancy",
      "unclearDescription",
      "timeDiscrepancy",
      "locationMismatch",
      "customerRequestChanged",
      "other",
    ],
  );

  // Item-level key requires itemId
  for (const key of ITEM_LEVEL_RETURN_FIELD_KEYS) {
    const missingItemId = validateReturnDraftItem({
      fieldKey: key,
      itemId: null,
      photoId: null,
      reasonCode: "equipmentMismatch",
      instruction: "請核對明細資料。",
    });
    assert.equal(missingItemId.valid, false, `Expected ${key} without itemId to fail`);

    const withItemId = validateReturnDraftItem(
      {
        fieldKey: key,
        itemId: "item-01",
        photoId: null,
        reasonCode: "equipmentMismatch",
        instruction: "請核對明細資料。",
      },
      { validItemIds: ["item-01"] },
    );
    assert.equal(withItemId.valid, true, `Expected ${key} with valid itemId to pass`);
  }

  // Non-item key MUST reject non-null itemId
  const nonItemWithItemId = validateReturnDraftItem({
    fieldKey: "completedAt",
    itemId: "item-01",
    photoId: null,
    reasonCode: "timeDiscrepancy",
    instruction: "請確認完工時間。",
  });
  assert.equal(nonItemWithItemId.valid, false);

  // Instruction length 1..500 & batch 1..20
  assert.equal(
    validateReturnDraftItem({
      fieldKey: "notes",
      itemId: null,
      photoId: null,
      reasonCode: "unclearDescription",
      instruction: "   ",
    }).valid,
    false,
  );
  assert.equal(
    validateReturnDraftItem({
      fieldKey: "notes",
      itemId: null,
      photoId: null,
      reasonCode: "unclearDescription",
      instruction: "x".repeat(501),
    }).valid,
    false,
  );
  assert.equal(validateReturnBatch([]).valid, false);
  const twentyOneItems = Array.from({ length: MAX_RETURN_ITEMS + 1 }, () => ({
    fieldKey: "notes",
    itemId: null,
    photoId: null,
    reasonCode: "unclearDescription",
    instruction: "請補充說明。",
  }));
  assert.equal(validateReturnBatch(twentyOneItems).valid, false);

  // Anchor resolution for field, item, and photo targets
  assert.deepEqual(
    resolveReturnAnchor({ fieldKey: "address", itemId: null, photoId: null }),
    { step: "worker-basic", anchorId: "field:address" },
  );
  assert.deepEqual(
    resolveReturnAnchor({ fieldKey: "completedAt", itemId: null, photoId: null }),
    { step: "worker-photo", anchorId: "field:completedAt" },
  );
  assert.deepEqual(
    resolveReturnAnchor({ fieldKey: "model", itemId: "item-01", photoId: null }),
    { step: "worker-work", anchorId: "item:item-01:model" },
  );
  assert.deepEqual(
    resolveReturnAnchor({ fieldKey: "photos", itemId: null, photoId: "photo-01" }),
    { step: "worker-photo", anchorId: "photo:photo-01" },
  );
  assert.deepEqual(
    resolveReturnAnchor({
      fieldKey: "serviceRemark1",
      itemId: null,
      photoId: null,
    }),
    { step: "worker-photo", anchorId: "field:serviceRemark1" },
  );

  // Resubmission gating: every unresolved item must be addressed AND (fieldChanged OR reply >= 2 chars)
  const items = MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems;
  assert.equal(canResubmitReturnedCase(items, {}), false);

  // Addressed but unchanged and reply < 2 chars -> still blocked
  assert.equal(
    canResubmitReturnedCase(items, {
      [items[0].id]: { addressed: true, workerReply: "好", fieldChanged: false },
      [items[1].id]: { addressed: true, workerReply: "", fieldChanged: true },
      [items[2].id]: { addressed: true, workerReply: "已補拍清晰相片", fieldChanged: false },
    }),
    false,
  );

  // All 3 satisfied (one by fieldChanged, two by >=2 char reply) -> unlocked!
  const readyDrafts = {
    [items[0].id]: { addressed: true, workerReply: "已更正完工時間", fieldChanged: false },
    [items[1].id]: { addressed: true, workerReply: "", fieldChanged: true },
    [items[2].id]: { addressed: true, workerReply: "已補拍清晰近照", fieldChanged: false },
  };
  assert.equal(canResubmitReturnedCase(items, readyDrafts), true);
  const resolutions = buildSubmitResolutions(items, readyDrafts);
  assert.equal(resolutions.length, 3);
  assert.equal(resolutions[0].feedbackId, items[0].id);
  assert.equal(resolutions[0].workerReply, "已更正完工時間");

  // Legacy feedback normalization helper
  const normalized = normalizeFeedbackItems([
    { id: "fb-1", field: "photo", reason: "unknown", text: "請補拍相片", resolved: false },
  ]);
  assert.equal(normalized[0].fieldKey, "photos");
  assert.equal(normalized[0].reasonCode, "other");
  assert.equal(normalized[0].instruction, "請補拍相片");
});

test("OfficeReturnDrawer & FieldReturnTriggerButton render all 4 explicit UI states (Loading, Empty, Error, Success)", () => {
  const triggerHtml = renderToStaticMarkup(
    React.createElement(FieldReturnTriggerButton, {
      fieldKey: "photos",
      photoId: "photo-01",
      stagedCount: 2,
      variant: "photo",
      onTrigger: () => {},
    }),
  );
  assert.match(triggerHtml, /標記退回/);
  assert.match(triggerHtml, /variant-photo/);
  assert.match(triggerHtml, /return-trigger-badge/);

  const baseProps = {
    caseId: MOCK_CASE_DETAIL_OFFICE.id,
    stagedItems: [],
    workItems: MOCK_CASE_DETAIL_OFFICE.items,
    photos: MOCK_CASE_DETAIL_OFFICE.photos,
    onStageItem: () => {},
    onRemoveStagedItem: () => {},
    onSubmitReturn: () => {},
    onRetry: () => {},
  };

  // Empty state
  const emptyHtml = renderToStaticMarkup(
    React.createElement(OfficeReturnDrawer, baseProps),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /尚未標記任何退回欄位，請點擊欄位旁的「標記退回」/);
  assert.match(emptyHtml, /確認退回師傅/);

  // Loading state
  const loadingHtml = renderToStaticMarkup(
    React.createElement(OfficeReturnDrawer, {
      ...baseProps,
      isLoading: true,
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /aria-busy="true"/);

  // Error state (shows errorCode + message + retry)
  const errorHtml = renderToStaticMarkup(
    React.createElement(OfficeReturnDrawer, {
      ...baseProps,
      error: new ApiV1Error(400, MOCK_INVALID_RETURN_ITEMS_ERROR),
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /INVALID_RETURN_ITEMS/);
  assert.match(errorHtml, /請至少標註一項具體退回欄位及說明。/);
  assert.match(errorHtml, /重試/);

  // Success state with staged items and open draft popover
  const successHtml = renderToStaticMarkup(
    React.createElement(OfficeReturnDrawer, {
      ...baseProps,
      draftTarget: { fieldKey: "model", itemId: "item-01", photoId: null },
      stagedItems: [
        {
          id: "staged-1",
          fieldKey: "completedAt",
          itemId: null,
          photoId: null,
          reasonCode: "timeDiscrepancy",
          instruction: "完工時間早於開工時間，請核實。",
        },
      ],
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /1 \/ 20/);
  assert.match(successHtml, /開完工時間有誤/);
  assert.match(successHtml, /請師傅修改/);
});

test("WorkerReturnNavigator & InlineReturnCallout render 4 UI states, progress counter, highlight class, and resubmit button gating", () => {
  const feedbackItems = MOCK_CASE_DETAIL_NEEDS_INFO.feedbackItems;

  // Loading state
  const loadingHtml = renderToStaticMarkup(
    React.createElement(WorkerReturnNavigator, {
      feedbackItems,
      isLoading: true,
      onJumpToItem: () => {},
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /aria-busy="true"/);

  // Empty state (all resolved)
  const emptyHtml = renderToStaticMarkup(
    React.createElement(WorkerReturnNavigator, {
      feedbackItems: feedbackItems.map((f) => ({ ...f, resolved: true })),
      onJumpToItem: () => {},
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /所有退回標註已完成處理/);

  // Error state
  const errorHtml = renderToStaticMarkup(
    React.createElement(WorkerReturnNavigator, {
      feedbackItems,
      error: new ApiV1Error(400, MOCK_UNRESOLVED_FEEDBACK_ERROR),
      onJumpToItem: () => {},
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /UNRESOLVED_FEEDBACK_ITEMS/);
  assert.match(errorHtml, /尚有退回標註項目未處理或未填寫補充說明。/);
  assert.match(errorHtml, /重試/);

  // Success state: 1/3 handled -> resubmit button disabled
  const partialHtml = renderToStaticMarkup(
    React.createElement(WorkerReturnNavigator, {
      feedbackItems,
      activeFeedbackId: feedbackItems[0].id,
      resolutionDrafts: {
        [feedbackItems[0].id]: {
          addressed: true,
          workerReply: "已修改完工時刻",
          fieldChanged: true,
        },
      },
      onJumpToItem: () => {},
      onResubmit: () => {},
    }),
  );
  assert.match(partialHtml, /data-ui-state="success"/);
  assert.match(partialHtml, /已處理 1 \/ 共 3 項/);
  assert.match(partialHtml, /disabled=""[^>]*data-return-resubmit="true"/);

  // Success state: 3/3 handled -> resubmit button enabled
  const readyHtml = renderToStaticMarkup(
    React.createElement(WorkerReturnNavigator, {
      feedbackItems,
      resolutionDrafts: {
        [feedbackItems[0].id]: {
          addressed: true,
          workerReply: "已修改完工時刻",
          fieldChanged: true,
        },
        [feedbackItems[1].id]: {
          addressed: true,
          workerReply: "已確認型號",
          fieldChanged: false,
        },
        [feedbackItems[2].id]: {
          addressed: true,
          workerReply: "",
          fieldChanged: true,
        },
      },
      onJumpToItem: () => {},
      onResubmit: () => {},
    }),
  );
  assert.match(readyHtml, /已處理 3 \/ 共 3 項/);
  assert.doesNotMatch(readyHtml, /disabled=""[^>]*data-return-resubmit="true"/);

  // InlineReturnCallout shows the office request and a direct acknowledgment
  const calloutHtml = renderToStaticMarkup(
    React.createElement(InlineReturnCallout, {
      item: feedbackItems[0],
      highlighted: true,
      draft: { addressed: false, workerReply: "", fieldChanged: false },
      onChangeReply: () => {},
      onToggleAddressed: () => {},
    }),
  );
  assert.match(calloutHtml, /return-anchor-highlighted/);
  assert.match(calloutHtml, /維修部要求/);
  assert.match(calloutHtml, /完工時間早於開工時間/);
  assert.doesNotMatch(calloutHtml, /標為已處理/);
  assert.match(calloutHtml, /資料正確？說明原因/);
});

test("Workspace.jsx integrates Loop 2 office drawer, worker navigator, inline callouts, and return anchors", async () => {
  const source = await readFile(
    new URL("../src/Workspace.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /OfficeReturnDrawer/);
  assert.match(source, /FieldReturnTriggerButton/);
  assert.match(source, /WorkerReturnNavigator/);
  assert.match(source, /InlineReturnCallout/);
  assert.match(source, /useReturnCaseV1Mutation/);
  assert.match(source, /useSubmitCaseV1Mutation/);
  assert.match(source, /data-return-anchor/);
});

test("return checks distinguish a changed list, a specific item and reverted values",async()=>{
  const {hasReturnedFieldChanged:changed}=await import("../lib/returned-field.ts");
  const before={items:[{id:"a",qty:2,model:"X"}],photos:[{id:"p",caption:"Front"}]};
  const after={items:[{id:"a",qty:"2",model:"Y"}],photos:[{id:"p",caption:"Back"}]};
  assert.ok(changed("items",null,after,before));
  assert.ok(changed("photos",null,after,before));
  assert.ok(changed("model","a",after,before));
  assert.equal(changed("qty","a",after,before),false);
  assert.equal(changed("model","a",before,before),false);
});
