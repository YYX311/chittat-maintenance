import type { ApiV1Transport } from "../../api/v1/client";
import type {
  AgreementStatsV1,
  CaseDetailV1,
  CodingTargetKind,
  ConfirmCaseV1Request,
  ConfirmCaseV1Response,
  CorrectionReasonCode,
  CorrectionTripleExportRowV1,
  CreateCaseV1Request,
  DatasetDatasheetV1,
  EpisodeExportRowV1,
  ErrorEnvelope,
  FeedbackItem,
  FieldKey,
  GenerateDocumentV1Request,
  GenerateDocumentV1Response,
  HandoverCodingV1Request,
  HandoverCodingV1Response,
  HumanTheme,
  InPlaceCorrection,
  MarkNotificationsReadV1Request,
  MarkNotificationsReadV1Response,
  NotificationsV1Response,
  Ocel2PayloadV1,
  PatchCaseV1Request,
  PatchCaseV1Response,
  PendingCorrectionV1,
  PriceCatalogItem,
  PushSubscriptionV1Request,
  PushSubscriptionV1Response,
  ResearchDatasetExportV1Response,
  ResearchDatasetKind,
  ResearchLaboratoryV1Response,
  ResearchOverviewV1Response,
  ResearchPhase,
  ResearchProcessMapV1Response,
  ResearchSnapshotRefreshV1Request,
  ResearchSnapshotRefreshV1Response,
  ResearchTelemetryV1Request,
  ResearchTelemetryV1Response,
  ReturnCaseV1Request,
  ReturnCaseV1Response,
  ReturnReasonCode,
  StaffNotificationItemV1,
  StaffRole,
  SubmitCaseV1Request,
  SubmitCaseV1Response,
  SyncBatchResultItemV1,
  SyncBatchV1Request,
  SyncBatchV1Response,
  SyncConflictDetailV1,
  SyncConflictingFieldV1,
  TelemetryEventName,
  UploadCaseAssetMimeType,
  UploadCaseAssetV1Response,
  WorkspaceCaseSummary,
  WorkspaceProject,
  WorkspaceResponse,
} from "../../api/v1/types";
import { validateReturnBatch } from "../../features/structured-return/returnCatalog";
import {
  computePendingCorrections,
  listForbiddenPatchFieldKeys,
  makeCorrectionKey,
} from "../../features/in-place-correction/permissionMatrix";
import { computeSha256Hex } from "../../sha256";

export type MockScenario = "success" | "empty" | "loading" | "error";

export const MOCK_PROJECTS: WorkspaceProject[] = [
  {
    id: "8e1c2f90-2222-4333-9444-555566667777",
    code: "KHW-2026",
    name: "嘉享灣年度冷氣保養",
    property: "嘉享灣",
    contractRef: "CT-MAINT-2026-09",
    coverage: "contract",
    coverageNotes: "包人工檢查，零件另議",
    brand: "Daikin",
    itemTerms: "30天月結",
    previousCodes: ["KHW-2025"],
    active: true,
  },
  {
    id: "7d2b4e10-3333-4444-8555-666677778888",
    code: "TKO-2026",
    name: "將軍澳中心空調保養",
    property: "將軍澳中心",
    contractRef: "CT-MAINT-2026-12",
    coverage: "expired",
    coverageNotes: "合約已屆滿，按次報價",
    brand: "Mitsubishi Electric",
    itemTerms: "14天付款",
    previousCodes: ["TKO-2025"],
    active: true,
  },
];

export const MOCK_PRICE_CATALOG: PriceCatalogItem[] = [
  {
    preset: 0,
    category: "inspect",
    titleZh: "檢查室內外機運作及制冷效能",
    titleEn: "Inspect indoor/outdoor unit operation and cooling",
    unit: "部",
    defaultUnitPrice: "450.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 3,
    category: "replace",
    titleZh: "更換冷凝水去水泵",
    titleEn: "Replace condensate drain pump",
    unit: "個",
    defaultUnitPrice: "1200.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 5,
    active: true,
  },
  {
    preset: 8,
    category: "clean",
    titleZh: "清洗室內機去水泵及水盤",
    titleEn: "Clean indoor pump and drain pan",
    unit: "部",
    defaultUnitPrice: "650.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 14,
    category: "other",
    titleZh: "其他自訂項目",
    titleEn: "Other custom work item",
    unit: "項",
    defaultUnitPrice: "0.00",
    allowWorkerCustomPrice: true,
    autoApproveMaxQty: 1,
    active: true,
  },
];

export const MOCK_OFFICE_CASES: WorkspaceCaseSummary[] = [
  {
    id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    entryNo: "CT-MNA-0128",
    serviceNo: "CT-MNA-0128",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: "worker",
    status: "submitted",
    serverVersion: 2,
    date: "2026-11-27",
    address: "嘉享灣",
    tower: "2座",
    floor: "18",
    flat: "B",
    customer: "嘉享灣物業服務處",
    technician: "楊師傅",
    itemSummary: "清洗室內機去水泵及水盤 × 2",
    itemCount: 1,
    photoCount: 2,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-27T01:20:00.000Z",
    ballState: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "待維修部覆核",
      stageEnteredAt: "2026-11-27T01:20:00.000Z",
      waitingMinutes: 310,
      nextActionCode: "reviewCase",
      nextActionLabel: "請維修部開啟覆核並確認或退回",
    },
  },
  {
    id: "4ab96e75-6828-4673-a4ed-3d074a77bfb7",
    entryNo: "CT-MNA-0127",
    serviceNo: "CT-MNA-0127",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: "worker",
    status: "submitted",
    serverVersion: 1,
    date: "2026-11-26",
    address: "將軍澳中心",
    tower: "5座",
    floor: "12",
    flat: "A",
    customer: "將軍澳中心管理處",
    technician: "李師傅",
    itemSummary: "更換冷凝水去水泵 × 1",
    itemCount: 1,
    photoCount: 3,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-26T18:30:00.000Z",
    ballState: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "待維修部覆核",
      stageEnteredAt: "2026-11-26T18:30:00.000Z",
      waitingMinutes: 720,
      nextActionCode: "reviewCase",
      nextActionLabel: "請維修部開啟覆核並確認或退回",
    },
  },
  {
    id: "5bc07f86-7939-4784-b5fe-4e185b88c0c8",
    entryNo: "CT-MNA-0125",
    serviceNo: "CT-MNA-0125",
    ref: "CT-MNA26-Q-S-041",
    invoiceRef: "CT-MNA26-I-S-041",
    rev: 1,
    source: "office",
    status: "revision",
    serverVersion: 4,
    date: "2026-11-26",
    address: "太古城",
    tower: "美菊閣",
    floor: "9",
    flat: "D",
    customer: "太古城物業管理",
    technician: "陳美玲",
    itemSummary: "檢查室內外機運作及制冷效能 × 3",
    itemCount: 1,
    photoCount: 1,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-27T04:00:00.000Z",
    ballState: {
      ballOwnerRole: "office",
      ballOwnerUserId: "a1b2c3d4-1111-4222-8333-444455556666",
      ballOwnerName: "陳美玲",
      stageLabel: "修改中 · 待重新確認",
      stageEnteredAt: "2026-11-27T04:00:00.000Z",
      waitingMinutes: 150,
      nextActionCode: "confirmOrReturn",
      nextActionLabel: "請完成修訂並重新確認",
    },
  },
  {
    id: "6cd18a97-8040-4895-96af-5f296c99d1d9",
    entryNo: "CT-MNA-0126",
    serviceNo: "CT-MNA-0126",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: "office",
    status: "draft",
    serverVersion: 1,
    date: "2026-11-27",
    address: "康怡花園",
    tower: "C座",
    floor: "6",
    flat: "C",
    customer: "康怡花園管業處",
    technician: "陳美玲",
    itemSummary: "清洗室內機去水泵及水盤 × 1",
    itemCount: 1,
    photoCount: 0,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-27T05:45:00.000Z",
    ballState: {
      ballOwnerRole: "office",
      ballOwnerUserId: "a1b2c3d4-1111-4222-8333-444455556666",
      ballOwnerName: "陳美玲",
      stageLabel: "維修部草稿填寫中",
      stageEnteredAt: "2026-11-27T05:45:00.000Z",
      waitingMinutes: 45,
      nextActionCode: "confirmOrReturn",
      nextActionLabel: "請補齊資料後確認出單",
    },
  },
  {
    id: "7de29ba8-9151-4906-87ba-6a307daae2ea",
    entryNo: "CT-MNA-0124",
    serviceNo: "CT-MNA-0124",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: "worker",
    status: "needsInfo",
    serverVersion: 3,
    date: "2026-11-25",
    address: "杏花邨",
    tower: "22座",
    floor: "14",
    flat: "F",
    customer: "杏花邨管理服務處",
    technician: "楊師傅",
    itemSummary: "更換冷凝水去水泵 × 2",
    itemCount: 1,
    photoCount: 1,
    unresolvedFeedbackCount: 2,
    updatedAt: "2026-11-26T22:00:00.000Z",
    ballState: {
      ballOwnerRole: "worker",
      ballOwnerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
      ballOwnerName: "楊師傅",
      stageLabel: "待師傅補交資料",
      stageEnteredAt: "2026-11-26T22:00:00.000Z",
      waitingMinutes: 510,
      nextActionCode: "fixReturnedFields",
      nextActionLabel: "請師傅補充退回欄位後重交",
    },
  },
  {
    id: "8ef30cb9-a262-4a17-98cb-7b418ebbf3fb",
    entryNo: "CT-MNA-0120",
    serviceNo: "CT-MNA-0120",
    ref: "CT-MNA26-Q-S-039",
    invoiceRef: "CT-MNA26-I-S-039",
    rev: 0,
    source: "worker",
    status: "issued",
    serverVersion: 6,
    date: "2026-11-24",
    address: "嘉享灣",
    tower: "1座",
    floor: "23",
    flat: "C",
    customer: "嘉享灣物業服務處",
    technician: "楊師傅",
    itemSummary: "清洗室內機去水泵及水盤 × 1",
    itemCount: 1,
    photoCount: 2,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-25T08:00:00.000Z",
    ballState: {
      ballOwnerRole: "none",
      ballOwnerUserId: null,
      ballOwnerName: null,
      stageLabel: "已完成單據簽發",
      stageEnteredAt: "2026-11-25T08:00:00.000Z",
      waitingMinutes: 0,
      nextActionCode: "none",
      nextActionLabel: "已完成單據簽發",
    },
  },
];

export const MOCK_OFFICE_WORKSPACE: WorkspaceResponse = {
  schemaVersion: 5,
  serverTime: "2026-11-27T06:30:00.000Z",
  staff: {
    userId: "a1b2c3d4-1111-4222-8333-444455556666",
    staffCode: "O001",
    name: "陳美玲",
    role: "office",
    canWork: false,
    unreadNotificationCount: 3,
  },
  summaryCounts: {
    submitted: 2,
    revision: 1,
    draft: 1,
    needsInfo: 1,
    approvedPendingIssue: 0,
  },
  cases: MOCK_OFFICE_CASES,
  projects: MOCK_PROJECTS,
  priceCatalog: MOCK_PRICE_CATALOG,
};

export const MOCK_WORKER_CASES: WorkspaceCaseSummary[] = [
  MOCK_OFFICE_CASES[4], // needsInfo for 楊師傅
  MOCK_OFFICE_CASES[0], // submitted for 楊師傅
  {
    id: "9fa41dc0-b373-4b28-a9dc-8c529fcc040c",
    entryNo: "CT-MNA-0129",
    serviceNo: "CT-MNA-0129",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: "worker",
    status: "editing",
    serverVersion: 0,
    date: "2026-11-27",
    address: "嘉享灣",
    tower: "3座",
    floor: "10",
    flat: "E",
    customer: "嘉享灣物業服務處",
    technician: "楊師傅",
    itemSummary: "檢查室內外機運作及制冷效能 × 1",
    itemCount: 1,
    photoCount: 0,
    unresolvedFeedbackCount: 0,
    updatedAt: "2026-11-27T06:15:00.000Z",
    ballState: {
      ballOwnerRole: "worker",
      ballOwnerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
      ballOwnerName: "楊師傅",
      stageLabel: "現場草稿填寫中",
      stageEnteredAt: "2026-11-27T06:15:00.000Z",
      waitingMinutes: 15,
      nextActionCode: "completeAndSubmit",
      nextActionLabel: "請完成現場記錄並提交維修部",
    },
  },
  MOCK_OFFICE_CASES[5], // issued for 楊師傅
];

export const MOCK_WORKER_WORKSPACE: WorkspaceResponse = {
  schemaVersion: 5,
  serverTime: "2026-11-27T06:30:00.000Z",
  staff: {
    userId: "f1e2d3c4-7777-4888-9999-000011112222",
    staffCode: "W001",
    name: "楊師傅",
    role: "worker",
    canWork: true,
    unreadNotificationCount: 1,
  },
  summaryCounts: {
    submitted: 1,
    revision: 0,
    draft: 0,
    needsInfo: 1,
    approvedPendingIssue: 0,
  },
  cases: MOCK_WORKER_CASES,
  projects: MOCK_PROJECTS,
  priceCatalog: [],
};

export const MOCK_EMPTY_OFFICE_WORKSPACE: WorkspaceResponse = {
  ...MOCK_OFFICE_WORKSPACE,
  summaryCounts: {
    submitted: 0,
    revision: 0,
    draft: 0,
    needsInfo: 0,
    approvedPendingIssue: 0,
  },
  cases: [],
};

export const MOCK_EMPTY_WORKER_WORKSPACE: WorkspaceResponse = {
  ...MOCK_WORKER_WORKSPACE,
  summaryCounts: {
    submitted: 0,
    revision: 0,
    draft: 0,
    needsInfo: 0,
    approvedPendingIssue: 0,
  },
  cases: [],
};

export const MOCK_ERROR_ENVELOPE: ErrorEnvelope = {
  errorCode: "SERVICE_UNAVAILABLE",
  message: "系統暫時繁忙，請稍後重試。",
  requestId: "req-mock-503-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_INVALID_RETURN_ITEMS_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_RETURN_ITEMS",
  message: "請至少標註一項具體退回欄位及說明。",
  requestId: "req-mock-400-return-0001",
  details: {
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [
      {
        fieldKey: "items",
        itemId: null,
        reason: "items must contain 1..20 valid structured return entries",
      },
    ],
  },
};

export const MOCK_UNRESOLVED_FEEDBACK_ERROR: ErrorEnvelope = {
  errorCode: "UNRESOLVED_FEEDBACK_ITEMS",
  message: "尚有退回標註項目未處理或未填寫補充說明。",
  requestId: "req-mock-400-submit-0001",
  details: {
    caseId: "7de29ba8-9151-4906-87ba-6a307daae2ea",
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [
      {
        fieldKey: "completedAt",
        itemId: null,
        reason: "unresolved feedback item requires resolution entry",
      },
    ],
  },
};

export const MOCK_VERSION_CONFLICT_ERROR: ErrorEnvelope = {
  errorCode: "VERSION_CONFLICT",
  message: "案件已被其他人員更新，請刷新後重試。",
  requestId: "req-mock-409-version-0001",
  details: {
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    expectedServerVersion: 1,
    currentServerVersion: 2,
    invalidFields: [],
  },
};

export const MOCK_FIELD_READONLY_ERROR: ErrorEnvelope = {
  errorCode: "FIELD_READONLY_FOR_ROLE",
  message: "此欄位屬於現場憑證或商務專屬欄位，您目前角色不可直接修改。",
  requestId: "req-mock-403-readonly-0001",
  details: {
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    expectedServerVersion: null,
    currentServerVersion: 2,
    invalidFields: [
      {
        fieldKey: "startedAt",
        itemId: null,
        reason: "L0 worker fact is read-only for office/manager roles",
      },
    ],
  },
};

export const MOCK_MISSING_CONFIRMATION_FIELDS_ERROR: ErrorEnvelope = {
  errorCode: "MISSING_CONFIRMATION_FIELDS",
  message: "確認前請填妥有效 Project Code、定價及客戶資料。",
  requestId: "req-mock-400-confirm-0001",
  details: {
    caseId: "b2c3d4e5-0003-4222-8333-444455556666",
    expectedServerVersion: null,
    currentServerVersion: 2,
    invalidFields: [
      {
        fieldKey: "projectCode",
        itemId: null,
        reason: "projectCode is required before confirmation",
      },
    ],
  },
};

export const MOCK_REMARK_OVERFLOWS_ERROR: ErrorEnvelope = {
  errorCode: "REMARK_OVERFLOWS_SINGLE_PAGE",
  message: "備註內容過長無法排入單頁 PDF，請精簡文字後重試。",
  requestId: "req-mock-400-remark-overflow-0001",
  details: {
    caseId: "a1b2c3d4-0003-4111-8222-333344445555",
    expectedServerVersion: null,
    currentServerVersion: 6,
    invalidFields: [
      {
        fieldKey: "remark",
        itemId: null,
        reason: "remark exceeds single-page PDF layout constraint",
      },
    ],
  },
};

export const MOCK_DOCUMENT_FORBIDDEN_ERROR: ErrorEnvelope = {
  errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
  message: "任務尚未確認或您無權生成此類單據。",
  requestId: "req-mock-403-document-0001",
  details: {
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    expectedServerVersion: null,
    currentServerVersion: 2,
    invalidFields: [],
  },
};

export const MOCK_REVISION_NOT_FOUND_ERROR: ErrorEnvelope = {
  errorCode: "REVISION_NOT_FOUND",
  message: "找不到指定的歷史單據版本。",
  requestId: "req-mock-404-revision-0001",
  details: {
    caseId: "a1b2c3d4-0003-4111-8222-333344445555",
    expectedServerVersion: null,
    currentServerVersion: 6,
    invalidFields: [],
  },
};

export const MOCK_INCOMPLETE_ITEM_PRICES_ERROR: ErrorEnvelope = {
  errorCode: "INCOMPLETE_ITEM_PRICES",
  message: "請為全部工作明細填寫核准單價，調整單價時必須填寫原因。",
  requestId: "req-mock-400-quote-prices-0001",
  details: {
    caseId: "7a91b200-4444-4555-8666-777788889999",
    expectedServerVersion: null,
    currentServerVersion: 3,
    invalidFields: [
      {
        fieldKey: "price",
        itemId: "item-custom-01",
        reason: "all items require valid approvedPrice and adjusted requires approvalNote",
      },
    ],
  },
};

export const MOCK_MANAGER_WORKSPACE: WorkspaceResponse = {
  ...MOCK_OFFICE_WORKSPACE,
  staff: {
    userId: "b0b1c2d3-9999-4111-8222-333344445555",
    staffCode: "M001",
    name: "林志強",
    role: "manager",
    canWork: false,
    unreadNotificationCount: 1,
  },
};

export const MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3 = {
  date: "2026-11-27",
  address: "嘉享灣",
  tower: "2座",
  floor: "18",
  flat: "B",
  customerType: "property",
  customer: "嘉享灣管理處",
  contact: "張主任",
  occupant: "陳先生",
  phone: "+85223456789",
  brand: "Daikin",
  material: "去水喉清潔劑 1 支",
  notes: "室內機水盤塞咗，已拆洗水泵試水正常",
  startedAt: "2026-11-27T09:05",
  completedAt: "2026-11-27T09:50",
  serviceRemark1: "現場測試去水暢順",
  serviceRemark2: "",
  serviceRemark3: "",
  items: [
    {
      id: "item-01",
      preset: 8,
      description: "清洗室內機去水泵及水盤",
      model: "",
      brand: "Daikin",
      unit: "部",
      reference: "",
      qty: 2,
    },
  ],
};

export const MOCK_CASE_DETAIL_OFFICE: CaseDetailV1 = {
  id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  entryNo: "CT-MNA-0128",
  serviceNo: "CT-MNA-0128",
  ref: "CT-MNA26-Q-S-042",
  invoiceRef: "CT-MNA26-I-S-042",
  rev: 0,
  source: "worker",
  status: "submitted",
  serverVersion: 2,
  imported: false,
  owner: "w001@staff.invalid",
  ownerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
  technician: "楊師傅",
  createdById: "f1e2d3c4-7777-4888-9999-000011112222",
  createdByName: "楊師傅",
  lastEditedById: "a1b2c3d4-1111-4222-8333-444455556666",
  lastEditedByName: "陳美玲",
  lastConfirmedById: null,
  lastConfirmedByName: null,
  createdAt: "2026-11-27T01:00:00.000Z",
  updatedAt: "2026-11-27T01:20:00.000Z",
  submittedAt: "2026-11-27T01:20:00.000Z",
  approvedAt: null,
  issuedAt: null,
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
  projectId: "8e1c2f90-2222-4333-9444-555566667777",
  projectCode: "KHW-2026",
  projectName: "嘉享灣年度冷氣保養",
  contractRef: "CT-MAINT-2026-09",
  brand: "Daikin",
  coverage: "expired",
  coverageNotes: "保養已屆滿，按單次工程收費",
  material: "去水喉清潔劑 1 支",
  notes: "室內機水盤淤塞，已拆洗水泵及試水正常。",
  startedAt: "2026-11-27T09:05",
  completedAt: "2026-11-27T09:50",
  timeConfirmed: {
    startedAt: true,
    completedAt: true,
  },
  serviceRemark1: "現場測試去水暢順",
  serviceRemark2: "",
  serviceRemark3: "",
  remark: "付款期：發票日起 30 天內",
  remarkTemplate: "standard-30d",
  paymentTerms: "30 Days",
  invoiceDate: "2026-11-27",
  discountAmount: "0.00",
  chargeAmount: "1300.00",
  priceDrafts: {},
  ledger: [],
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
      price: "650.00",
    },
  ],
  photos: [
    {
      id: "photo-01",
      assetKey: "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
      sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      name: "indoor_plate.jpg",
      caption: "室內機銘牌及清洗後水盤",
      url: "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
      capturedAt: "2026-11-27T01:12:00.000Z",
    },
  ],
  feedbackItems: [],
  inPlaceCorrections: [
    {
      id: "c7a12345-8888-4999-a000-111122223333",
      fieldKey: "model",
      itemId: "item-01",
      workerOriginalValue: "",
      officeFinalValue: "FXAQ25PVE",
      reasonCode: "inferredFromPhoto",
      correctedByName: "陳美玲",
      correctedAt: "2026-11-27T03:10:00.000Z",
    },
  ],
  ballState: {
    ballOwnerRole: "office",
    ballOwnerUserId: null,
    ballOwnerName: "維修部",
    stageLabel: "待維修部覆核",
    stageEnteredAt: "2026-11-27T01:20:00.000Z",
    waitingMinutes: 310,
    nextActionCode: "reviewCase",
    nextActionLabel: "請維修部開啟覆核並確認或退回",
  },
  versionMeta: {
    serviceRevisions: [
      {
        rev: 0,
        at: "2026-11-27T01:20:00.000Z",
        assetUrl: null,
      },
    ],
    confirmationRevisions: [],
    issuedDocuments: [],
  },
};

export const MOCK_CASE_DETAIL_NEEDS_INFO: CaseDetailV1 = {
  id: "7de29ba8-9151-4906-87ba-6a307daae2ea",
  entryNo: "CT-MNA-0124",
  serviceNo: "CT-MNA-0124",
  ref: "",
  invoiceRef: "",
  rev: 0,
  source: "worker",
  status: "needsInfo",
  serverVersion: 3,
  imported: false,
  owner: "w001@staff.invalid",
  ownerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
  technician: "楊師傅",
  createdById: "f1e2d3c4-7777-4888-9999-000011112222",
  createdByName: "楊師傅",
  lastEditedById: "a1b2c3d4-1111-4222-8333-444455556666",
  lastEditedByName: "陳美玲",
  lastConfirmedById: null,
  lastConfirmedByName: null,
  createdAt: "2026-11-25T08:30:00.000Z",
  updatedAt: "2026-11-26T22:00:00.000Z",
  submittedAt: "2026-11-25T10:15:00.000Z",
  approvedAt: null,
  issuedAt: null,
  date: "2026-11-25",
  customerType: "property",
  address: "杏花邨",
  tower: "22座",
  floor: "14",
  flat: "F",
  customer: "杏花邨管理服務處",
  contact: "林主任",
  occupant: "黃太太",
  phone: "+85225678901",
  projectId: null,
  projectCode: "",
  projectName: "",
  contractRef: "",
  brand: "Daikin",
  coverage: "unknown",
  coverageNotes: "",
  material: "冷凝水去水泵 2 個",
  notes: "客廳及主人房室內機去水泵故障，已更換並試水。",
  startedAt: "2026-11-25T10:30",
  completedAt: "2026-11-25T09:45",
  timeConfirmed: {
    startedAt: true,
    completedAt: true,
  },
  serviceRemark1: "已現場測試去水正常",
  serviceRemark2: "",
  serviceRemark3: "",
  remark: "",
  remarkTemplate: "",
  paymentTerms: "",
  invoiceDate: "",
  discountAmount: null,
  chargeAmount: null,
  priceDrafts: null,
  ledger: [],
  items: [
    {
      id: "item-01",
      preset: 3,
      description: "更換冷凝水去水泵",
      model: "FXAQ20PV",
      brand: "Daikin",
      unit: "個",
      reference: "",
      qty: 2,
      price: null,
    },
  ],
  photos: [
    {
      id: "photo-01",
      assetKey: "cases/7de29ba8-9151-4906-87ba-6a307daae2ea/plate01.jpg",
      sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      name: "outdoor_nameplate.jpg",
      caption: "室外機銘牌相片",
      url: "/api/assets/cases%2F7de29ba8-9151-4906-87ba-6a307daae2ea%2Fplate01.jpg",
      capturedAt: "2026-11-25T10:40:00.000Z",
    },
  ],
  feedbackItems: [
    {
      id: "d1111111-2222-4333-8444-555566667777",
      submissionRound: 1,
      fieldKey: "completedAt",
      itemId: null,
      photoId: null,
      reasonCode: "timeDiscrepancy",
      instruction: "完工時間早於開工時間，請核實現場實際完工時刻。",
      createdByName: "陳美玲",
      createdAt: "2026-11-26T22:00:00.000Z",
      addressed: false,
      workerReply: "",
      resolved: false,
      resolvedAt: null,
    },
    {
      id: "d2222222-2222-4333-8444-555566667777",
      submissionRound: 1,
      fieldKey: "model",
      itemId: "item-01",
      photoId: null,
      reasonCode: "equipmentMismatch",
      instruction: "銘牌顯示應為 FXAQ25PVE，請核對該工作項目的設備型號。",
      createdByName: "陳美玲",
      createdAt: "2026-11-26T22:00:00.000Z",
      addressed: false,
      workerReply: "",
      resolved: false,
      resolvedAt: null,
    },
    {
      id: "d3333333-2222-4333-8444-555566667777",
      submissionRound: 1,
      fieldKey: "photos",
      itemId: null,
      photoId: "photo-01",
      reasonCode: "blurryPhoto",
      instruction: "室外機銘牌相片反光看不清型號，請補拍一張清晰近照。",
      createdByName: "陳美玲",
      createdAt: "2026-11-26T22:00:00.000Z",
      addressed: false,
      workerReply: "",
      resolved: false,
      resolvedAt: null,
    },
  ],
  inPlaceCorrections: [],
  ballState: {
    ballOwnerRole: "worker",
    ballOwnerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
    ballOwnerName: "楊師傅",
    stageLabel: "待師傅補充資料（3 項）",
    stageEnteredAt: "2026-11-26T22:00:00.000Z",
    waitingMinutes: 510,
    nextActionCode: "fixReturnedFields",
    nextActionLabel: "請按標註修改 3 個欄位並重新提交",
  },
  versionMeta: {
    serviceRevisions: [
      {
        rev: 0,
        at: "2026-11-25T10:15:00.000Z",
        assetUrl: null,
      },
    ],
    confirmationRevisions: [],
    issuedDocuments: [],
  },
};

export const MOCK_CASE_DETAIL_APPROVED: CaseDetailV1 = {
  ...MOCK_CASE_DETAIL_OFFICE,
  id: "a1b2c3d4-0003-4111-8222-333344445555",
  status: "approved",
  serverVersion: 6,
  ref: "CT-MNA26-Q-S-042",
  invoiceRef: "CT-MNA26-I-S-042",
  rev: 0,
  lastConfirmedById: "a1b2c3d4-1111-4222-8333-444455556666",
  lastConfirmedByName: "陳美玲",
  approvedAt: "2026-11-27T03:10:00.000Z",
  updatedAt: "2026-11-27T03:10:00.000Z",
  issuedAt: null,
  inPlaceCorrections: [
    {
      id: "c7a12345-8888-4999-a000-111122223333",
      fieldKey: "model",
      itemId: "item-01",
      workerOriginalValue: "",
      officeFinalValue: "FXAQ25PVE",
      reasonCode: "inferredFromPhoto",
      correctedByName: "陳美玲",
      correctedAt: "2026-11-27T03:10:00.000Z",
    },
    {
      id: "c7a12345-8888-4999-a000-111122224444",
      fieldKey: "customer",
      itemId: null,
      workerOriginalValue: "嘉享灣管理處",
      officeFinalValue: "嘉享灣物業服務處",
      reasonCode: "customerMasterAligned",
      correctedByName: "陳美玲",
      correctedAt: "2026-11-27T03:10:00.000Z",
    },
  ],
  ballState: {
    ballOwnerRole: "office",
    ballOwnerUserId: "a1b2c3d4-1111-4222-8333-444455556666",
    ballOwnerName: "陳美玲",
    stageLabel: "已確認 · 待簽發單據",
    stageEnteredAt: "2026-11-27T03:10:00.000Z",
    waitingMinutes: 15,
    nextActionCode: "issueDocuments",
    nextActionLabel: "請生成正式報價單或發票 PDF",
  },
  versionMeta: {
    serviceRevisions: [
      {
        rev: 0,
        at: "2026-11-27T01:20:00.000Z",
        assetUrl: null,
      },
    ],
    confirmationRevisions: [
      {
        rev: 0,
        at: "2026-11-27T03:10:00.000Z",
        confirmedByName: "陳美玲",
      },
    ],
    issuedDocuments: [],
  },
};

export const MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS: CaseDetailV1 = {
  ...MOCK_CASE_DETAIL_APPROVED,
  id: "a1b2c3d4-0003-4111-8222-333344446666",
  inPlaceCorrections: [],
};

export const MOCK_CASE_DETAIL_ISSUED: CaseDetailV1 = {
  ...MOCK_CASE_DETAIL_APPROVED,
  id: "8ef30cb9-a262-4a17-98cb-7b418ebbf3fb",
  entryNo: "CT-MNA-0120",
  serviceNo: "CT-MNA-0120",
  ref: "CT-MNA26-Q-S-039",
  invoiceRef: "CT-MNA26-I-S-039",
  status: "issued",
  serverVersion: 7,
  issuedAt: "2026-11-27T03:25:00.000Z",
  updatedAt: "2026-11-27T03:25:00.000Z",
  ballState: {
    ballOwnerRole: "none",
    ballOwnerUserId: null,
    ballOwnerName: null,
    stageLabel: "已簽發單據 · 流程完成",
    stageEnteredAt: "2026-11-27T03:25:00.000Z",
    waitingMinutes: 0,
    nextActionCode: "none",
    nextActionLabel: "已完成單據簽發",
  },
  versionMeta: {
    serviceRevisions: [
      {
        rev: 0,
        at: "2026-11-27T01:20:00.000Z",
        assetUrl: "/api/assets/documents%2F8ef30cb9-a262-4a17-98cb-7b418ebbf3fb%2Fservice-r0.pdf",
      },
    ],
    confirmationRevisions: [
      {
        rev: 0,
        at: "2026-11-27T03:10:00.000Z",
        confirmedByName: "陳美玲",
      },
    ],
    issuedDocuments: [
      {
        kind: "quotation",
        rev: 0,
        fileName: "CT-MNA26-Q-S-039.pdf",
        assetUrl: "/api/assets/documents%2F8ef30cb9-a262-4a17-98cb-7b418ebbf3fb%2Fquotation-r0.pdf",
        generatedAt: "2026-11-27T03:20:00.000Z",
      },
      {
        kind: "invoice",
        rev: 0,
        fileName: "CT-MNA26-I-S-039.pdf",
        assetUrl: "/api/assets/documents%2F8ef30cb9-a262-4a17-98cb-7b418ebbf3fb%2Finvoice-r0.pdf",
        generatedAt: "2026-11-27T03:25:00.000Z",
      },
    ],
  },
};

export const MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM: CaseDetailV1 = {
  ...MOCK_CASE_DETAIL_OFFICE,
  id: "b2c3d4e5-0003-4222-8333-444455556666",
  projectId: null,
  projectCode: "",
  projectName: "",
  items: MOCK_CASE_DETAIL_OFFICE.items.map((item) => ({
    ...item,
    price: null,
  })),
};

export function createMockCaseDetailFromRequest(
  req: CreateCaseV1Request,
  role: "worker" | "office" = "worker",
): CaseDetailV1 {
  const now = "2026-11-27T06:35:00.000Z";
  const isWorker = role === "worker";
  return {
    id: req.clientId,
    entryNo: "CT-MNA-0130",
    serviceNo: "CT-MNA-0130",
    ref: "",
    invoiceRef: "",
    rev: 0,
    source: isWorker ? "worker" : "office",
    status: isWorker ? "editing" : "draft",
    serverVersion: 0,
    imported: false,
    owner: isWorker ? "w001@staff.invalid" : "o001@staff.invalid",
    ownerUserId: isWorker
      ? "f1e2d3c4-7777-4888-9999-000011112222"
      : "a1b2c3d4-1111-4222-8333-444455556666",
    technician: isWorker ? "楊師傅" : "陳美玲",
    createdById: isWorker
      ? "f1e2d3c4-7777-4888-9999-000011112222"
      : "a1b2c3d4-1111-4222-8333-444455556666",
    createdByName: isWorker ? "楊師傅" : "陳美玲",
    lastEditedById: null,
    lastEditedByName: null,
    lastConfirmedById: null,
    lastConfirmedByName: null,
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    approvedAt: null,
    issuedAt: null,
    date: req.date,
    customerType: req.customerType,
    address: req.address ?? "",
    tower: req.tower ?? "",
    floor: req.floor ?? "",
    flat: req.flat ?? "",
    customer: req.customer ?? "",
    contact: req.contact ?? "",
    occupant: req.occupant ?? "",
    phone: req.phone ?? "",
    projectId: isWorker ? null : (req.projectId ?? null),
    projectCode: isWorker ? "" : (req.projectCode ?? ""),
    projectName: "",
    contractRef: "",
    brand: "",
    coverage: "unknown",
    coverageNotes: "",
    material: "",
    notes: "",
    startedAt: "",
    completedAt: "",
    timeConfirmed: {
      startedAt: false,
      completedAt: false,
    },
    serviceRemark1: "",
    serviceRemark2: "",
    serviceRemark3: "",
    remark: "",
    remarkTemplate: "",
    paymentTerms: "",
    invoiceDate: "",
    discountAmount: null,
    chargeAmount: null,
    priceDrafts: null,
    ledger: [],
    items: [],
    photos: [],
    feedbackItems: [],
    inPlaceCorrections: [],
    ballState: isWorker
      ? {
          ballOwnerRole: "worker",
          ballOwnerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
          ballOwnerName: "楊師傅",
          stageLabel: "現場草稿填寫中",
          stageEnteredAt: now,
          waitingMinutes: 0,
          nextActionCode: "completeAndSubmit",
          nextActionLabel: "請完成現場記錄並提交維修部",
        }
      : {
          ballOwnerRole: "office",
          ballOwnerUserId: "a1b2c3d4-1111-4222-8333-444455556666",
          ballOwnerName: "陳美玲",
          stageLabel: "維修部草稿填寫中",
          stageEnteredAt: now,
          waitingMinutes: 0,
          nextActionCode: "confirmOrReturn",
          nextActionLabel: "請補齊資料後確認出單",
        },
    versionMeta: {
      serviceRevisions: [],
      confirmationRevisions: [],
      issuedDocuments: [],
    },
  };
}

export interface MockTransportConfig {
  role?: StaffRole;
  scenario?: MockScenario;
  unauthorized?: boolean;
  researchAdmin?: boolean;
  telemetryBudgetRemaining?: number;
  telemetryPhase?: ResearchPhase;
  laboratorySnapshotStatus?: "ready" | "pendingBatch";
  shadowModelMode?: "shadowOnly" | "mrtArm";
  refreshAlreadyInProgress?: boolean;
  etag?: string;
  errorStatus?: number;
  errorEnvelope?: ErrorEnvelope;
  loadingDelayMs?: number;
  onRequest?: (path: string, init?: RequestInit) => void;
}

function cloneCaseDetail(detail: CaseDetailV1): CaseDetailV1 {
  return JSON.parse(JSON.stringify(detail)) as CaseDetailV1;
}

function makeMockFeedbackUuid(index: number): string {
  const hex = String(index + 1).padStart(4, "0");
  return `e000${hex}-2222-4333-8444-555566667777`;
}

function makeMockCorrectionUuid(index: number): string {
  const hex = String(index + 1).padStart(4, "0");
  return `c000${hex}-8888-4999-a000-111122223333`;
}

export const MOCK_CASE_DETAIL_WORKER_DRAFT: CaseDetailV1 = {
  ...MOCK_CASE_DETAIL_OFFICE,
  id: "40000001-1111-4222-8333-444455556666",
  entryNo: "CT-MNA-0141",
  serviceNo: "CT-MNA-0141",
  ref: "",
  invoiceRef: "",
  status: "editing",
  serverVersion: 1,
  coverage: "unknown",
  coverageNotes: "",
  discountAmount: null,
  chargeAmount: null,
  priceDrafts: null,
  items: [
    {
      id: "item-std-01",
      preset: 8,
      description: "清洗室內機去水泵及水盤",
      model: "FXAQ25PVE",
      brand: "Daikin",
      unit: "部",
      reference: "",
      qty: 2,
      price: null,
    },
  ],
  ballState: {
    ballOwnerRole: "worker",
    ballOwnerUserId: "f1e2d3c4-7777-4888-9999-000011112222",
    ballOwnerName: "楊師傅",
    stageLabel: "現場草稿填寫中",
    stageEnteredAt: "2026-11-27T06:10:00.000Z",
    waitingMinutes: 20,
    nextActionCode: "completeAndSubmit",
    nextActionLabel: "請完成現場記錄並提交維修部",
  },
};

export function createMockV1Transport(
  config: MockTransportConfig = {},
): ApiV1Transport {
  const defaultRole: StaffRole = config.role ?? "office";
  const scenario = config.scenario ?? "success";
  const etag = config.etag ?? `W/"ws-${defaultRole}-12-48-2026-11-27T06:30:00.000Z"`;
  const errorStatus = config.errorStatus ?? 503;
  const errorEnvelope = config.errorEnvelope ?? MOCK_ERROR_ENVELOPE;
  const createdCases = new Map<string, CaseDetailV1>([
    [MOCK_CASE_DETAIL_OFFICE.id, cloneCaseDetail(MOCK_CASE_DETAIL_OFFICE)],
    [MOCK_CASE_DETAIL_NEEDS_INFO.id, cloneCaseDetail(MOCK_CASE_DETAIL_NEEDS_INFO)],
    [MOCK_CASE_DETAIL_WORKER_DRAFT.id, cloneCaseDetail(MOCK_CASE_DETAIL_WORKER_DRAFT)],
    [MOCK_CASE_DETAIL_APPROVED.id, cloneCaseDetail(MOCK_CASE_DETAIL_APPROVED)],
    [
      MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS.id,
      cloneCaseDetail(MOCK_CASE_DETAIL_APPROVED_NO_CORRECTIONS),
    ],
    [MOCK_CASE_DETAIL_ISSUED.id, cloneCaseDetail(MOCK_CASE_DETAIL_ISSUED)],
    [
      MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM.id,
      cloneCaseDetail(MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM),
    ],
  ]);
  const workerSnapshots = new Map<string, typeof MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3>([
    [
      MOCK_CASE_DETAIL_OFFICE.id,
      JSON.parse(JSON.stringify(MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3)),
    ],
    [
      MOCK_CASE_DETAIL_INCOMPLETE_CONFIRM.id,
      JSON.parse(JSON.stringify(MOCK_WORKER_SERVICE_SNAPSHOT_LOOP3)),
    ],
  ]);
  const storedReasonMaps = new Map<string, Record<string, CorrectionReasonCode>>();
  const idempotencyResponses = new Map<string, { status: number; body: string }>();
  const uploadedAssetsByCaseSha = new Map<string, UploadCaseAssetV1Response>();
  const processedSyncOperations = new Map<string, SyncBatchResultItemV1>();
  const recordedTelemetryIds = new Set<string>();
  let telemetryBudgetLeft = config.telemetryBudgetRemaining ?? 2000;
  const telemetryPhase: ResearchPhase = config.telemetryPhase ?? "mrt";
  const codingTargets = new Map<string, DoubleBlindCodingSample>(
    MOCK_CODING_SAMPLES.map((sample) => [sample.targetId, { ...sample }]),
  );
  const codingSubmissions = new Map<
    string,
    {
      humanTheme: HumanTheme;
      aiTheme: HumanTheme | null;
      aiQuoteVerified: boolean | null;
    }
  >();
  const pushSubscriptionsByRole = new Map<
    StaffRole,
    {
      subscriptionId: string;
      endpoint: string;
      p256dhKey: string;
      authKey: string;
      platform: PushSubscriptionV1Request["platform"];
      isStandalonePwa: boolean;
      dailyDigestEnabled: boolean;
      active: boolean;
    }
  >();
  const notificationsByRole = new Map<StaffRole, StaffNotificationItemV1[]>([
    [
      "worker",
      MOCK_WORKER_NOTIFICATIONS.map((item) => ({ ...item })),
    ],
    [
      "office",
      MOCK_OFFICE_NOTIFICATIONS.map((item) => ({ ...item })),
    ],
    [
      "manager",
      MOCK_OFFICE_NOTIFICATIONS.map((item) => ({ ...item })),
    ],
  ]);

  return async (path: string, init?: RequestInit): Promise<Response> => {
    config.onRequest?.(path, init);

    if (scenario === "loading") {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, config.loadingDelayMs ?? 30_000);
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    }

    if (scenario === "error") {
      return new Response(JSON.stringify(errorEnvelope), {
        status: errorStatus,
        headers: { "Content-Type": "application/json" },
      });
    }

    const url = new URL(path, "https://maintenance.chittat.hk");
    const method = (init?.method ?? "GET").toUpperCase();
    const requestHeaders = new Headers(init?.headers);
    const headerRole = requestHeaders.get("X-Workspace-Role");
    const role: StaffRole =
      headerRole === "worker" || headerRole === "office" || headerRole === "manager"
        ? headerRole
        : defaultRole;

    if (url.pathname === "/api/v1/workspace" && method === "GET") {
      const ifNoneMatch = requestHeaders.get("If-None-Match");
      if (ifNoneMatch && ifNoneMatch === etag) {
        return new Response(null, {
          status: 304,
          headers: {
            ETag: etag,
            "Cache-Control": "private, no-cache",
          },
        });
      }

      const base =
        scenario === "empty"
          ? role === "worker"
            ? MOCK_EMPTY_WORKER_WORKSPACE
            : MOCK_EMPTY_OFFICE_WORKSPACE
          : role === "worker"
            ? MOCK_WORKER_WORKSPACE
            : role === "manager"
              ? MOCK_MANAGER_WORKSPACE
              : MOCK_OFFICE_WORKSPACE;

      const statusFilter = url.searchParams.get("statusFilter");
      const filteredCases =
        statusFilter && statusFilter !== "all"
          ? base.cases.filter((c) => c.status === statusFilter)
          : base.cases;

      const body: WorkspaceResponse = {
        ...base,
        cases: filteredCases,
      };

      return new Response(JSON.stringify(body), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ETag: etag,
          "Cache-Control": "private, no-cache",
        },
      });
    }

    if (url.pathname === "/api/v1/cases" && method === "POST") {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as CreateCaseV1Request;
      const existing = createdCases.get(parsed.clientId);
      const detail =
        existing ??
        createMockCaseDetailFromRequest(
          parsed,
          role === "worker" ? "worker" : "office",
        );
      createdCases.set(detail.id, detail);
      return new Response(JSON.stringify(detail), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const returnMatch = url.pathname.match(/^\/api\/v1\/cases\/([^/]+)\/return$/);
    if (returnMatch && method === "POST") {
      const caseId = decodeURIComponent(returnMatch[1]);
      const idempotencyKey = requestHeaders.get("X-Idempotency-Key");
      if (idempotencyKey && idempotencyResponses.has(`return:${caseId}:${idempotencyKey}`)) {
        const cached = idempotencyResponses.get(`return:${caseId}:${idempotencyKey}`)!;
        return new Response(cached.body, {
          status: cached.status,
          headers: { "Content-Type": "application/json" },
        });
      }

      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-return",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (role === "worker" || !["submitted", "draft"].includes(found.status)) {
        const forbidden: ErrorEnvelope = {
          errorCode: "FORBIDDEN_ROLE_OR_STATUS",
          message: "目前任務狀態不允許執行退回操作。",
          requestId: "req-mock-403-return",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as ReturnCaseV1Request;
      if (parsed.serverVersion !== found.serverVersion) {
        const conflict: ErrorEnvelope = {
          errorCode: "VERSION_CONFLICT",
          message: "案件已被其他人員更新，請刷新後重試。",
          requestId: "req-mock-409-return",
          details: {
            caseId,
            expectedServerVersion: parsed.serverVersion,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(conflict), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      const batchCheck = validateReturnBatch(parsed.items ?? [], {
        validItemIds: found.items.map((item) => item.id),
        validPhotoIds: found.photos.map((photo) => photo.id),
      });
      if (!batchCheck.valid) {
        const invalid: ErrorEnvelope = {
          errorCode: "INVALID_RETURN_ITEMS",
          message: "請至少標註一項具體退回欄位及說明。",
          requestId: "req-mock-400-return",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: batchCheck.issues.map((issue) => ({
              fieldKey: issue.field,
              itemId: null,
              reason: issue.message,
            })),
          },
        };
        return new Response(JSON.stringify(invalid), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const now = "2026-11-27T07:05:00.000Z";
      const nextRound = Math.max(1, found.versionMeta.serviceRevisions.length);
      const nextVersion = found.serverVersion + 1;
      const newFeedbackItems: FeedbackItem[] = parsed.items.map((item, idx) => ({
        id: makeMockFeedbackUuid(found.feedbackItems.length + idx),
        submissionRound: nextRound,
        fieldKey: item.fieldKey,
        itemId: item.itemId,
        photoId: item.photoId,
        reasonCode: item.reasonCode,
        instruction: item.instruction.trim(),
        createdByName: "陳美玲",
        createdAt: now,
        addressed: false,
        workerReply: "",
        resolved: false,
        resolvedAt: null,
      }));

      const nextFeedbackItems = [...found.feedbackItems, ...newFeedbackItems];
      const unresolvedCount = nextFeedbackItems.filter((f) => !f.resolved).length;
      const nextBallState = {
        ballOwnerRole: "worker" as const,
        ballOwnerUserId: found.ownerUserId,
        ballOwnerName: found.technician,
        stageLabel: `待師傅補充資料（${unresolvedCount} 項）`,
        stageEnteredAt: now,
        waitingMinutes: 0,
        nextActionCode: "fixReturnedFields" as const,
        nextActionLabel: `請按標註修改 ${unresolvedCount} 個欄位並重新提交`,
      };

      const updatedCase: CaseDetailV1 = {
        ...found,
        status: "needsInfo",
        serverVersion: nextVersion,
        updatedAt: now,
        feedbackItems: nextFeedbackItems,
        ballState: nextBallState,
      };
      createdCases.set(caseId, updatedCase);

      const responseBody: ReturnCaseV1Response = {
        caseId: updatedCase.id,
        serviceNo: updatedCase.serviceNo,
        status: "needsInfo",
        serverVersion: nextVersion,
        updatedAt: now,
        ballState: nextBallState,
        feedbackItems: newFeedbackItems,
        notificationQueued: true,
      };
      const serialized = JSON.stringify(responseBody);
      if (idempotencyKey) {
        idempotencyResponses.set(`return:${caseId}:${idempotencyKey}`, {
          status: 200,
          body: serialized,
        });
      }
      return new Response(serialized, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const submitMatch = url.pathname.match(/^\/api\/v1\/cases\/([^/]+)\/submit$/);
    if (submitMatch && method === "POST") {
      const caseId = decodeURIComponent(submitMatch[1]);
      const idempotencyKey = requestHeaders.get("X-Idempotency-Key");
      if (idempotencyKey && idempotencyResponses.has(`submit:${caseId}:${idempotencyKey}`)) {
        const cached = idempotencyResponses.get(`submit:${caseId}:${idempotencyKey}`)!;
        return new Response(cached.body, {
          status: cached.status,
          headers: { "Content-Type": "application/json" },
        });
      }

      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-submit",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (role !== "worker" || !["editing", "needsInfo"].includes(found.status)) {
        const forbidden: ErrorEnvelope = {
          errorCode: "FORBIDDEN_ROLE_OR_STATUS",
          message: "只有負責該單的維修師傅可在草稿或退回狀態提交。",
          requestId: "req-mock-403-submit",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as SubmitCaseV1Request;
      if (parsed.serverVersion !== found.serverVersion) {
        const conflict: ErrorEnvelope = {
          errorCode: "VERSION_CONFLICT",
          message: "案件已被更新，請刷新後重試。",
          requestId: "req-mock-409-submit",
          details: {
            caseId,
            expectedServerVersion: parsed.serverVersion,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(conflict), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      const resolutionMap = new Map(
        (parsed.resolutions ?? []).map((entry) => [entry.feedbackId, entry]),
      );

      if (found.status === "needsInfo") {
        const unresolved = found.feedbackItems.filter((item) => !item.resolved);
        const missingResolutions = unresolved.filter((item) => {
          const entry = resolutionMap.get(item.id);
          if (!entry) return true;
          return entry.workerReply.length > 500;
        });

        if (missingResolutions.length > 0) {
          const unresolvedErr: ErrorEnvelope = {
            errorCode: "UNRESOLVED_FEEDBACK_ITEMS",
            message: "尚有退回標註項目未處理或未填寫補充說明。",
            requestId: "req-mock-400-submit",
            details: {
              caseId,
              expectedServerVersion: null,
              currentServerVersion: found.serverVersion,
              invalidFields: missingResolutions.map((item) => ({
                fieldKey: item.fieldKey,
                itemId: item.itemId,
                reason: "unresolved feedback item requires resolution entry",
              })),
            },
          };
          return new Response(JSON.stringify(unresolvedErr), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      const now = "2026-11-27T07:42:00.000Z";
      const nextVersion = found.serverVersion + 1;
      const nextSubmissionRound = found.versionMeta.serviceRevisions.length + 1;
      const resolvedFeedbackItems = found.feedbackItems.map((item) => {
        if (item.resolved) return item;
        const entry = resolutionMap.get(item.id);
        return {
          ...item,
          addressed: true,
          workerReply: entry?.workerReply ?? item.workerReply,
          resolved: true,
          resolvedAt: now,
        };
      });

      const nextBallState = {
        ballOwnerRole: "office" as const,
        ballOwnerUserId: null,
        ballOwnerName: "維修部",
        stageLabel:
          found.status === "needsInfo"
            ? "已補交 · 待維修部覆核"
            : "待維修部覆核",
        stageEnteredAt: now,
        waitingMinutes: 0,
        nextActionCode: "reviewCase" as const,
        nextActionLabel:
          found.status === "needsInfo"
            ? "請維修部核對師傅補交內容"
            : "請維修部開啟覆核並確認或退回",
      };

      const updatedCase: CaseDetailV1 = {
        ...found,
        status: "submitted",
        serverVersion: nextVersion,
        updatedAt: now,
        submittedAt: now,
        feedbackItems: resolvedFeedbackItems,
        ballState: nextBallState,
        versionMeta: {
          ...found.versionMeta,
          serviceRevisions: [
            ...found.versionMeta.serviceRevisions,
            {
              rev: nextSubmissionRound - 1,
              at: now,
              assetUrl: null,
            },
          ],
        },
      };
      createdCases.set(caseId, updatedCase);

      const responseBody: SubmitCaseV1Response = {
        caseId: updatedCase.id,
        serviceNo: updatedCase.serviceNo,
        status: "submitted",
        serverVersion: nextVersion,
        submissionRound: nextSubmissionRound,
        submittedAt: now,
        ballState: nextBallState,
        surveyPrompt: {
          shouldPrompt: true,
          caseVersion: nextVersion,
        },
      };
      const serialized = JSON.stringify(responseBody);
      if (idempotencyKey) {
        idempotencyResponses.set(`submit:${caseId}:${idempotencyKey}`, {
          status: 200,
          body: serialized,
        });
      }
      return new Response(serialized, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname.startsWith("/api/v1/cases/") && method === "GET") {
      const caseId = decodeURIComponent(
        url.pathname.slice("/api/v1/cases/".length),
      );
      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-0001",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const detail: CaseDetailV1 =
        role === "worker"
          ? {
              ...found,
              discountAmount: null,
              chargeAmount: null,
              priceDrafts: null,
              items: found.items.map((item) => ({ ...item, price: null })),
            }
          : found;

      return new Response(JSON.stringify(detail), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const patchMatch = url.pathname.match(/^\/api\/v1\/cases\/([^/]+)$/);
    if (patchMatch && method === "PATCH") {
      const caseId = decodeURIComponent(patchMatch[1]);
      const idempotencyKey = requestHeaders.get("X-Idempotency-Key");
      if (idempotencyKey && idempotencyResponses.has(`patch:${caseId}:${idempotencyKey}`)) {
        const cached = idempotencyResponses.get(`patch:${caseId}:${idempotencyKey}`)!;
        return new Response(cached.body, {
          status: cached.status,
          headers: { "Content-Type": "application/json" },
        });
      }

      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-patch",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const editableForRole =
        role === "worker"
          ? ["editing", "needsInfo"].includes(found.status)
          : ["submitted", "draft", "revision"].includes(found.status);
      if (!editableForRole) {
        const notEditable: ErrorEnvelope = {
          errorCode: "CASE_NOT_EDITABLE",
          message: "目前任務狀態不可編輯。",
          requestId: "req-mock-403-patch-status",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notEditable), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as PatchCaseV1Request;
      if (parsed.serverVersion !== found.serverVersion) {
        const conflict: ErrorEnvelope = {
          errorCode: "VERSION_CONFLICT",
          message: "案件已被其他人員更新，請刷新後重試。",
          requestId: "req-mock-409-patch",
          details: {
            caseId,
            expectedServerVersion: parsed.serverVersion,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(conflict), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      const fields = parsed.fields ?? {};
      const forbiddenKeys = listForbiddenPatchFieldKeys(
        role,
        found.source,
        found.status,
        fields,
        found,
      );
      if (forbiddenKeys.length > 0) {
        const forbidden: ErrorEnvelope = {
          errorCode: "FIELD_READONLY_FOR_ROLE",
          message: "此欄位屬於現場憑證或商務專屬欄位，您目前角色不可直接修改。",
          requestId: "req-mock-403-patch-field",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: forbiddenKeys.map((fieldKey) => ({
              fieldKey,
              itemId: null,
              reason: `field ${fieldKey} is readonly for role ${role}`,
            })),
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const reasonMap: Record<string, CorrectionReasonCode> = {
        ...(storedReasonMaps.get(caseId) ?? {}),
      };
      for (const entry of parsed.correctionReasons ?? []) {
        reasonMap[makeCorrectionKey(entry.fieldKey, entry.itemId)] = entry.reasonCode;
      }
      storedReasonMaps.set(caseId, reasonMap);

      const now = "2026-11-27T03:02:00.000Z";
      const nextVersion = found.serverVersion + 1;
      const editorId =
        role === "worker"
          ? "f1e2d3c4-7777-4888-9999-000011112222"
          : role === "manager"
            ? "b0b1c2d3-9999-4111-8222-333344445555"
            : "a1b2c3d4-1111-4222-8333-444455556666";
      const editorName =
        role === "worker" ? "楊師傅" : role === "manager" ? "林志強" : "陳美玲";

      const nextItems = fields.items
        ? fields.items.map((item) => ({
            id: item.id,
            preset: item.preset,
            description: item.description,
            model: item.model,
            brand: item.brand,
            unit: item.unit,
            reference: item.reference,
            qty: item.qty,
            price: role === "worker" ? null : item.price,
          }))
        : found.items;

      const nextPhotos = fields.photos
        ? fields.photos.map((photo) => {
            const existingPhoto = found.photos.find(
              (p) => p.id === photo.id || p.assetKey === photo.assetKey,
            );
            return {
              id: photo.id,
              assetKey: photo.assetKey,
              sha256: existingPhoto?.sha256 ?? null,
              name: photo.name,
              caption: photo.caption,
              url:
                existingPhoto?.url ??
                `/api/assets/${encodeURIComponent(photo.assetKey)}`,
              capturedAt: existingPhoto?.capturedAt ?? null,
            };
          })
        : found.photos;

      const nextStatus =
        role !== "worker" && found.status === "submitted" ? "draft" : found.status;
      const nextBallState =
        role !== "worker"
          ? {
              ballOwnerRole: "office" as const,
              ballOwnerUserId: editorId,
              ballOwnerName: editorName,
              stageLabel: "維修部覆核整理中",
              stageEnteredAt: now,
              waitingMinutes: 0,
              nextActionCode: "confirmOrReturn" as const,
              nextActionLabel: "請完成定價核對後確認或退回",
            }
          : found.ballState;

      const updatedCase: CaseDetailV1 = {
        ...found,
        ...fields,
        items: nextItems,
        photos: nextPhotos,
        status: nextStatus,
        serverVersion: nextVersion,
        updatedAt: now,
        lastEditedById: editorId,
        lastEditedByName: editorName,
        ballState: nextBallState,
      };
      createdCases.set(caseId, updatedCase);

      const snapshot = workerSnapshots.get(caseId);
      const pendingCorrections: PendingCorrectionV1[] =
        role !== "worker" && updatedCase.source === "worker" && snapshot
          ? computePendingCorrections(snapshot, updatedCase, reasonMap)
          : [];

      const responseBody: PatchCaseV1Response = {
        caseId: updatedCase.id,
        serviceNo: updatedCase.serviceNo,
        status: updatedCase.status,
        serverVersion: nextVersion,
        updatedAt: now,
        lastEditedById: editorId,
        lastEditedByName: editorName,
        ballState: nextBallState,
        pendingCorrections,
      };
      const serialized = JSON.stringify(responseBody);
      if (idempotencyKey) {
        idempotencyResponses.set(`patch:${caseId}:${idempotencyKey}`, {
          status: 200,
          body: serialized,
        });
      }
      return new Response(serialized, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const confirmMatch = url.pathname.match(/^\/api\/v1\/cases\/([^/]+)\/confirm$/);
    if (confirmMatch && method === "POST") {
      const caseId = decodeURIComponent(confirmMatch[1]);
      const idempotencyKey = requestHeaders.get("X-Idempotency-Key");
      if (idempotencyKey && idempotencyResponses.has(`confirm:${caseId}:${idempotencyKey}`)) {
        const cached = idempotencyResponses.get(`confirm:${caseId}:${idempotencyKey}`)!;
        return new Response(cached.body, {
          status: cached.status,
          headers: { "Content-Type": "application/json" },
        });
      }

      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-confirm",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (
        role === "worker" ||
        !["submitted", "draft", "revision"].includes(found.status)
      ) {
        const forbidden: ErrorEnvelope = {
          errorCode: "FORBIDDEN_ROLE_OR_STATUS",
          message: "只有維修部可確認待處理或修改中的任務。",
          requestId: "req-mock-403-confirm",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as ConfirmCaseV1Request;
      if (parsed.serverVersion !== found.serverVersion) {
        const conflict: ErrorEnvelope = {
          errorCode: "VERSION_CONFLICT",
          message: "案件已被其他人員更新，請刷新後重試。",
          requestId: "req-mock-409-confirm",
          details: {
            caseId,
            expectedServerVersion: parsed.serverVersion,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(conflict), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      const hasPendingDrafts = Boolean(
        found.priceDrafts && Object.keys(found.priceDrafts).length > 0,
      );
      const missingFields: { fieldKey: string; itemId: string | null; reason: string }[] = [];
      if (!found.projectCode.trim()) {
        missingFields.push({
          fieldKey: "projectCode",
          itemId: null,
          reason: "projectCode is required",
        });
      }
      if (!found.customer.trim()) {
        missingFields.push({
          fieldKey: "customer",
          itemId: null,
          reason: "customer is required",
        });
      }
      if (!found.address.trim()) {
        missingFields.push({
          fieldKey: "address",
          itemId: null,
          reason: "address is required",
        });
      }
      if (found.items.length === 0) {
        missingFields.push({
          fieldKey: "items",
          itemId: null,
          reason: "at least one work item is required",
        });
      }
      for (const item of found.items) {
        if (item.price === null || item.price === "" || !Number.isFinite(Number(item.price))) {
          missingFields.push({
            fieldKey: "price",
            itemId: item.id,
            reason: "unit price is required",
          });
        }
      }
      if (hasPendingDrafts) {
        missingFields.push({
          fieldKey: "priceDrafts",
          itemId: null,
          reason: "uncommitted priceDrafts must be saved first",
        });
      }

      if (missingFields.length > 0) {
        const missingErr: ErrorEnvelope = {
          errorCode: "MISSING_CONFIRMATION_FIELDS",
          message: "確認前請填妥有效 Project Code、定價及客戶資料。",
          requestId: "req-mock-400-confirm-fields",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: missingFields,
          },
        };
        return new Response(JSON.stringify(missingErr), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const now = "2026-11-27T03:10:00.000Z";
      const nextVersion = found.serverVersion + 1;
      const confirmerId =
        role === "manager"
          ? "b0b1c2d3-9999-4111-8222-333344445555"
          : "a1b2c3d4-1111-4222-8333-444455556666";
      const confirmerName = role === "manager" ? "林志強" : "陳美玲";

      const snapshot = workerSnapshots.get(caseId);
      const reasonMap = storedReasonMaps.get(caseId) ?? {};
      const pendingCorrections =
        found.source === "worker" && snapshot
          ? computePendingCorrections(snapshot, found, reasonMap)
          : [];

      const archivedCorrections: InPlaceCorrection[] = pendingCorrections.map(
        (item, idx) => ({
          id: makeMockCorrectionUuid(idx),
          fieldKey: item.fieldKey,
          itemId: item.itemId,
          workerOriginalValue: item.workerOriginalValue,
          officeFinalValue: item.currentDraftValue,
          reasonCode: item.reasonCode,
          correctedByName: confirmerName,
          correctedAt: now,
        }),
      );

      const ref = found.ref || "CT-MNA26-Q-S-042";
      const invoiceRef = found.invoiceRef || "CT-MNA26-I-S-042";
      const nextRev = found.status === "revision" ? found.rev + 1 : found.rev;
      const nextBallState = {
        ballOwnerRole: "office" as const,
        ballOwnerUserId: confirmerId,
        ballOwnerName: confirmerName,
        stageLabel: "已確認 · 待簽發單據",
        stageEnteredAt: now,
        waitingMinutes: 0,
        nextActionCode: "issueDocuments" as const,
        nextActionLabel: "請生成正式報價單或發票 PDF",
      };

      const updatedCase: CaseDetailV1 = {
        ...found,
        ref,
        invoiceRef,
        rev: nextRev,
        status: "approved",
        serverVersion: nextVersion,
        approvedAt: now,
        updatedAt: now,
        lastConfirmedById: confirmerId,
        lastConfirmedByName: confirmerName,
        inPlaceCorrections: archivedCorrections,
        ballState: nextBallState,
        versionMeta: {
          ...found.versionMeta,
          confirmationRevisions: [
            ...found.versionMeta.confirmationRevisions,
            {
              rev: nextRev,
              at: now,
              confirmedByName: confirmerName,
            },
          ],
        },
      };
      createdCases.set(caseId, updatedCase);

      const responseBody: ConfirmCaseV1Response = {
        caseId: updatedCase.id,
        serviceNo: updatedCase.serviceNo,
        ref,
        invoiceRef,
        rev: nextRev,
        status: "approved",
        serverVersion: nextVersion,
        approvedAt: now,
        confirmedByName: confirmerName,
        ballState: nextBallState,
        recordedCorrectionCount: archivedCorrections.length,
        workerNoticeQueued: archivedCorrections.length > 0,
      };
      const serialized = JSON.stringify(responseBody);
      if (idempotencyKey) {
        idempotencyResponses.set(`confirm:${caseId}:${idempotencyKey}`, {
          status: 200,
          body: serialized,
        });
      }
      return new Response(serialized, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const docMatch = url.pathname.match(/^\/api\/v1\/cases\/([^/]+)\/documents$/);
    if (docMatch && method === "POST") {
      const caseId = decodeURIComponent(docMatch[1]);
      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到該任務或您無權查看。",
          requestId: "req-mock-404-doc",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as GenerateDocumentV1Request;
      const kind = parsed.kind;
      const workerForbidden =
        role === "worker" &&
        (kind !== "service" || ["editing"].includes(found.status));
      const officeNotReady =
        role !== "worker" &&
        kind !== "service" &&
        !["approved", "issued"].includes(found.status);

      if (workerForbidden || officeNotReady) {
        const forbidden: ErrorEnvelope = {
          errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
          message: "任務尚未確認或您無權生成此類單據。",
          requestId: "req-mock-403-doc",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const targetRev = parsed.revision === null ? found.rev : parsed.revision;
      if (
        !Number.isInteger(targetRev) ||
        targetRev < 0 ||
        targetRev > found.rev
      ) {
        const revNotFound: ErrorEnvelope = {
          errorCode: "REVISION_NOT_FOUND",
          message: "找不到指定的歷史單據版本。",
          requestId: "req-mock-404-doc-rev",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(revNotFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (kind === "quotation" && found.remark.length > 1800) {
        const overflow: ErrorEnvelope = {
          errorCode: "REMARK_OVERFLOWS_SINGLE_PAGE",
          message: "備註內容過長無法排入單頁 PDF，請精簡文字後重試。",
          requestId: "req-mock-400-doc-overflow",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [
              {
                fieldKey: "remark",
                itemId: null,
                reason: "remark exceeds single-page PDF layout constraint",
              },
            ],
          },
        };
        return new Response(JSON.stringify(overflow), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const now = "2026-11-27T03:25:00.000Z";
      const shouldTransitionToIssued =
        (kind === "quotation" || kind === "invoice") && found.status === "approved";
      const nextStatus = shouldTransitionToIssued ? "issued" : found.status;
      const nextVersion = shouldTransitionToIssued
        ? found.serverVersion + 1
        : found.serverVersion;
      const nextBallState = shouldTransitionToIssued
        ? {
            ballOwnerRole: "none" as const,
            ballOwnerUserId: null,
            ballOwnerName: null,
            stageLabel: "已簽發單據 · 流程完成",
            stageEnteredAt: now,
            waitingMinutes: 0,
            nextActionCode: "none" as const,
            nextActionLabel: "已完成單據簽發",
          }
        : found.ballState;

      const baseDocCode =
        kind === "invoice"
          ? found.invoiceRef || `${found.serviceNo}-I`
          : kind === "quotation"
            ? found.ref || `${found.serviceNo}-Q`
            : kind === "confirmation"
              ? `${found.serviceNo}-CONF`
              : found.serviceNo || found.entryNo;
      const fileName =
        targetRev > 0 ? `${baseDocCode}_Rev${targetRev}.pdf` : `${baseDocCode}.pdf`;
      const assetKey = `documents/${found.id}/${kind}-r${targetRev}.pdf`;
      const downloadUrl = `/api/assets/${encodeURIComponent(assetKey)}`;

      const updatedCase: CaseDetailV1 = {
        ...found,
        status: nextStatus,
        serverVersion: nextVersion,
        issuedAt: shouldTransitionToIssued ? now : found.issuedAt,
        updatedAt: now,
        ballState: nextBallState,
        versionMeta: {
          ...found.versionMeta,
          issuedDocuments: [
            ...found.versionMeta.issuedDocuments.filter(
              (doc) => !(doc.kind === kind && doc.rev === targetRev),
            ),
            {
              kind,
              rev: targetRev,
              fileName,
              assetUrl: downloadUrl,
              generatedAt: now,
            },
          ],
        },
      };
      createdCases.set(caseId, updatedCase);

      const responseBody: GenerateDocumentV1Response = {
        caseId: updatedCase.id,
        kind,
        revision: targetRev,
        fileName,
        assetKey,
        downloadUrl,
        byteSize: 84512,
        generatedAt: now,
        caseStatus: nextStatus,
        serverVersion: nextVersion,
        ballState: nextBallState,
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const assetUploadMatch = url.pathname.match(
      /^\/api\/v1\/cases\/([^/]+)\/assets$/,
    );
    if (assetUploadMatch && method === "POST") {
      const caseId = decodeURIComponent(assetUploadMatch[1]);
      const idempotencyKey = requestHeaders.get("X-Idempotency-Key");
      const assetIdemKey = idempotencyKey
        ? `asset:${caseId}:${idempotencyKey}`
        : null;
      if (assetIdemKey && idempotencyResponses.has(assetIdemKey)) {
        const cached = idempotencyResponses.get(assetIdemKey)!;
        const parsedCached = JSON.parse(cached.body) as UploadCaseAssetV1Response;
        return new Response(
          JSON.stringify({ ...parsedCached, deduplicated: true }),
          {
            status: cached.status,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      const found = createdCases.get(caseId);
      if (!found) {
        const notFound: ErrorEnvelope = {
          errorCode: "CASE_NOT_FOUND",
          message: "找不到對應任務，請先同步建立草稿。",
          requestId: "req-mock-404-asset",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(notFound), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (
        ["approved", "issued"].includes(found.status) ||
        (role !== "worker" && found.source === "worker")
      ) {
        const forbidden: ErrorEnvelope = {
          errorCode: "PHOTO_UPLOAD_FORBIDDEN",
          message: "目前角色或任務狀態不允許新增相片。",
          requestId: "req-mock-403-asset",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(forbidden), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const allowedPhotoMimes: readonly UploadCaseAssetMimeType[] = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];
      if (!(init?.body instanceof FormData)) {
        const invalidErr: ErrorEnvelope = {
          errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
          message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
          requestId: "req-mock-400-asset-formdata",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(invalidErr), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const form = init.body;
      const fileEntry = form.get("file");
      const sha256 = String(form.get("sha256") ?? "").trim().toLowerCase();
      const mimeType =
        fileEntry instanceof Blob ? (fileEntry.type as UploadCaseAssetMimeType) : ("" as UploadCaseAssetMimeType);

      if (
        !(fileEntry instanceof Blob) ||
        !allowedPhotoMimes.includes(mimeType) ||
        fileEntry.size < 1 ||
        fileEntry.size > 20_971_520 ||
        !/^[0-9a-f]{64}$/.test(sha256)
      ) {
        const invalidErr: ErrorEnvelope = {
          errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
          message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
          requestId: "req-mock-400-asset-invalid",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [
              {
                fieldKey: "photos",
                itemId: null,
                reason: "invalid photo mimeType, byte size, or sha256 format",
              },
            ],
          },
        };
        return new Response(JSON.stringify(invalidErr), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      const actualSha = await computeSha256Hex(bytes);
      if (actualSha !== sha256) {
        const mismatchErr: ErrorEnvelope = {
          errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
          message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
          requestId: "req-mock-400-asset-sha",
          details: {
            caseId,
            expectedServerVersion: null,
            currentServerVersion: found.serverVersion,
            invalidFields: [
              {
                fieldKey: "photos",
                itemId: null,
                reason: "sha256 digest mismatch",
              },
            ],
          },
        };
        return new Response(JSON.stringify(mismatchErr), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const dedupKey = `${caseId}:${sha256}`;
      const existingAsset = uploadedAssetsByCaseSha.get(dedupKey);
      if (existingAsset) {
        const dedupResponse: UploadCaseAssetV1Response = {
          ...existingAsset,
          deduplicated: true,
        };
        return new Response(JSON.stringify(dedupResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const ext =
        mimeType === "image/png"
          ? "png"
          : mimeType === "image/webp"
            ? "webp"
            : "jpg";
      const assetKey = `cases/${caseId}/${sha256.slice(0, 12)}.${ext}`;
      const responseBody: UploadCaseAssetV1Response = {
        assetKey,
        url: `/api/assets/${encodeURIComponent(assetKey)}`,
        sha256,
        byteSize: fileEntry.size,
        mimeType,
        deduplicated: false,
      };
      uploadedAssetsByCaseSha.set(dedupKey, responseBody);
      const serialized = JSON.stringify(responseBody);
      if (assetIdemKey) {
        idempotencyResponses.set(assetIdemKey, { status: 200, body: serialized });
      }
      return new Response(serialized, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/sync/batch" && method === "POST") {
      if (requestHeaders.get("X-Mock-Unauthorized") === "true") {
        const unauth: ErrorEnvelope = {
          errorCode: "UNAUTHORIZED",
          message: "登入已過期，請重新登入後繼續同步（本機草稿已保留）。",
          requestId: "req-mock-401-sync-batch",
          details: {
            caseId: null,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(unauth), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as SyncBatchV1Request;
      const ops = Array.isArray(parsed.operations) ? parsed.operations : [];
      const uuidV4Re =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

      const invalidBatch =
        !uuidV4Re.test(String(parsed.batchId ?? "")) ||
        !Number.isInteger(parsed.offlineDurationMs) ||
        parsed.offlineDurationMs < 0 ||
        parsed.offlineDurationMs > 604_800_000 ||
        ops.length < 1 ||
        ops.length > 25 ||
        ops.some((op) => {
          if (!op || !uuidV4Re.test(String(op.operationId ?? ""))) return true;
          if (!uuidV4Re.test(String(op.caseId ?? ""))) return true;
          if (op.kind === "createCase") {
            return op.createPayload === null || op.baseServerVersion !== null;
          }
          if (op.kind === "patchCase") {
            return (
              op.patchPayload === null ||
              typeof op.baseServerVersion !== "number" ||
              op.baseServerVersion < 0
            );
          }
          if (op.kind === "submitCase") {
            return (
              op.submitPayload === null ||
              typeof op.baseServerVersion !== "number" ||
              op.baseServerVersion < 0
            );
          }
          if (op.kind === "withdrawCase") {
            return (
              typeof op.baseServerVersion !== "number" ||
              op.baseServerVersion < 0
            );
          }
          return true;
        });

      if (invalidBatch) {
        const invalidErr: ErrorEnvelope = {
          errorCode: "INVALID_SYNC_BATCH",
          message: "離線同步隊列格式不正確或單批超過 25 條。",
          requestId: "req-mock-400-sync-batch",
          details: {
            caseId: null,
            expectedServerVersion: null,
            currentServerVersion: null,
            invalidFields: [],
          },
        };
        return new Response(JSON.stringify(invalidErr), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const processedAt = "2026-11-27T05:00:00.000Z";
      const results: SyncBatchResultItemV1[] = [];

      for (const op of ops) {
        const prior = processedSyncOperations.get(op.operationId);
        if (prior) {
          results.push({
            ...prior,
            outcome: "duplicate",
          });
          continue;
        }

        if (op.kind === "createCase" && op.createPayload) {
          const existing = createdCases.get(op.caseId);
          if (existing) {
            const dupItem: SyncBatchResultItemV1 = {
              operationId: op.operationId,
              caseId: existing.id,
              serviceNo: existing.serviceNo,
              outcome: "duplicate",
              newServerVersion: existing.serverVersion,
              newStatus: existing.status,
              errorCode: null,
              errorMessage: null,
              conflictDetail: null,
            };
            processedSyncOperations.set(op.operationId, dupItem);
            results.push(dupItem);
            continue;
          }

          const created = createMockCaseDetailFromRequest(
            {
              clientId: op.caseId,
              ...op.createPayload,
            },
            role === "worker" ? "worker" : "office",
          );
          created.serverVersion = 1;
          created.updatedAt = processedAt;
          createdCases.set(op.caseId, created);

          const appliedItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: created.id,
            serviceNo: created.serviceNo,
            outcome: "applied",
            newServerVersion: created.serverVersion,
            newStatus: created.status,
            errorCode: null,
            errorMessage: null,
            conflictDetail: null,
          };
          processedSyncOperations.set(op.operationId, appliedItem);
          results.push(appliedItem);
          continue;
        }

        const found = createdCases.get(op.caseId);
        if (!found) {
          const rejectedItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: op.caseId,
            serviceNo: null,
            outcome: "rejected",
            newServerVersion: null,
            newStatus: null,
            errorCode: "CASE_NOT_FOUND",
            errorMessage: "找不到該任務或您無權查看。",
            conflictDetail: null,
          };
          results.push(rejectedItem);
          continue;
        }

        if (op.baseServerVersion !== found.serverVersion) {
          const conflictingFields: SyncConflictingFieldV1[] = [];
          if (op.kind === "patchCase" && op.patchPayload?.fields) {
            const scalarKeys: FieldKey[] = [
              "notes",
              "address",
              "tower",
              "floor",
              "flat",
              "customer",
              "contact",
              "occupant",
              "phone",
              "brand",
              "material",
              "startedAt",
              "completedAt",
              "serviceRemark1",
              "serviceRemark2",
              "serviceRemark3",
            ];
            for (const key of scalarKeys) {
              const incoming = (op.patchPayload.fields as Record<string, unknown>)[key];
              if (incoming === undefined) continue;
              const serverVal = String((found as unknown as Record<string, unknown>)[key] ?? "");
              const clientVal = String(incoming ?? "");
              if (clientVal !== serverVal) {
                conflictingFields.push({
                  fieldKey: key,
                  itemId: null,
                  clientValue: clientVal,
                  serverValue: serverVal,
                });
              }
            }
          }
          if (conflictingFields.length === 0) {
            conflictingFields.push({
              fieldKey: "notes",
              itemId: null,
              clientValue: String(op.patchPayload?.fields?.notes ?? "(離線版本修改)"),
              serverValue: found.notes,
            });
          }

          const conflictItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: found.id,
            serviceNo: found.serviceNo,
            outcome: "conflict",
            newServerVersion: found.serverVersion,
            newStatus: found.status,
            errorCode: "VERSION_CONFLICT",
            errorMessage: "維修部已先一步更新此任務，請核對差異。",
            conflictDetail: {
              currentServerVersion: found.serverVersion,
              currentStatus: found.status,
              lastEditedByName: found.lastEditedByName ?? "陳美玲",
              updatedAt: found.updatedAt,
              conflictingFields,
            },
          };
          results.push(conflictItem);
          continue;
        }

        if (op.kind === "patchCase" && op.patchPayload) {
          const nextVersion = found.serverVersion + 1;
          const updated: CaseDetailV1 = {
            ...found,
            ...(op.patchPayload.fields.date !== undefined
              ? { date: op.patchPayload.fields.date }
              : {}),
            ...(op.patchPayload.fields.address !== undefined
              ? { address: op.patchPayload.fields.address }
              : {}),
            ...(op.patchPayload.fields.customer !== undefined
              ? { customer: op.patchPayload.fields.customer }
              : {}),
            ...(op.patchPayload.fields.phone !== undefined
              ? { phone: op.patchPayload.fields.phone }
              : {}),
            ...(op.patchPayload.fields.material !== undefined
              ? { material: op.patchPayload.fields.material }
              : {}),
            ...(op.patchPayload.fields.notes !== undefined
              ? { notes: op.patchPayload.fields.notes }
              : {}),
            serverVersion: nextVersion,
            updatedAt: processedAt,
          };
          createdCases.set(found.id, updated);

          const appliedItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: updated.id,
            serviceNo: updated.serviceNo,
            outcome: "applied",
            newServerVersion: updated.serverVersion,
            newStatus: updated.status,
            errorCode: null,
            errorMessage: null,
            conflictDetail: null,
          };
          processedSyncOperations.set(op.operationId, appliedItem);
          results.push(appliedItem);
          continue;
        }

        if (op.kind === "submitCase") {
          if (role !== "worker" || !["editing", "needsInfo"].includes(found.status)) {
            results.push({
              operationId: op.operationId,
              caseId: found.id,
              serviceNo: found.serviceNo,
              outcome: "rejected",
              newServerVersion: found.serverVersion,
              newStatus: found.status,
              errorCode: "FORBIDDEN_ROLE_OR_STATUS",
              errorMessage: "目前角色或狀態不允許提交該任務。",
              conflictDetail: null,
            });
            continue;
          }
          const nextVersion = found.serverVersion + 1;
          const updated: CaseDetailV1 = {
            ...found,
            status: "submitted",
            serverVersion: nextVersion,
            submittedAt: processedAt,
            updatedAt: processedAt,
          };
          createdCases.set(found.id, updated);
          const appliedItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: updated.id,
            serviceNo: updated.serviceNo,
            outcome: "applied",
            newServerVersion: updated.serverVersion,
            newStatus: updated.status,
            errorCode: null,
            errorMessage: null,
            conflictDetail: null,
          };
          processedSyncOperations.set(op.operationId, appliedItem);
          results.push(appliedItem);
          continue;
        }

        if (op.kind === "withdrawCase") {
          if (role !== "worker" || found.status !== "submitted") {
            results.push({
              operationId: op.operationId,
              caseId: found.id,
              serviceNo: found.serviceNo,
              outcome: "rejected",
              newServerVersion: found.serverVersion,
              newStatus: found.status,
              errorCode: "FORBIDDEN_ROLE_OR_STATUS",
              errorMessage: "目前狀態不允許撤回任務。",
              conflictDetail: null,
            });
            continue;
          }
          const nextVersion = found.serverVersion + 1;
          const updated: CaseDetailV1 = {
            ...found,
            status: "editing",
            serverVersion: nextVersion,
            updatedAt: processedAt,
          };
          createdCases.set(found.id, updated);
          const appliedItem: SyncBatchResultItemV1 = {
            operationId: op.operationId,
            caseId: updated.id,
            serviceNo: updated.serviceNo,
            outcome: "applied",
            newServerVersion: updated.serverVersion,
            newStatus: updated.status,
            errorCode: null,
            errorMessage: null,
            conflictDetail: null,
          };
          processedSyncOperations.set(op.operationId, appliedItem);
          results.push(appliedItem);
          continue;
        }
      }

      const responseBody: SyncBatchV1Response = {
        batchId: parsed.batchId,
        processedAt,
        appliedCount: results.filter((r) => r.outcome === "applied").length,
        conflictCount: results.filter((r) => r.outcome === "conflict").length,
        rejectedCount: results.filter((r) => r.outcome === "rejected").length,
        results,
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (
      url.pathname === "/api/v1/notifications/subscriptions" &&
      method === "POST"
    ) {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      let parsed: PushSubscriptionV1Request | null = null;
      try {
        parsed = JSON.parse(String(init?.body ?? "")) as PushSubscriptionV1Request;
      } catch {
        parsed = null;
      }

      const validActions = new Set(["getPublicKey", "upsert", "unsubscribe"]);
      const validPlatforms = new Set(["ios", "android", "desktop", "unknown"]);
      if (
        !parsed ||
        !validActions.has(parsed.action) ||
        !validPlatforms.has(parsed.platform) ||
        typeof parsed.isStandalonePwa !== "boolean" ||
        typeof parsed.dailyDigestEnabled !== "boolean"
      ) {
        return new Response(JSON.stringify(MOCK_INVALID_PUSH_SUBSCRIPTION_ERROR), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const iosAddToHomeScreenRequired =
        parsed.platform === "ios" && !parsed.isStandalonePwa;
      const effectiveDigest = role === "worker" ? false : parsed.dailyDigestEnabled;

      if (parsed.action === "getPublicKey") {
        const existing = pushSubscriptionsByRole.get(role);
        const body: PushSubscriptionV1Response = {
          vapidPublicKey: MOCK_VAPID_PUBLIC_KEY,
          subscribed: Boolean(existing?.active),
          subscriptionId: existing?.active ? existing.subscriptionId : null,
          dailyDigestEnabled:
            role === "worker"
              ? false
              : (existing?.dailyDigestEnabled ?? parsed.dailyDigestEnabled),
          iosAddToHomeScreenRequired,
        };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (parsed.action === "upsert") {
        const ep = parsed.endpoint;
        const p256 = parsed.p256dhKey;
        const auth = parsed.authKey;
        if (
          typeof ep !== "string" ||
          !ep.startsWith("https://") ||
          ep.length < 16 ||
          ep.length > 2048 ||
          typeof p256 !== "string" ||
          p256.length < 40 ||
          p256.length > 256 ||
          typeof auth !== "string" ||
          auth.length < 16 ||
          auth.length > 128
        ) {
          return new Response(
            JSON.stringify(MOCK_INVALID_PUSH_SUBSCRIPTION_ERROR),
            {
              status: 400,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        const subscriptionId = "e1002200-3300-4400-8500-660077008800";
        pushSubscriptionsByRole.set(role, {
          subscriptionId,
          endpoint: ep,
          p256dhKey: p256,
          authKey: auth,
          platform: parsed.platform,
          isStandalonePwa: parsed.isStandalonePwa,
          dailyDigestEnabled: effectiveDigest,
          active: true,
        });
        const body: PushSubscriptionV1Response = {
          vapidPublicKey: MOCK_VAPID_PUBLIC_KEY,
          subscribed: true,
          subscriptionId,
          dailyDigestEnabled: effectiveDigest,
          iosAddToHomeScreenRequired,
        };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      // action === "unsubscribe"
      if (
        typeof parsed.endpoint !== "string" ||
        !parsed.endpoint.startsWith("https://") ||
        parsed.endpoint.length < 16 ||
        parsed.endpoint.length > 2048
      ) {
        return new Response(JSON.stringify(MOCK_INVALID_PUSH_SUBSCRIPTION_ERROR), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      const existing = pushSubscriptionsByRole.get(role);
      if (existing) {
        existing.active = false;
      }
      const body: PushSubscriptionV1Response = {
        vapidPublicKey: MOCK_VAPID_PUBLIC_KEY,
        subscribed: false,
        subscriptionId: null,
        dailyDigestEnabled: role === "worker" ? false : effectiveDigest,
        iosAddToHomeScreenRequired,
      };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/notifications" && method === "GET") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      const unreadOnlyParam = url.searchParams.get("unreadOnly") ?? "0";
      if (unreadOnlyParam !== "0" && unreadOnlyParam !== "1") {
        return new Response(
          JSON.stringify(MOCK_INVALID_PAGINATION_CURSOR_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      const limitRaw = url.searchParams.get("limit") ?? "20";
      if (!/^\d+$/.test(limitRaw)) {
        return new Response(
          JSON.stringify(MOCK_INVALID_PAGINATION_CURSOR_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      const limit = Number(limitRaw);
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        return new Response(
          JSON.stringify(MOCK_INVALID_PAGINATION_CURSOR_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      const cursorParam = url.searchParams.get("cursor");
      let startIndex = 0;

      const allRoleItems =
        scenario === "empty" ? [] : (notificationsByRole.get(role) ?? []);
      const filtered =
        unreadOnlyParam === "1"
          ? allRoleItems.filter((item) => item.readAt === null)
          : allRoleItems;

      if (cursorParam !== null && cursorParam !== "") {
        const parts = cursorParam.split("|");
        if (parts.length !== 2 || Number.isNaN(Date.parse(parts[0]))) {
          return new Response(
            JSON.stringify(MOCK_INVALID_PAGINATION_CURSOR_ERROR),
            {
              status: 400,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        const [cursorTs, cursorId] = parts;
        const idx = filtered.findIndex(
          (item) => item.createdAt === cursorTs && item.id === cursorId,
        );
        if (idx === -1) {
          return new Response(
            JSON.stringify(MOCK_INVALID_PAGINATION_CURSOR_ERROR),
            {
              status: 400,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        startIndex = idx + 1;
      }

      const pageItems = filtered.slice(startIndex, startIndex + limit);
      const hasMore = startIndex + limit < filtered.length;
      const lastItem = pageItems[pageItems.length - 1];
      const nextCursor =
        hasMore && lastItem ? `${lastItem.createdAt}|${lastItem.id}` : null;

      const unreadCount = allRoleItems.filter((item) => item.readAt === null).length;
      const actionRequiredUnreadCount = allRoleItems.filter(
        (item) => item.readAt === null && item.actionRequired,
      ).length;

      const responseBody: NotificationsV1Response = {
        unreadCount,
        actionRequiredUnreadCount,
        nextCursor,
        items: pageItems.map((item) => ({ ...item })),
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/notifications/read" && method === "POST") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      let parsed: MarkNotificationsReadV1Request | null = null;
      try {
        parsed = JSON.parse(
          String(init?.body ?? ""),
        ) as MarkNotificationsReadV1Request;
      } catch {
        parsed = null;
      }

      if (
        !parsed ||
        typeof parsed.markAll !== "boolean" ||
        !Array.isArray(parsed.notificationIds) ||
        (!parsed.markAll && parsed.notificationIds.length === 0)
      ) {
        return new Response(JSON.stringify(MOCK_EMPTY_NOTIFICATION_IDS_ERROR), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const list = notificationsByRole.get(role) ?? [];
      const nowIso = "2026-11-27T06:40:00.000Z";
      let markedCount = 0;
      const idSet = new Set(parsed.notificationIds);
      for (const item of list) {
        if (item.readAt === null && (parsed.markAll || idSet.has(item.id))) {
          item.readAt = nowIso;
          markedCount += 1;
        }
      }
      const remainingUnreadCount = list.filter((item) => item.readAt === null).length;
      const responseBody: MarkNotificationsReadV1Response = {
        markedCount,
        remainingUnreadCount,
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/research/telemetry" && method === "POST") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      let parsed: ResearchTelemetryV1Request | null = null;
      try {
        parsed = JSON.parse(
          String(init?.body ?? ""),
        ) as ResearchTelemetryV1Request;
      } catch {
        parsed = null;
      }

      const nowMs = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      const validEventNames = new Set<TelemetryEventName>([
        "form.stepLeave",
        "form.validationBlock",
        "form.fieldRefill",
        "net.offline",
        "net.reconnect",
        "net.slowRequest",
        "net.apiError",
        "pwa.queuedOffline",
        "check.assigned",
        "check.shown",
        "check.goField",
        "check.confirmed",
        "survey.shown",
        "survey.effort",
        "survey.fatigue",
        "survey.skipped",
      ]);
      const idRe = /^[\w-]{8,100}$/;
      const uuidV4Re =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      const isBatchValid =
        parsed !== null &&
        parsed.studyId === "service-handover" &&
        Array.isArray(parsed.events) &&
        parsed.events.length >= 1 &&
        parsed.events.length <= 40 &&
        parsed.events.every((evt) => {
          if (!evt || typeof evt !== "object") return false;
          if (!idRe.test(evt.id)) return false;
          if (evt.schemaVersion !== 2) return false;
          if (!uuidV4Re.test(evt.caseId)) return false;
          if (!validEventNames.has(evt.eventName)) return false;
          if (
            typeof evt.occurredAtMs !== "number" ||
            !Number.isInteger(evt.occurredAtMs) ||
            evt.occurredAtMs < nowMs - sevenDaysMs ||
            evt.occurredAtMs > nowMs + 60_000
          ) {
            return false;
          }
          if (
            evt.activeDurationMs !== null &&
            (typeof evt.activeDurationMs !== "number" ||
              evt.activeDurationMs < 1000 ||
              evt.activeDurationMs > 600_000)
          ) {
            return false;
          }
          if (evt.eventName === "survey.effort") {
            if (
              evt.ratingValue === null ||
              evt.ratingValue < 1 ||
              evt.ratingValue > 9 ||
              evt.caseVersion === null ||
              evt.caseVersion < 1
            ) {
              return false;
            }
          }
          if (evt.eventName === "survey.fatigue") {
            if (
              evt.ratingValue === null ||
              evt.ratingValue < 1 ||
              evt.ratingValue > 7 ||
              evt.caseVersion === null ||
              evt.caseVersion < 1
            ) {
              return false;
            }
          }
          return true;
        });

      if (!isBatchValid || !parsed) {
        return new Response(
          JSON.stringify(MOCK_INVALID_TELEMETRY_EVENTS_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      const freshEvents = parsed.events.filter(
        (evt) => !recordedTelemetryIds.has(evt.id),
      );
      if (freshEvents.length > telemetryBudgetLeft) {
        return new Response(
          JSON.stringify(MOCK_TELEMETRY_DAILY_BUDGET_EXCEEDED_ERROR),
          {
            status: 429,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      let recordedCount = 0;
      let deduplicatedCount = 0;
      for (const evt of parsed.events) {
        if (recordedTelemetryIds.has(evt.id)) {
          deduplicatedCount += 1;
        } else {
          recordedTelemetryIds.add(evt.id);
          recordedCount += 1;
          telemetryBudgetLeft = Math.max(0, telemetryBudgetLeft - 1);
        }
      }

      const responseBody: ResearchTelemetryV1Response = {
        studyId: "service-handover",
        collectionActive: true,
        phase: telemetryPhase,
        recordedCount,
        deduplicatedCount,
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (
      url.pathname === "/api/v1/research/handover/codings" &&
      method === "POST"
    ) {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      let parsed: HandoverCodingV1Request | null = null;
      try {
        parsed = JSON.parse(
          String(init?.body ?? ""),
        ) as HandoverCodingV1Request;
      } catch {
        parsed = null;
      }

      const target = parsed ? codingTargets.get(parsed.targetId) : undefined;
      if (!parsed || !target || target.targetKind !== parsed.targetKind) {
        return new Response(JSON.stringify(MOCK_CODING_TARGET_NOT_FOUND_ERROR), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      codingSubmissions.set(parsed.targetId, {
        humanTheme: parsed.humanTheme,
        aiTheme: target.aiTheme,
        aiQuoteVerified: parsed.aiQuoteVerified,
      });

      const baseCount = MOCK_INITIAL_AGREEMENT_STATS.doubleCodedCount;
      let extraMatches = 0;
      let extraVerified = 0;
      let extraWithAi = 0;
      for (const entry of codingSubmissions.values()) {
        if (entry.aiTheme !== null) {
          extraWithAi += 1;
          if (entry.humanTheme === entry.aiTheme) extraMatches += 1;
          if (entry.aiQuoteVerified === true) extraVerified += 1;
        }
      }
      const totalDoubleCoded = baseCount + extraWithAi;
      const baseMatches = Math.round(
        baseCount * (MOCK_INITIAL_AGREEMENT_STATS.exactMatchRate ?? 0.85),
      );
      const baseVerified = Math.round(
        baseCount * (MOCK_INITIAL_AGREEMENT_STATS.quoteVerificationRate ?? 0.94),
      );
      const exactMatchRate = Number(
        ((baseMatches + extraMatches) / Math.max(1, totalDoubleCoded)).toFixed(4),
      );
      const quoteVerificationRate = Number(
        ((baseVerified + extraVerified) / Math.max(1, totalDoubleCoded)).toFixed(4),
      );
      const pe = 0.28;
      const cohensKappa = Number(
        Math.max(-1, Math.min(1, (exactMatchRate - pe) / (1 - pe))).toFixed(4),
      );

      const responseBody: HandoverCodingV1Response = {
        targetId: parsed.targetId,
        codedAt: "2026-11-27T06:50:00.000Z",
        agreementStats: {
          doubleCodedCount: totalDoubleCoded,
          exactMatchRate,
          cohensKappa,
          quoteVerificationRate,
        },
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (
      url.pathname === "/api/v1/research/datasets/export" &&
      method === "GET"
    ) {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }

      const datasetKind = url.searchParams.get(
        "datasetKind",
      ) as ResearchDatasetKind | null;
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const excludeTest = url.searchParams.get("excludeTest") !== "0";
      const isoDayRe = /^\d{4}-\d{2}-\d{2}$/;
      const fromMs = isoDayRe.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      const toMs = isoDayRe.test(to) ? Date.parse(`${to}T00:00:00Z`) : NaN;
      const spanDays =
        Number.isFinite(fromMs) && Number.isFinite(toMs)
          ? Math.floor((toMs - fromMs) / 86_400_000) + 1
          : -1;

      if (
        !datasetKind ||
        !["ocel2", "correctionTriples", "episodes"].includes(datasetKind) ||
        spanDays < 1 ||
        spanDays > 366
      ) {
        return new Response(JSON.stringify(MOCK_INVALID_EXPORT_RANGE_ERROR), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const baseResponse =
        datasetKind === "ocel2"
          ? MOCK_OCEL2_EXPORT_RESPONSE
          : datasetKind === "correctionTriples"
            ? MOCK_CORRECTION_TRIPLES_EXPORT_RESPONSE
            : MOCK_EPISODES_EXPORT_RESPONSE;

      const isEmptyScenario = scenario === "empty";
      const responseBody: ResearchDatasetExportV1Response = {
        datasheet: {
          ...baseResponse.datasheet,
          rangeFrom: from,
          rangeTo: to,
          excludeTest,
          recordCount: isEmptyScenario ? 0 : baseResponse.datasheet.recordCount,
        },
        ocel2Payload:
          datasetKind === "ocel2"
            ? isEmptyScenario
              ? { objectTypes: [], eventTypes: [], objects: [], events: [] }
              : baseResponse.ocel2Payload
            : null,
        correctionTriplesPayload:
          datasetKind === "correctionTriples"
            ? isEmptyScenario
              ? []
              : baseResponse.correctionTriplesPayload
            : null,
        episodesPayload:
          datasetKind === "episodes"
            ? isEmptyScenario
              ? []
              : baseResponse.episodesPayload
            : null,
      };
      return new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/research/overview" && method === "GET") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const isoDayRe = /^\d{4}-\d{2}-\d{2}$/;
      const fromMs = isoDayRe.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      const toMs = isoDayRe.test(to) ? Date.parse(`${to}T00:00:00Z`) : NaN;
      const spanDays =
        Number.isFinite(fromMs) && Number.isFinite(toMs)
          ? Math.floor((toMs - fromMs) / 86_400_000) + 1
          : -1;
      if (spanDays < 1 || spanDays > 93) {
        return new Response(
          JSON.stringify(MOCK_INVALID_RESEARCH_93_RANGE_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      const payload: ResearchOverviewV1Response =
        scenario === "empty"
          ? {
              ...MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE,
              rangeFrom: from,
              rangeTo: to,
            }
          : {
              ...MOCK_RESEARCH_OVERVIEW_RESPONSE,
              rangeFrom: from,
              rangeTo: to,
            };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/research/process-map" && method === "GET") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const isoDayRe = /^\d{4}-\d{2}-\d{2}$/;
      const fromMs = isoDayRe.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      const toMs = isoDayRe.test(to) ? Date.parse(`${to}T00:00:00Z`) : NaN;
      const spanDays =
        Number.isFinite(fromMs) && Number.isFinite(toMs)
          ? Math.floor((toMs - fromMs) / 86_400_000) + 1
          : -1;
      if (spanDays < 1 || spanDays > 93) {
        return new Response(
          JSON.stringify(MOCK_INVALID_RESEARCH_93_RANGE_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      const payload: ResearchProcessMapV1Response =
        scenario === "empty"
          ? MOCK_RESEARCH_PROCESS_MAP_EMPTY_RESPONSE
          : MOCK_RESEARCH_PROCESS_MAP_RESPONSE;
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/v1/research/laboratory" && method === "GET") {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const isoDayRe = /^\d{4}-\d{2}-\d{2}$/;
      const fromMs = isoDayRe.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      const toMs = isoDayRe.test(to) ? Date.parse(`${to}T00:00:00Z`) : NaN;
      const spanDays =
        Number.isFinite(fromMs) && Number.isFinite(toMs)
          ? Math.floor((toMs - fromMs) / 86_400_000) + 1
          : -1;
      if (spanDays < 1 || spanDays > 366) {
        return new Response(
          JSON.stringify(MOCK_INVALID_RESEARCH_366_RANGE_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      let payload: ResearchLaboratoryV1Response;
      if (scenario === "empty") {
        payload = MOCK_RESEARCH_LABORATORY_EMPTY_RESPONSE;
      } else if (config.laboratorySnapshotStatus === "pendingBatch") {
        payload = MOCK_RESEARCH_LABORATORY_PENDING_RESPONSE;
      } else if (config.shadowModelMode === "mrtArm") {
        payload = MOCK_RESEARCH_LABORATORY_MRT_ARM_RESPONSE;
      } else {
        payload = MOCK_RESEARCH_LABORATORY_READY_RESPONSE;
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (
      url.pathname === "/api/v1/research/snapshots/refresh" &&
      method === "POST"
    ) {
      if (config.unauthorized || requestHeaders.get("X-Mock-Unauthorized") === "1") {
        return new Response(JSON.stringify(MOCK_UNAUTHORIZED_ERROR), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.researchAdmin === false) {
        return new Response(JSON.stringify(MOCK_RESEARCH_ADMIN_ONLY_ERROR), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (config.refreshAlreadyInProgress) {
        return new Response(
          JSON.stringify(MOCK_REFRESH_ALREADY_IN_PROGRESS_ERROR),
          {
            status: 429,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      let body: Partial<ResearchSnapshotRefreshV1Request> = {};
      try {
        body = JSON.parse(String(init?.body ?? "{}")) as Partial<ResearchSnapshotRefreshV1Request>;
      } catch {
        body = {};
      }
      const from = typeof body.rangeFrom === "string" ? body.rangeFrom : "";
      const to = typeof body.rangeTo === "string" ? body.rangeTo : "";
      const isoDayRe = /^\d{4}-\d{2}-\d{2}$/;
      const fromMs = isoDayRe.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      const toMs = isoDayRe.test(to) ? Date.parse(`${to}T00:00:00Z`) : NaN;
      const spanDays =
        Number.isFinite(fromMs) && Number.isFinite(toMs)
          ? Math.floor((toMs - fromMs) / 86_400_000) + 1
          : -1;
      if (
        typeof body.excludeTest !== "boolean" ||
        spanDays < 1 ||
        spanDays > 366
      ) {
        return new Response(
          JSON.stringify(MOCK_INVALID_RESEARCH_366_RANGE_ERROR),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return new Response(
        JSON.stringify(MOCK_RESEARCH_SNAPSHOT_REFRESH_RESPONSE),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const notImplemented: ErrorEnvelope = {
      errorCode: "NOT_FOUND",
      message: "找不到對應的 API 路由。",
      requestId: "req-mock-404-route",
      details: {
        caseId: null,
        expectedServerVersion: null,
        currentServerVersion: null,
        invalidFields: [],
      },
    };
    return new Response(JSON.stringify(notImplemented), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  };
}

export const MOCK_UPLOAD_CASE_ASSET_RESPONSE: UploadCaseAssetV1Response = {
  assetKey: "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
  url: "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
  sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  byteSize: 412890,
  mimeType: "image/jpeg",
  deduplicated: false,
};

export const MOCK_UPLOAD_CASE_ASSET_DEDUPLICATED_RESPONSE: UploadCaseAssetV1Response = {
  ...MOCK_UPLOAD_CASE_ASSET_RESPONSE,
  deduplicated: true,
};

export const MOCK_SYNC_CONFLICT_DETAIL: SyncConflictDetailV1 = {
  currentServerVersion: 6,
  currentStatus: "approved",
  lastEditedByName: "陳美玲",
  updatedAt: "2026-11-27T03:10:00.000Z",
  conflictingFields: [
    {
      fieldKey: "notes",
      itemId: null,
      clientValue: "室內機水盤清洗完畢，補記：已加防塞片。",
      serverValue: "室內機水盤淤塞，已拆洗水泵及試水正常。",
    },
  ],
};

export const MOCK_SYNC_BATCH_MIXED_RESPONSE: SyncBatchV1Response = {
  batchId: "11112222-3333-4444-8555-666677778888",
  processedAt: "2026-11-27T05:00:00.000Z",
  appliedCount: 1,
  conflictCount: 1,
  rejectedCount: 1,
  results: [
    {
      operationId: "aaaa1111-2222-4333-8444-555566667777",
      caseId: "9b2f7c10-3333-4444-8555-666677778888",
      serviceNo: "CT-MNA-0129",
      outcome: "applied",
      newServerVersion: 1,
      newStatus: "editing",
      errorCode: null,
      errorMessage: null,
      conflictDetail: null,
    },
    {
      operationId: "cccc3333-4444-4555-8666-777788889999",
      caseId: "9b2f7c10-3333-4444-8555-666677778888",
      serviceNo: "CT-MNA-0129",
      outcome: "duplicate",
      newServerVersion: 1,
      newStatus: "editing",
      errorCode: null,
      errorMessage: null,
      conflictDetail: null,
    },
    {
      operationId: "bbbb2222-3333-4444-8555-666677778888",
      caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      serviceNo: "CT-MNA-0128",
      outcome: "conflict",
      newServerVersion: 6,
      newStatus: "approved",
      errorCode: "VERSION_CONFLICT",
      errorMessage: "維修部已先一步確認此任務，請核對差異。",
      conflictDetail: MOCK_SYNC_CONFLICT_DETAIL,
    },
    {
      operationId: "dddd4444-5555-4666-8777-888899990000",
      caseId: "00000000-0000-4000-8000-000000000404",
      serviceNo: null,
      outcome: "rejected",
      newServerVersion: null,
      newStatus: null,
      errorCode: "CASE_NOT_FOUND",
      errorMessage: "找不到該任務或您無權查看。",
      conflictDetail: null,
    },
  ],
};

export const MOCK_VAPID_PUBLIC_KEY =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

export const MOCK_INVALID_PUSH_SUBSCRIPTION_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_PUSH_SUBSCRIPTION",
  message: "瀏覽器推送訂閱參數不完整或並非 HTTPS 端點。",
  requestId: "req-mock-400-push-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [
      {
        fieldKey: "endpoint",
        itemId: null,
        reason: "endpoint must be an HTTPS URL and keys must be valid Base64URL strings",
      },
    ],
  },
};

export const MOCK_INVALID_PAGINATION_CURSOR_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_PAGINATION_CURSOR",
  message: "分頁游標格式不正確。",
  requestId: "req-mock-400-cursor-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_EMPTY_NOTIFICATION_IDS_ERROR: ErrorEnvelope = {
  errorCode: "EMPTY_NOTIFICATION_IDS",
  message: "請指定要標記已讀的通知。",
  requestId: "req-mock-400-notif-read-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_UNAUTHORIZED_ERROR: ErrorEnvelope = {
  errorCode: "UNAUTHORIZED",
  message: "登入已過期，請重新登入。",
  requestId: "req-mock-401-auth-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_WORKER_NOTIFICATIONS: StaffNotificationItemV1[] = [
  {
    id: "f0011223-4455-4667-8899-aabbccddeeff",
    kind: "caseReturned",
    actionRequired: true,
    caseId: "7de29ba8-9151-4906-87ba-6a307daae2ea",
    serviceNo: "CT-MNA-0124",
    title: "CT-MNA-0124 需補充 3 項現場資料",
    body: "維修部標註了現場相片、型號及完工時間，請點擊直接跳轉修改。",
    targetFieldKey: "photos",
    readAt: null,
    createdAt: "2026-11-27T02:05:00.000Z",
  },
  {
    id: "f0011224-4455-4667-8899-aabbccddeeff",
    kind: "inPlaceCorrectionNotice",
    actionRequired: false,
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    serviceNo: "CT-MNA-0128",
    title: "CT-MNA-0128 維修部已代為補全型號（免操作）",
    body: "已根據銘牌相片補全型號 FXAQ25PVE 並確認完成，無需您重提。",
    targetFieldKey: "model",
    readAt: null,
    createdAt: "2026-11-27T01:40:00.000Z",
  },
  {
    id: "f0011225-4455-4667-8899-aabbccddeeff",
    kind: "inPlaceCorrectionNotice",
    actionRequired: false,
    caseId: "8ef30cb9-a262-4a17-98cb-7b418ebbf3fb",
    serviceNo: "CT-MNA-0120",
    title: "CT-MNA-0120 已完成正式單據簽發",
    body: "報價單與發票已存檔，無需額外操作。",
    targetFieldKey: null,
    readAt: "2026-11-26T10:00:00.000Z",
    createdAt: "2026-11-26T09:15:00.000Z",
  },
];

export const MOCK_OFFICE_NOTIFICATIONS: StaffNotificationItemV1[] = [
  {
    id: "f1011223-4455-4667-8899-aabbccddeeff",
    kind: "caseSubmitted",
    actionRequired: true,
    caseId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    serviceNo: "CT-MNA-0128",
    title: "CT-MNA-0128 師傅已提交現場報告，待覆核",
    body: "楊師傅已完成嘉享灣 2座 18B 現場服務並提交，請盡快覆核確認。",
    targetFieldKey: "notes",
    readAt: null,
    createdAt: "2026-11-27T03:15:00.000Z",
  },
  {
    id: "f1011224-4455-4667-8899-aabbccddeeff",
    kind: "quoteApprovalNeeded",
    actionRequired: true,
    caseId: "7a91b200-4444-4555-8666-777788889999",
    serviceNo: "CT-MNA-0145",
    title: "CT-MNA-0145 現場報價超限（HK$6,200.00）待審批",
    body: "包含自訂工作項目且總額超過 HK$5,000，請核定正式單價後再確認。",
    targetFieldKey: "items",
    readAt: null,
    createdAt: "2026-11-27T02:35:00.000Z",
  },
  {
    id: "f1011225-4455-4667-8899-aabbccddeeff",
    kind: "dailyOfficeDigest",
    actionRequired: false,
    caseId: null,
    serviceNo: null,
    title: "每日 09:00 維修部待處理積壓彙總",
    body: "目前共有 2 宗待覆核、1 宗待審批報價及 1 宗修訂中案件。",
    targetFieldKey: null,
    readAt: null,
    createdAt: "2026-11-27T01:00:00.000Z",
  },
  {
    id: "f1011226-4455-4667-8899-aabbccddeeff",
    kind: "caseSubmitted",
    actionRequired: true,
    caseId: "4ab96e75-6828-4673-a4ed-3d074a77bfb7",
    serviceNo: "CT-MNA-0127",
    title: "CT-MNA-0127 師傅已提交現場報告（已讀）",
    body: "李師傅已提交將軍澳中心 5座 12A 現場服務單。",
    targetFieldKey: null,
    readAt: "2026-11-26T19:00:00.000Z",
    createdAt: "2026-11-26T18:30:00.000Z",
  },
];

export interface DoubleBlindCodingSample {
  sourceKind?: "workers-ai" | "baseline";
  targetId: string;
  targetKind: CodingTargetKind;
  caseAlias: string;
  fieldKey: FieldKey;
  summaryText: string;
  evidenceSnippet: string;
  recordedAt: string;
  aiTheme: HumanTheme | null;
  aiReasonCode: ReturnReasonCode | CorrectionReasonCode | null;
  aiEvidenceQuote: string | null;
  humanTheme?: HumanTheme | null;
  humanReasonCode?: ReturnReasonCode | CorrectionReasonCode | null;
  aiQuoteVerified?: boolean | null;
  codedAt?: string | null;
}

export const MOCK_INITIAL_AGREEMENT_STATS: AgreementStatsV1 = {
  doubleCodedCount: 33,
  exactMatchRate: 0.8485,
  cohensKappa: 0.7896,
  quoteVerificationRate: 0.9394,
};

export const MOCK_CODING_SAMPLES: DoubleBlindCodingSample[] = [
  {
    targetId: "d1111111-2222-4333-8444-555566667777",
    targetKind: "returnItem",
    caseAlias: "CASE-0041",
    fieldKey: "photos",
    summaryText: "退回原因：補拍室內機銘牌相片以核對零件型號",
    evidenceSnippet:
      "現場僅上傳水盤清洗後相片，未能辨認室內機型號銘牌，請補拍正面銘牌近照。",
    recordedAt: "2026-11-27T02:15:00.000Z",
    aiTheme: "missing",
    aiReasonCode: "missingPhoto",
    aiEvidenceQuote: "現場僅上傳水盤清洗後相片，未能辨認室內機型號銘牌",
  },
  {
    targetId: "c7a12345-8888-4999-a000-111122223333",
    targetKind: "correctionTriple",
    caseAlias: "CASE-0042",
    fieldKey: "model",
    summaryText: "維修部就地補全型號：空值 → FXAQ25PVE",
    evidenceSnippet:
      "師傅現場未填寫型號欄位，維修部由銘牌相片辨識型號為 FXAQ25PVE 並直接補齊確認。",
    recordedAt: "2026-11-27T03:10:00.000Z",
    aiTheme: "missing",
    aiReasonCode: "inferredFromPhoto",
    aiEvidenceQuote: "維修部由銘牌相片辨識型號為 FXAQ25PVE 並直接補齊確認",
  },
  {
    targetId: "d2222222-3333-4444-8555-666677778888",
    targetKind: "returnItem",
    caseAlias: "CASE-0043",
    fieldKey: "completedAt",
    summaryText: "退回原因：完工時間早於到場時間需現場確認",
    evidenceSnippet:
      "到場時間記為 14:30，但完工時間誤填 13:45，與大堂出入簽收記錄不符，請核對實際離場時間。",
    recordedAt: "2026-11-27T04:05:00.000Z",
    aiTheme: "interpretation",
    aiReasonCode: "timeDiscrepancy",
    aiEvidenceQuote: "到場時間記為 14:30，但完工時間誤填 13:45",
  },
];

export const MOCK_INVALID_TELEMETRY_EVENTS_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_TELEMETRY_EVENTS",
  message: "遙測事件格式無效或超出時間窗口。",
  requestId: "req-mock-400-telemetry-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [
      {
        fieldKey: "events",
        itemId: null,
        reason: "timestamp out of [-7d, +60s] window or invalid event fields",
      },
    ],
  },
};

export const MOCK_TELEMETRY_DAILY_BUDGET_EXCEEDED_ERROR: ErrorEnvelope = {
  errorCode: "TELEMETRY_DAILY_BUDGET_EXCEEDED",
  message: "今日遙測記錄已達上限，已略過新事件。",
  requestId: "req-mock-429-telemetry-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_RESEARCH_ADMIN_ONLY_ERROR: ErrorEnvelope = {
  errorCode: "RESEARCH_ADMIN_ONLY",
  message: "此功能僅限授權研究管理員存取。",
  requestId: "req-mock-403-research-admin-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_CODING_TARGET_NOT_FOUND_ERROR: ErrorEnvelope = {
  errorCode: "CODING_TARGET_NOT_FOUND",
  message: "找不到指定的交接記錄。",
  requestId: "req-mock-404-coding-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_INVALID_EXPORT_RANGE_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_EXPORT_RANGE",
  message: "請選擇 1 至 366 日的有效匯出期間。",
  requestId: "req-mock-400-export-range-0001",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [
      {
        fieldKey: "from",
        itemId: null,
        reason: "date range must be valid YYYY-MM-DD and span 1..366 days",
      },
    ],
  },
};

const MOCK_EXCLUDED_PERSONAL_FIELDS = [
  "customer",
  "contact",
  "occupant",
  "phone",
  "address",
  "tower",
  "floor",
  "flat",
  "customerSignature",
  "rawNotes",
];

const MOCK_OCEL2_PAYLOAD: Ocel2PayloadV1 = {
  objectTypes: ["case", "quotation", "invoice", "photo", "staff"],
  eventTypes: [
    "case.created",
    "case.submitted",
    "case.inPlaceCorrected",
    "case.confirmed",
  ],
  objects: [
    {
      id: "CASE-0042",
      type: "case",
      attributes: {
        role: null,
        source: "worker",
        customerType: "property",
        coverage: "expired",
      },
    },
    {
      id: "STAFF-W01",
      type: "staff",
      attributes: {
        role: "worker",
        source: null,
        customerType: null,
        coverage: null,
      },
    },
    {
      id: "STAFF-O01",
      type: "staff",
      attributes: {
        role: "office",
        source: null,
        customerType: null,
        coverage: null,
      },
    },
  ],
  events: [
    {
      id: "evt-ocel2-0001",
      type: "case.submitted",
      time: "2026-11-27T02:30:00.000Z",
      relationships: [
        { objectId: "CASE-0042", qualifier: "subject" },
        { objectId: "STAFF-W01", qualifier: "actor" },
      ],
      attributes: {
        fieldKey: null,
        reasonCode: null,
      },
    },
    {
      id: "evt-ocel2-0002",
      type: "case.inPlaceCorrected",
      time: "2026-11-27T03:10:00.000Z",
      relationships: [
        { objectId: "CASE-0042", qualifier: "subject" },
        { objectId: "STAFF-O01", qualifier: "actor" },
      ],
      attributes: {
        fieldKey: "model",
        reasonCode: "inferredFromPhoto",
      },
    },
  ],
};

const MOCK_CORRECTION_TRIPLES_PAYLOAD: CorrectionTripleExportRowV1[] = [
  {
    tripleId: "c7a12345-8888-4999-a000-111122223333",
    caseAlias: "CASE-0042",
    workerAlias: "STAFF-W01",
    officeAlias: "STAFF-O01",
    fieldKey: "model",
    preset: 8,
    customerType: "property",
    coverage: "expired",
    photoCount: 2,
    workerOriginalRedacted: "",
    officeFinalRedacted: "FXAQ25PVE",
    reasonCode: "inferredFromPhoto",
    humanVerifiedTheme: "missing",
    correctedAt: "2026-11-27T03:10:00.000Z",
  },
];

const MOCK_EPISODES_PAYLOAD: EpisodeExportRowV1[] = [
  {
    episodeId: "ep-20261127-0042-r1",
    caseAlias: "CASE-0042",
    workerAlias: "STAFF-W01",
    submissionRound: 1,
    submittedAt: "2026-11-27T02:30:00.000Z",
    dailySequence: 3,
    isLateShift: false,
    mrtArm: "check",
    checkShown: true,
    frictionZScore: 0.42,
    fillActiveMinutes: 6.5,
    effortRating: 4,
    fatigueRating: 3,
    returned: false,
    inPlaceCorrectionCount: 1,
    reviewCycleMinutes: 40,
  },
];

function makeMockDatasheet(
  datasetKind: ResearchDatasetKind,
  recordCount: number,
  knownLimitations: string[],
): DatasetDatasheetV1 {
  return {
    datasetKind,
    schemaVersion: "2.0.0",
    generatedAt: "2026-11-27T07:00:00.000Z",
    rangeFrom: "2026-10-29",
    rangeTo: "2026-11-27",
    excludeTest: true,
    recordCount,
    pseudonymizationMethod: "HMAC-SHA256 study-scoped alias",
    excludedPersonalFields: [...MOCK_EXCLUDED_PERSONAL_FIELDS],
    doubleCodedCount: 34,
    cohensKappa: 0.7912,
    knownLimitations,
  };
}

export const MOCK_OCEL2_EXPORT_RESPONSE: ResearchDatasetExportV1Response = {
  datasheet: makeMockDatasheet("ocel2", MOCK_OCEL2_PAYLOAD.events.length, [
    "僅包含已落地至事務發件箱（domain_events_outbox）之事件。",
    "所有人員與案件識別碼均經 HMAC-SHA256 單向化名處理。",
  ]),
  ocel2Payload: MOCK_OCEL2_PAYLOAD,
  correctionTriplesPayload: null,
  episodesPayload: null,
};

export const MOCK_CORRECTION_TRIPLES_EXPORT_RESPONSE: ResearchDatasetExportV1Response =
  {
    datasheet: makeMockDatasheet(
      "correctionTriples",
      MOCK_CORRECTION_TRIPLES_PAYLOAD.length,
      [
        "僅涵蓋維修部就地修正後已確認之案件，未確認草稿不計入。",
        "化名代碼在單一研究鹽值內穩定，仍須按內部保密規範保管。",
      ],
    ),
    ocel2Payload: null,
    correctionTriplesPayload: MOCK_CORRECTION_TRIPLES_PAYLOAD,
    episodesPayload: null,
  };

export const MOCK_EPISODES_EXPORT_RESPONSE: ResearchDatasetExportV1Response = {
  datasheet: makeMockDatasheet("episodes", MOCK_EPISODES_PAYLOAD.length, [
    "主觀負荷問卷（effortRating / fatigueRating）採抽樣彈出，未抽樣回合為 null。",
    "所有時長欄位均按真實自然經過分鐘計算。",
  ]),
  ocel2Payload: null,
  correctionTriplesPayload: null,
  episodesPayload: MOCK_EPISODES_PAYLOAD,
};

export const MOCK_INVALID_RESEARCH_93_RANGE_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_DATE_RANGE",
  message: "請選擇 1 至 93 日的期間。",
  requestId: "req-mock-400-range-93",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [{ fieldKey: "from", itemId: null, reason: "spanExceeds93Days" }],
  },
};

export const MOCK_INVALID_RESEARCH_366_RANGE_ERROR: ErrorEnvelope = {
  errorCode: "INVALID_DATE_RANGE",
  message: "請選擇 1 至 366 日的有效期間。",
  requestId: "req-mock-400-range-366",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [{ fieldKey: "from", itemId: null, reason: "spanExceeds366Days" }],
  },
};

export const MOCK_REFRESH_ALREADY_IN_PROGRESS_ERROR: ErrorEnvelope = {
  errorCode: "REFRESH_ALREADY_IN_PROGRESS",
  message: "相同期間的分析任務正在計算中，請稍候刷新查看。",
  requestId: "req-mock-429-refresh",
  details: {
    caseId: null,
    expectedServerVersion: null,
    currentServerVersion: null,
    invalidFields: [],
  },
};

export const MOCK_RESEARCH_OVERVIEW_RESPONSE: ResearchOverviewV1Response = {
  rangeFrom: "2026-10-29",
  rangeTo: "2026-11-27",
  computedAt: "2026-11-27T07:02:00.000Z",
  dataHealth: {
    telemetryCoverageRate: 0.9375,
    totalEpisodes: 48,
    activeWorkerCount: 5,
    surveyResponseRate: 0.75,
    missingTimingCount: 3,
    warnings: [
      "有 3 次提交因舊版頁面未升級而缺少步驟停留時間。",
    ],
  },
  northStarKpis: {
    firstPassYield: {
      label: "首次通過率",
      unit: "ratio",
      currentValue: 0.7917,
      previousPeriodValue: 0.7273,
      deltaValue: 0.0644,
      deltaDirection: "up",
      isImprovement: true,
      sampleSize: 48,
      weeklySparkline: [
        { weekStart: "2026-10-05", value: 0.6667, n: 9 },
        { weekStart: "2026-10-12", value: 0.7, n: 10 },
        { weekStart: "2026-10-19", value: 0.6923, n: 13 },
        { weekStart: "2026-10-26", value: 0.7273, n: 11 },
        { weekStart: "2026-11-02", value: 0.7273, n: 11 },
        { weekStart: "2026-11-09", value: 0.75, n: 12 },
        { weekStart: "2026-11-16", value: 0.8462, n: 13 },
        { weekStart: "2026-11-23", value: 0.8333, n: 12 },
      ],
    },
    submitToConfirmMinutes: {
      label: "提交→確認中位耗時",
      unit: "minutes",
      currentValue: 165,
      previousPeriodValue: 210,
      deltaValue: -45,
      deltaDirection: "down",
      isImprovement: true,
      sampleSize: 44,
      weeklySparkline: [
        { weekStart: "2026-10-05", value: 245, n: 8 },
        { weekStart: "2026-10-12", value: 232, n: 9 },
        { weekStart: "2026-10-19", value: 224, n: 11 },
        { weekStart: "2026-10-26", value: 210, n: 10 },
        { weekStart: "2026-11-02", value: 215, n: 10 },
        { weekStart: "2026-11-09", value: 190, n: 11 },
        { weekStart: "2026-11-16", value: 155, n: 12 },
        { weekStart: "2026-11-23", value: 148, n: 11 },
      ],
    },
    fieldToInvoiceHours: {
      label: "現場完工→簽發發票中位時數",
      unit: "hours",
      currentValue: 38.5,
      previousPeriodValue: 46.0,
      deltaValue: -7.5,
      deltaDirection: "down",
      isImprovement: true,
      sampleSize: 39,
      weeklySparkline: [
        { weekStart: "2026-10-05", value: 52.4, n: 7 },
        { weekStart: "2026-10-12", value: 49.8, n: 8 },
        { weekStart: "2026-10-19", value: 48.1, n: 10 },
        { weekStart: "2026-10-26", value: 46.0, n: 9 },
        { weekStart: "2026-11-02", value: 47.2, n: 9 },
        { weekStart: "2026-11-09", value: 42.0, n: 10 },
        { weekStart: "2026-11-16", value: 36.8, n: 10 },
        { weekStart: "2026-11-23", value: 35.1, n: 10 },
      ],
    },
    returnedEpisodeCount: {
      label: "期間退回補交次數",
      unit: "count",
      currentValue: 10,
      previousPeriodValue: 14,
      deltaValue: -4,
      deltaDirection: "down",
      isImprovement: true,
      sampleSize: 48,
      weeklySparkline: [
        { weekStart: "2026-10-05", value: 5, n: 9 },
        { weekStart: "2026-10-12", value: 4, n: 10 },
        { weekStart: "2026-10-19", value: 4, n: 13 },
        { weekStart: "2026-10-26", value: 3, n: 11 },
        { weekStart: "2026-11-02", value: 4, n: 11 },
        { weekStart: "2026-11-09", value: 3, n: 12 },
        { weekStart: "2026-11-16", value: 2, n: 13 },
        { weekStart: "2026-11-23", value: 1, n: 12 },
      ],
    },
  },
  weeklyInsights: [
    {
      id: "insight-bottleneck",
      headline: "最大耗時環節集中在「已確認 → 簽發發票 PDF」",
      plainDetail:
        "該環節中位耗時為 230 分鐘，佔整體內部流轉時間 58%，建議開啟每日 09:00 待出單匯總提醒。",
      sampleSize: 39,
      evidenceLevel: "moderate",
      targetTab: "processMap",
    },
    {
      id: "insight-in-place",
      headline: "維修部就地補全設備型號減少了 7 次潛在退單",
      plainDetail:
        "期間共有 7 張服務單由維修部對照銘牌相片直接補全 model 欄位並確認，免除了師傅重複補交。",
      sampleSize: 44,
      evidenceLevel: "moderate",
      targetTab: "codings",
    },
    {
      id: "insight-mrt-check",
      headline: "提交前核對卡組退回率呈下降趨勢，尚待累積樣本",
      plainDetail:
        "目前已累積 48 筆隨機分組樣本，核對卡組退回率低約 4.8 個百分點，可於研究實驗室追蹤貝葉斯後驗分佈。",
      sampleSize: 48,
      evidenceLevel: "preliminary",
      targetTab: "laboratory",
    },
  ],
};

export const MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE: ResearchOverviewV1Response = {
  rangeFrom: "2026-10-29",
  rangeTo: "2026-11-27",
  computedAt: "2026-11-27T07:02:00.000Z",
  dataHealth: {
    telemetryCoverageRate: null,
    totalEpisodes: 0,
    activeWorkerCount: 0,
    surveyResponseRate: null,
    missingTimingCount: 0,
    warnings: [],
  },
  northStarKpis: {
    firstPassYield: {
      label: "首次通過率",
      unit: "ratio",
      currentValue: null,
      previousPeriodValue: null,
      deltaValue: null,
      deltaDirection: "unavailable",
      isImprovement: null,
      sampleSize: 0,
      weeklySparkline: [],
    },
    submitToConfirmMinutes: {
      label: "提交→確認中位耗時",
      unit: "minutes",
      currentValue: null,
      previousPeriodValue: null,
      deltaValue: null,
      deltaDirection: "unavailable",
      isImprovement: null,
      sampleSize: 0,
      weeklySparkline: [],
    },
    fieldToInvoiceHours: {
      label: "現場完工→簽發發票中位時數",
      unit: "hours",
      currentValue: null,
      previousPeriodValue: null,
      deltaValue: null,
      deltaDirection: "unavailable",
      isImprovement: null,
      sampleSize: 0,
      weeklySparkline: [],
    },
    returnedEpisodeCount: {
      label: "期間退回補交次數",
      unit: "count",
      currentValue: 0,
      previousPeriodValue: null,
      deltaValue: null,
      deltaDirection: "unavailable",
      isImprovement: null,
      sampleSize: 0,
      weeklySparkline: [],
    },
  },
  weeklyInsights: [],
};

export const MOCK_RESEARCH_PROCESS_MAP_RESPONSE: ResearchProcessMapV1Response = {
  dfgNodes: [
    { nodeId: "fieldFill", label: "現場填單", caseCount: 48, activeStayingCount: 2 },
    { nodeId: "submitted", label: "已提交待覆核", caseCount: 46, activeStayingCount: 4 },
    { nodeId: "returned", label: "退回師傅補充", caseCount: 10, activeStayingCount: 3 },
    { nodeId: "confirmed", label: "維修部已確認", caseCount: 39, activeStayingCount: 2 },
    { nodeId: "issued", label: "已簽發報價/發票", caseCount: 37, activeStayingCount: 0 },
  ],
  dfgEdges: [
    {
      edgeId: "fieldFill->submitted",
      sourceNodeId: "fieldFill",
      targetNodeId: "submitted",
      transitionCount: 46,
      medianMinutes: 28,
      p90Minutes: 85,
      isBottleneck: false,
      isReturnLoop: false,
      topReasons: [],
      topFields: [{ fieldKey: "photos", count: 6 }],
      sampleCaseAliases: ["CASE-0008", "CASE-0014", "CASE-0022"],
    },
    {
      edgeId: "submitted->confirmed",
      sourceNodeId: "submitted",
      targetNodeId: "confirmed",
      transitionCount: 39,
      medianMinutes: 112,
      p90Minutes: 260,
      isBottleneck: false,
      isReturnLoop: false,
      topReasons: [],
      topFields: [{ fieldKey: "model", count: 7 }],
      sampleCaseAliases: ["CASE-0011", "CASE-0027", "CASE-0042"],
    },
    {
      edgeId: "submitted->returned",
      sourceNodeId: "submitted",
      targetNodeId: "returned",
      transitionCount: 10,
      medianMinutes: 75,
      p90Minutes: 195,
      isBottleneck: false,
      isReturnLoop: true,
      topReasons: [
        { reasonCode: "blurryPhoto", count: 5 },
        { reasonCode: "timeDiscrepancy", count: 3 },
        { reasonCode: "missingPhoto", count: 2 },
      ],
      topFields: [
        { fieldKey: "photos", count: 5 },
        { fieldKey: "completedAt", count: 3 },
        { fieldKey: "model", count: 2 },
      ],
      sampleCaseAliases: ["CASE-0018", "CASE-0029", "CASE-0041"],
    },
    {
      edgeId: "returned->submitted",
      sourceNodeId: "returned",
      targetNodeId: "submitted",
      transitionCount: 7,
      medianMinutes: 145,
      p90Minutes: 390,
      isBottleneck: false,
      isReturnLoop: true,
      topReasons: [
        { reasonCode: "blurryPhoto", count: 4 },
        { reasonCode: "timeDiscrepancy", count: 2 },
      ],
      topFields: [
        { fieldKey: "photos", count: 4 },
        { fieldKey: "completedAt", count: 2 },
      ],
      sampleCaseAliases: ["CASE-0018", "CASE-0029"],
    },
    {
      edgeId: "confirmed->issued",
      sourceNodeId: "confirmed",
      targetNodeId: "issued",
      transitionCount: 37,
      medianMinutes: 230,
      p90Minutes: 510,
      isBottleneck: true,
      isReturnLoop: false,
      topReasons: [],
      topFields: [{ fieldKey: "invoiceRef", count: 4 }],
      sampleCaseAliases: ["CASE-0012", "CASE-0035", "CASE-0040"],
    },
  ],
  variants: [
    {
      pathLabels: ["現場填單", "已提交待覆核", "維修部已確認", "已簽發報價/發票"],
      caseCount: 30,
      shareRatio: 0.6522,
      isConformingIdealPath: true,
    },
    {
      pathLabels: [
        "現場填單",
        "已提交待覆核",
        "退回師傅補充",
        "已提交待覆核",
        "維修部已確認",
        "已簽發報價/發票",
      ],
      caseCount: 7,
      shareRatio: 0.1522,
      isConformingIdealPath: false,
    },
    {
      pathLabels: ["現場填單", "已提交待覆核", "退回師傅補充"],
      caseCount: 3,
      shareRatio: 0.0652,
      isConformingIdealPath: false,
    },
  ],
  spcControlChart: {
    metricName: "週度服務單退回率 (p-chart)",
    centerLine: 0.2083,
    points: [
      {
        weekStart: "2026-10-19",
        totalSubmissions: 22,
        returnedCount: 10,
        returnRate: 0.4545,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.448,
        limitMethod: "normal3Sigma",
        lowSampleWarning: false,
        outOfControl: true,
      },
      {
        weekStart: "2026-10-26",
        totalSubmissions: 21,
        returnedCount: 5,
        returnRate: 0.2381,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.454,
        limitMethod: "normal3Sigma",
        lowSampleWarning: false,
        outOfControl: false,
      },
      {
        weekStart: "2026-11-02",
        totalSubmissions: 11,
        returnedCount: 4,
        returnRate: 0.3636,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.5455,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
        outOfControl: false,
      },
      {
        weekStart: "2026-11-09",
        totalSubmissions: 12,
        returnedCount: 3,
        returnRate: 0.25,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.5,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
        outOfControl: false,
      },
      {
        weekStart: "2026-11-16",
        totalSubmissions: 13,
        returnedCount: 2,
        returnRate: 0.1538,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.4615,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
        outOfControl: false,
      },
      {
        weekStart: "2026-11-23",
        totalSubmissions: 12,
        returnedCount: 1,
        returnRate: 0.0833,
        lowerControlLimit: 0.0,
        upperControlLimit: 0.5,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
        outOfControl: false,
      },
    ],
  },
  survivalCurve: {
    totalSubmittedCases: 46,
    confirmedEventCount: 39,
    rightCensoredCount: 7,
    medianSurvivalHours: 2.75,
    steps: [
      { elapsedHours: 0.0, unconfirmedProbability: 1.0, atRiskCount: 46, censoredAtStepCount: 0 },
      { elapsedHours: 1.0, unconfirmedProbability: 0.8043, atRiskCount: 37, censoredAtStepCount: 0 },
      { elapsedHours: 2.0, unconfirmedProbability: 0.6087, atRiskCount: 28, censoredAtStepCount: 3 },
      { elapsedHours: 3.0, unconfirmedProbability: 0.4348, atRiskCount: 19, censoredAtStepCount: 0 },
      { elapsedHours: 4.0, unconfirmedProbability: 0.2435, atRiskCount: 11, censoredAtStepCount: 4 },
      { elapsedHours: 8.0, unconfirmedProbability: 0.1304, atRiskCount: 6, censoredAtStepCount: 0 },
    ],
  },
};

export const MOCK_RESEARCH_PROCESS_MAP_EMPTY_RESPONSE: ResearchProcessMapV1Response = {
  dfgNodes: [],
  dfgEdges: [],
  variants: [],
  spcControlChart: {
    metricName: "週度服務單退回率 (p-chart)",
    centerLine: null,
    points: [],
  },
  survivalCurve: {
    totalSubmittedCases: 0,
    confirmedEventCount: 0,
    rightCensoredCount: 0,
    medianSurvivalHours: null,
    steps: [],
  },
};

export const MOCK_RESEARCH_LABORATORY_READY_RESPONSE: ResearchLaboratoryV1Response = {
  snapshotStatus: "ready",
  algoVersion: "pymc-lgbm-2.0.0",
  computedAt: "2026-11-27T02:00:00.000Z",
  hypotheses: [
    {
      hypothesisCode: "H1",
      title: "互動摩擦指數對退回機率的影響",
      currentSampleSize: 48,
      targetSampleSize: 100,
      evidenceLevel: "moderate",
      plainSummary:
        "已有 48/100 筆樣本：互動摩擦每增加 1 個標準差，退回機率平均上升 6.2 個百分點（95% 可信區間 +1.4% 至 +11.1%，同向後驗概率 94.1%）。",
      posteriorMeanEffect: 0.062,
      hdi95Lower: 0.014,
      hdi95Upper: 0.111,
      posteriorDirectionProb: 0.941,
    },
    {
      hypothesisCode: "H2",
      title: "主觀心智負荷的中介效應",
      currentSampleSize: 36,
      targetSampleSize: 100,
      evidenceLevel: "preliminary",
      plainSummary:
        "已有 36/100 筆含主觀問卷樣本：心智負荷中介路徑呈正向趨勢（95% 可信區間 -0.8% 至 +5.4%），仍需擴大問卷樣本。",
      posteriorMeanEffect: 0.023,
      hdi95Lower: -0.008,
      hdi95Upper: 0.054,
      posteriorDirectionProb: 0.865,
    },
    {
      hypothesisCode: "H3",
      title: "晚班與連單疲勞的調節效應",
      currentSampleSize: 48,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary:
        "已有 48/120 筆樣本：晚班連單交互項區間較寬（95% 可信區間 -3.1% 至 +7.9%），暫不足以作穩定推論。",
      posteriorMeanEffect: 0.024,
      hdi95Lower: -0.031,
      hdi95Upper: 0.079,
      posteriorDirectionProb: 0.712,
    },
    {
      hypothesisCode: "H4",
      title: "提交前核對卡對退回率的影響",
      currentSampleSize: 48,
      targetSampleSize: 120,
      evidenceLevel: "preliminary",
      plainSummary:
        "已有 48/120 筆隨機分組樣本：顯示核對卡時退回率平均低約 4.8 個百分點（95% 可信區間 -13.2% 至 +3.5%，有效後驗概率 82.4%），仍需繼續累積樣本。",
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
    deploymentMode: "shadowOnly",
    modelVersion: "lgbm-shadow-0.1.0",
    evaluatedCaseCount: 48,
    promotionThresholdCases: 200,
    aucRoc: null,
    brierScore: null,
    readyForMrtPromotion: false,
    calibrationBins: [],
    topShapFeatures: [
      {
        featureName: "missingModelWithReplacePreset",
        plainLabel: "更換類項目未填寫設備型號",
        meanAbsShap: 0.412,
      },
      {
        featureName: "photoCountBelowTwo",
        plainLabel: "現場相片少於 2 張",
        meanAbsShap: 0.318,
      },
      {
        featureName: "lateShiftDailySeqGe4",
        plainLabel: "晚班且當日第 4 張以上服務單",
        meanAbsShap: 0.205,
      },
    ],
  },
};

export const MOCK_RESEARCH_LABORATORY_MRT_ARM_RESPONSE: ResearchLaboratoryV1Response = {
  ...MOCK_RESEARCH_LABORATORY_READY_RESPONSE,
  shadowRiskModel: {
    deploymentMode: "mrtArm",
    modelVersion: "lgbm-shadow-1.2.0",
    evaluatedCaseCount: 236,
    promotionThresholdCases: 200,
    aucRoc: 0.784,
    brierScore: 0.142,
    readyForMrtPromotion: true,
    calibrationBins: [
      { binIndex: 1, meanPredictedProb: 0.08, observedReturnRate: 0.07, count: 64 },
      { binIndex: 2, meanPredictedProb: 0.21, observedReturnRate: 0.19, count: 58 },
      { binIndex: 3, meanPredictedProb: 0.38, observedReturnRate: 0.41, count: 49 },
      { binIndex: 4, meanPredictedProb: 0.56, observedReturnRate: 0.54, count: 38 },
      { binIndex: 5, meanPredictedProb: 0.77, observedReturnRate: 0.74, count: 27 },
    ],
    topShapFeatures: [
      {
        featureName: "missingModelWithReplacePreset",
        plainLabel: "更換類項目未填寫設備型號",
        meanAbsShap: 0.412,
      },
      {
        featureName: "photoCountBelowTwo",
        plainLabel: "現場相片少於 2 張",
        meanAbsShap: 0.318,
      },
      {
        featureName: "lateShiftDailySeqGe4",
        plainLabel: "晚班且當日第 4 張以上服務單",
        meanAbsShap: 0.205,
      },
    ],
  },
};

export const MOCK_RESEARCH_LABORATORY_PENDING_RESPONSE: ResearchLaboratoryV1Response = {
  snapshotStatus: "pendingBatch",
  algoVersion: "pymc-lgbm-2.0.0",
  computedAt: null,
  hypotheses: [
    {
      hypothesisCode: "H1",
      title: "互動摩擦指數對退回機率的影響",
      currentSampleSize: 22,
      targetSampleSize: 100,
      evidenceLevel: "insufficient",
      plainSummary: "正在等待夜間 Python 批處理快照完成，目前已收集 22/100 筆樣本。",
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H2",
      title: "主觀心智負荷的中介效應",
      currentSampleSize: 16,
      targetSampleSize: 100,
      evidenceLevel: "insufficient",
      plainSummary: "正在等待夜間 Python 批處理快照完成，目前已收集 16/100 筆問卷樣本。",
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H3",
      title: "晚班與連單疲勞的調節效應",
      currentSampleSize: 22,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary: "正在等待夜間 Python 批處理快照完成，目前已收集 22/120 筆樣本。",
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H4",
      title: "提交前核對卡對退回率的影響",
      currentSampleSize: 22,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary: "正在等待夜間 Python 批處理快照完成，目前已收集 22/120 筆隨機分組樣本。",
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
  ],
  mrtSummary: {
    controlCount: 11,
    controlReturnRate: null,
    checkCardCount: 11,
    checkCardReturnRate: null,
  },
  shadowRiskModel: {
    deploymentMode: "shadowOnly",
    modelVersion: "lgbm-shadow-0.1.0",
    evaluatedCaseCount: 22,
    promotionThresholdCases: 200,
    aucRoc: null,
    brierScore: null,
    readyForMrtPromotion: false,
    calibrationBins: [],
    topShapFeatures: [],
  },
};

export const MOCK_RESEARCH_LABORATORY_EMPTY_RESPONSE: ResearchLaboratoryV1Response = {
  snapshotStatus: "pendingBatch",
  algoVersion: "pymc-lgbm-2.0.0",
  computedAt: null,
  hypotheses: [],
  mrtSummary: {
    controlCount: 0,
    controlReturnRate: null,
    checkCardCount: 0,
    checkCardReturnRate: null,
  },
  shadowRiskModel: {
    deploymentMode: "shadowOnly",
    modelVersion: "lgbm-shadow-0.1.0",
    evaluatedCaseCount: 0,
    promotionThresholdCases: 200,
    aucRoc: null,
    brierScore: null,
    readyForMrtPromotion: false,
    calibrationBins: [],
    topShapFeatures: [],
  },
};

export const MOCK_RESEARCH_SNAPSHOT_REFRESH_RESPONSE: ResearchSnapshotRefreshV1Response = {
  jobId: "8899aabb-ccdd-4eef-8001-223344556677",
  status: "queued",
  requestedAt: "2026-11-27T07:05:00.000Z",
  dispatchMode: "webhookDispatched",
};
