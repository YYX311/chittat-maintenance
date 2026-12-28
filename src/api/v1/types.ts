export type CaseStatus =
  | "editing"
  | "submitted"
  | "needsInfo"
  | "draft"
  | "revision"
  | "approved"
  | "issued";

export type CaseSource = "worker" | "office";

export type StaffRole = "worker" | "office" | "manager";

export type CustomerType = "property" | "owner";

export type CoverageMode = "unknown" | "contract" | "expired" | "none";

export type FieldKey =
  | "date"
  | "address"
  | "tower"
  | "floor"
  | "flat"
  | "customerType"
  | "customer"
  | "contact"
  | "occupant"
  | "phone"
  | "contractRef"
  | "brand"
  | "coverage"
  | "coverageNotes"
  | "material"
  | "notes"
  | "startedAt"
  | "completedAt"
  | "serviceRemark1"
  | "serviceRemark2"
  | "serviceRemark3"
  | "projectId"
  | "projectCode"
  | "projectName"
  | "remark"
  | "remarkTemplate"
  | "paymentTerms"
  | "ledger"
  | "invoiceDate"
  | "invoiceRef"
  | "discountAmount"
  | "chargeAmount"
  | "items"
  | "preset"
  | "description"
  | "model"
  | "qty"
  | "unit"
  | "reference"
  | "price"
  | "photos";

export type ReturnReasonCode =
  | "missingPhoto"
  | "blurryPhoto"
  | "equipmentMismatch"
  | "quantityDiscrepancy"
  | "unclearDescription"
  | "timeDiscrepancy"
  | "locationMismatch"
  | "customerRequestChanged"
  | "other";

export type CorrectionReasonCode =
  | "typoCleanup"
  | "inferredFromPhoto"
  | "customerMasterAligned"
  | "unitQuantityNormalized"
  | "wordingRefined"
  | "other";

export type BallOwnerRole = "worker" | "office" | "none";

export type NextActionCode =
  | "completeAndSubmit"
  | "reviewCase"
  | "confirmOrReturn"
  | "fixReturnedFields"
  | "issueDocuments"
  | "none";

export type PriceCatalogCategory =
  | "inspect"
  | "replace"
  | "purchase"
  | "clean"
  | "other";

export type DocumentKind = "service" | "confirmation" | "quotation" | "invoice";

export type WorkspaceStatusFilter = "all" | CaseStatus;

export interface InvalidFieldDetail {
  fieldKey: string;
  itemId: string | null;
  reason: string;
}

export interface ErrorDetails {
  caseId: string | null;
  expectedServerVersion: number | null;
  currentServerVersion: number | null;
  invalidFields: InvalidFieldDetail[];
}

export interface ErrorEnvelope {
  errorCode: string;
  message: string;
  requestId: string;
  details: ErrorDetails;
}

export interface BallState {
  ballOwnerRole: BallOwnerRole;
  ballOwnerUserId: string | null;
  ballOwnerName: string | null;
  stageLabel: string;
  stageEnteredAt: string;
  waitingMinutes: number;
  nextActionCode: NextActionCode;
  nextActionLabel: string;
}

export interface WorkItem {
  id: string;
  preset: number;
  description: string;
  model: string;
  brand: string;
  unit: string;
  reference: string;
  qty: number;
  price: string | null;
}

export interface CasePhoto {
  id: string;
  assetKey: string;
  sha256: string | null;
  name: string;
  caption: string;
  url: string;
  capturedAt: string | null;
}

export interface FeedbackItem {
  id: string;
  submissionRound: number;
  fieldKey: FieldKey;
  itemId: string | null;
  photoId: string | null;
  reasonCode: ReturnReasonCode;
  instruction: string;
  createdByName: string;
  createdAt: string;
  addressed: boolean;
  workerReply: string;
  resolved: boolean;
  resolvedAt: string | null;
}

export interface InPlaceCorrection {
  id: string;
  fieldKey: FieldKey;
  itemId: string | null;
  workerOriginalValue: string;
  officeFinalValue: string;
  reasonCode: CorrectionReasonCode;
  correctedByName: string;
  correctedAt: string;
}

export interface ServiceRevisionMeta {
  rev: number;
  at: string;
  assetUrl: string | null;
}

export interface ConfirmationRevisionMeta {
  rev: number;
  at: string;
  confirmedByName: string;
}

export interface IssuedDocumentMeta {
  kind: DocumentKind;
  rev: number;
  fileName: string;
  assetUrl: string;
  generatedAt: string;
}

export interface VersionMeta {
  serviceRevisions: ServiceRevisionMeta[];
  confirmationRevisions: ConfirmationRevisionMeta[];
  issuedDocuments: IssuedDocumentMeta[];
}

export interface WorkspaceStaffInfo {
  userId: string;
  staffCode: string;
  name: string;
  role: StaffRole;
  canWork: boolean;
  unreadNotificationCount: number;
}

export interface WorkspaceSummaryCounts {
  submitted: number;
  revision: number;
  draft: number;
  needsInfo: number;
  approvedPendingIssue: number;
}

export interface WorkspaceCaseSummary {
  id: string;
  entryNo: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  source: CaseSource;
  status: CaseStatus;
  serverVersion: number;
  date: string;
  address: string;
  tower: string;
  floor: string;
  flat: string;
  customer: string;
  technician: string;
  itemSummary: string;
  itemCount: number;
  photoCount: number;
  unresolvedFeedbackCount: number;
  updatedAt: string;
  ballState: BallState;
}

export interface WorkspaceProject {
  id: string;
  code: string;
  name: string;
  property: string;
  contractRef: string;
  coverage: CoverageMode;
  coverageNotes: string;
  brand: string;
  itemTerms: string;
  previousCodes: string[];
  active: boolean;
}

export interface PriceCatalogItem {
  preset: number;
  category: PriceCatalogCategory;
  titleZh: string;
  titleEn: string;
  unit: string;
  defaultUnitPrice: string;
  allowWorkerCustomPrice: boolean;
  autoApproveMaxQty: number;
  active: boolean;
}

export interface WorkspaceQueryParams {
  statusFilter?: WorkspaceStatusFilter;
}

export interface WorkspaceResponse {
  schemaVersion: 5;
  serverTime: string;
  staff: WorkspaceStaffInfo;
  summaryCounts: WorkspaceSummaryCounts;
  cases: WorkspaceCaseSummary[];
  projects: WorkspaceProject[];
  priceCatalog: PriceCatalogItem[];
}

export interface CreateCaseV1Request {
  clientId: string;
  date: string;
  customerType: CustomerType;
  address?: string;
  tower?: string;
  floor?: string;
  flat?: string;
  customer?: string;
  contact?: string;
  occupant?: string;
  phone?: string;
  projectId?: string | null;
  projectCode?: string;
}

export interface TimeConfirmedFlags {
  startedAt: boolean;
  completedAt: boolean;
}

export interface CaseDetailV1 {
  id: string;
  entryNo: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  source: CaseSource;
  status: CaseStatus;
  serverVersion: number;
  imported: boolean;
  owner: string;
  ownerUserId: string;
  technician: string;
  createdById: string;
  createdByName: string;
  lastEditedById: string | null;
  lastEditedByName: string | null;
  lastConfirmedById: string | null;
  lastConfirmedByName: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  issuedAt: string | null;
  date: string;
  customerType: CustomerType;
  address: string;
  tower: string;
  floor: string;
  flat: string;
  customer: string;
  contact: string;
  occupant: string;
  phone: string;
  projectId: string | null;
  projectCode: string;
  projectName: string;
  contractRef: string;
  brand: string;
  coverage: CoverageMode;
  coverageNotes: string;
  material: string;
  notes: string;
  startedAt: string;
  completedAt: string;
  timeConfirmed: TimeConfirmedFlags;
  serviceRemark1: string;
  serviceRemark2: string;
  serviceRemark3: string;
  remark: string;
  remarkTemplate: string;
  paymentTerms: string;
  invoiceDate: string;
  discountAmount: string | null;
  chargeAmount: string | null;
  priceDrafts: Record<string, string> | null;
  ledger: string[][];
  items: WorkItem[];
  photos: CasePhoto[];
  feedbackItems: FeedbackItem[];
  inPlaceCorrections: InPlaceCorrection[];
  ballState: BallState;
  versionMeta: VersionMeta;
}

export type ItemLevelReturnFieldKey =
  | "preset"
  | "description"
  | "model"
  | "brand"
  | "qty"
  | "unit"
  | "reference";

export type ReturnableFieldKey =
  | "date"
  | "address"
  | "tower"
  | "floor"
  | "flat"
  | "customerType"
  | "customer"
  | "contact"
  | "occupant"
  | "phone"
  | "brand"
  | "material"
  | "notes"
  | "startedAt"
  | "completedAt"
  | "serviceRemark1"
  | "serviceRemark2"
  | "serviceRemark3"
  | "items"
  | "preset"
  | "description"
  | "model"
  | "qty"
  | "unit"
  | "reference"
  | "photos";

export interface ReturnCaseItemInput {
  fieldKey: ReturnableFieldKey;
  itemId: string | null;
  photoId: string | null;
  reasonCode: ReturnReasonCode;
  instruction: string;
}

export interface ReturnCaseV1Request {
  serverVersion: number;
  items: ReturnCaseItemInput[];
}

export interface ReturnCaseV1Response {
  caseId: string;
  serviceNo: string;
  status: "needsInfo";
  serverVersion: number;
  updatedAt: string;
  ballState: BallState;
  feedbackItems: FeedbackItem[];
  notificationQueued: boolean;
}

export interface SubmitFeedbackResolutionInput {
  feedbackId: string;
  workerReply: string;
}

export interface SubmitCaseV1Request {
  serverVersion: number;
  resolutions: SubmitFeedbackResolutionInput[];
}

export interface SubmitCaseSurveyPrompt {
  shouldPrompt: boolean;
  caseVersion: number;
}

export interface SubmitCaseV1Response {
  caseId: string;
  serviceNo: string;
  status: "submitted";
  serverVersion: number;
  submissionRound: number;
  submittedAt: string;
  ballState: BallState;
  surveyPrompt: SubmitCaseSurveyPrompt;
}

export interface PatchCaseItemV1 {
  id: string;
  preset: number;
  description: string;
  model: string;
  brand: string;
  unit: string;
  reference: string;
  qty: number;
  price: string | null;
}

export interface PatchCasePhotoV1 {
  id: string;
  assetKey: string;
  name: string;
  caption: string;
}

export interface PatchCaseFieldsV1 {
  date?: string;
  address?: string;
  tower?: string;
  floor?: string;
  flat?: string;
  customerType?: CustomerType;
  customer?: string;
  contact?: string;
  occupant?: string;
  phone?: string;
  brand?: string;
  material?: string;
  notes?: string;
  serviceRemark1?: string;
  serviceRemark2?: string;
  serviceRemark3?: string;
  startedAt?: string;
  completedAt?: string;
  timeConfirmed?: TimeConfirmedFlags;
  items?: PatchCaseItemV1[];
  photos?: PatchCasePhotoV1[];
  projectId?: string | null;
  projectCode?: string;
  projectName?: string;
  contractRef?: string;
  coverage?: CoverageMode;
  coverageNotes?: string;
  remark?: string;
  remarkTemplate?: string;
  paymentTerms?: string;
  invoiceDate?: string;
  invoiceRef?: string;
  discountAmount?: string;
  chargeAmount?: string;
  priceDrafts?: Record<string, string>;
  ledger?: string[][];
}

export interface CorrectionReasonInputV1 {
  fieldKey: FieldKey;
  itemId: string | null;
  reasonCode: CorrectionReasonCode;
}

export interface PatchCaseV1Request {
  serverVersion: number;
  fields: PatchCaseFieldsV1;
  correctionReasons?: CorrectionReasonInputV1[];
}

export interface PendingCorrectionV1 {
  fieldKey: FieldKey;
  itemId: string | null;
  workerOriginalValue: string;
  currentDraftValue: string;
  reasonCode: CorrectionReasonCode;
}

export interface PatchCaseV1Response {
  caseId: string;
  serviceNo: string;
  status: CaseStatus;
  serverVersion: number;
  updatedAt: string;
  lastEditedById: string | null;
  lastEditedByName: string | null;
  ballState: BallState;
  pendingCorrections: PendingCorrectionV1[];
}

export interface ConfirmCaseV1Request {
  serverVersion: number;
}

export interface ConfirmCaseV1Response {
  caseId: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  status: "approved";
  serverVersion: number;
  approvedAt: string;
  confirmedByName: string;
  ballState: BallState;
  recordedCorrectionCount: number;
  workerNoticeQueued: boolean;
}

export interface GenerateDocumentV1Request {
  kind: DocumentKind;
  revision: number | null;
}

export interface GenerateDocumentV1Response {
  caseId: string;
  kind: DocumentKind;
  revision: number;
  fileName: string;
  assetKey: string;
  downloadUrl: string;
  byteSize: number;
  generatedAt: string;
  caseStatus: CaseStatus;
  serverVersion: number;
  ballState: BallState;
}

export type UploadCaseAssetMimeType = "image/jpeg" | "image/png" | "image/webp";

export interface UploadCaseAssetV1Input {
  file: File | Blob;
  fileName?: string;
  sha256: string;
  originalByteSize?: number;
  capturedAt?: string;
}

export interface UploadCaseAssetV1Response {
  assetKey: string;
  url: string;
  sha256: string;
  byteSize: number;
  mimeType: UploadCaseAssetMimeType;
  deduplicated: boolean;
}

export type SyncOperationKind =
  | "createCase"
  | "patchCase"
  | "submitCase"
  | "withdrawCase";

export interface SyncCreatePayloadV1 {
  date: string;
  customerType: CustomerType;
  address: string;
  tower: string;
  floor: string;
  flat: string;
  customer: string;
  contact: string;
  occupant: string;
  phone: string;
}

export interface SyncPatchPayloadV1 {
  fields: PatchCaseFieldsV1;
  correctionReasons: CorrectionReasonInputV1[];
}

export interface SyncSubmitPayloadV1 {
  resolutions: SubmitFeedbackResolutionInput[];
}

export interface SyncBatchOperationV1 {
  operationId: string;
  kind: SyncOperationKind;
  caseId: string;
  baseServerVersion: number | null;
  queuedAt: string;
  retryCount: number;
  createPayload: SyncCreatePayloadV1 | null;
  patchPayload: SyncPatchPayloadV1 | null;
  submitPayload: SyncSubmitPayloadV1 | null;
}

export interface SyncBatchV1Request {
  batchId: string;
  offlineDurationMs: number;
  operations: SyncBatchOperationV1[];
}

export type SyncOperationOutcome =
  | "applied"
  | "duplicate"
  | "conflict"
  | "rejected";

export interface SyncConflictingFieldV1 {
  fieldKey: FieldKey;
  itemId: string | null;
  clientValue: string;
  serverValue: string;
}

export interface SyncConflictDetailV1 {
  currentServerVersion: number;
  currentStatus: CaseStatus;
  lastEditedByName: string | null;
  updatedAt: string;
  conflictingFields: SyncConflictingFieldV1[];
}

export interface SyncBatchResultItemV1 {
  operationId: string;
  caseId: string;
  serviceNo: string | null;
  outcome: SyncOperationOutcome;
  newServerVersion: number | null;
  newStatus: CaseStatus | null;
  errorCode: string | null;
  errorMessage: string | null;
  conflictDetail: SyncConflictDetailV1 | null;
}

export interface SyncBatchV1Response {
  batchId: string;
  processedAt: string;
  appliedCount: number;
  conflictCount: number;
  rejectedCount: number;
  results: SyncBatchResultItemV1[];
}

export type PushSubscriptionAction = "getPublicKey" | "upsert" | "unsubscribe";

export type PushPlatform = "ios" | "android" | "desktop" | "unknown";

export interface PushSubscriptionV1Request {
  action: PushSubscriptionAction;
  endpoint: string | null;
  p256dhKey: string | null;
  authKey: string | null;
  platform: PushPlatform;
  isStandalonePwa: boolean;
  dailyDigestEnabled: boolean;
}

export interface PushSubscriptionV1Response {
  vapidPublicKey: string;
  subscribed: boolean;
  subscriptionId: string | null;
  dailyDigestEnabled: boolean;
  iosAddToHomeScreenRequired: boolean;
}

export type NotificationKind =
  | "caseReturned"
  | "caseSubmitted"
  | "inPlaceCorrectionNotice"
  | "quoteApprovalNeeded"
  | "dailyOfficeDigest";

export interface StaffNotificationItemV1 {
  id: string;
  kind: NotificationKind;
  actionRequired: boolean;
  caseId: string | null;
  serviceNo: string | null;
  title: string;
  body: string;
  targetFieldKey: FieldKey | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsQueryV1 {
  unreadOnly?: "0" | "1";
  limit?: number;
  cursor?: string;
}

export interface NotificationsV1Response {
  unreadCount: number;
  actionRequiredUnreadCount: number;
  nextCursor: string | null;
  items: StaffNotificationItemV1[];
}

export interface MarkNotificationsReadV1Request {
  markAll: boolean;
  notificationIds: string[];
}

export interface MarkNotificationsReadV1Response {
  markedCount: number;
  remainingUnreadCount: number;
}

export type TelemetryEventName =
  | "form.stepLeave"
  | "form.validationBlock"
  | "form.fieldRefill"
  | "net.offline"
  | "net.reconnect"
  | "net.slowRequest"
  | "net.apiError"
  | "pwa.queuedOffline"
  | "check.assigned"
  | "check.shown"
  | "check.goField"
  | "check.confirmed"
  | "survey.shown"
  | "survey.effort"
  | "survey.fatigue"
  | "survey.skipped";

export type TelemetryStepKey =
  | "worker-basic"
  | "worker-work"
  | "worker-photo"
  | "worker-review"
  | "office-0"
  | "office-1"
  | "office-2"
  | "office-3"
  | "office-4"
  | "control"
  | "check";

export type ResearchPhase = "baseline" | "mrt" | "adaptive";

export interface TelemetryEventInputV1 {
  id: string;
  schemaVersion: 2;
  caseId: string;
  eventName: TelemetryEventName;
  occurredAtMs: number;
  stepKey: TelemetryStepKey | null;
  fieldKey: FieldKey | null;
  activeDurationMs: number | null;
  idleDurationMs?: number;
  hiddenDurationMs?: number;
  ratingValue: number | null;
  caseVersion: number | null;
  errorCode: string | null;
}

export interface ResearchTelemetryV1Request {
  studyId: "service-handover";
  events: TelemetryEventInputV1[];
}

export interface ResearchTelemetryV1Response {
  studyId: "service-handover";
  collectionActive: boolean;
  phase: ResearchPhase;
  recordedCount: number;
  deduplicatedCount: number;
}

export type CodingTargetKind = "returnItem" | "correctionTriple";

export type HumanTheme =
  | "missing"
  | "interpretation"
  | "coordination"
  | "other"
  | "unknown";

export interface HandoverCodingV1Request {
  targetId: string;
  targetKind: CodingTargetKind;
  humanTheme: HumanTheme;
  humanReasonCode: ReturnReasonCode | CorrectionReasonCode;
  aiQuoteVerified: boolean | null;
}

export interface AgreementStatsV1 {
  doubleCodedCount: number;
  exactMatchRate: number | null;
  cohensKappa: number | null;
  quoteVerificationRate: number | null;
}

export interface HandoverCodingV1Response {
  targetId: string;
  codedAt: string;
  agreementStats: AgreementStatsV1;
}

export type ResearchDatasetKind = "ocel2" | "correctionTriples" | "episodes";

export interface DatasetExportQueryV1 {
  periodId?: string;
  datasetKind: ResearchDatasetKind;
  from: string;
  to: string;
  excludeTest?: "0" | "1";
}

export interface DatasetDatasheetV1 {
  datasetKind: ResearchDatasetKind;
  schemaVersion: string;
  generatedAt: string;
  rangeFrom: string;
  rangeTo: string;
  excludeTest: boolean;
  recordCount: number;
  pseudonymizationMethod: string;
  excludedPersonalFields: string[];
  doubleCodedCount: number;
  cohensKappa: number | null;
  knownLimitations: string[];
}

export type Ocel2ObjectType =
  | "case"
  | "quotation"
  | "invoice"
  | "photo"
  | "staff";

export interface Ocel2ObjectAttributesV1 {
  role: string | null;
  source: string | null;
  customerType: string | null;
  coverage: string | null;
}

export interface Ocel2ObjectV1 {
  id: string;
  type: Ocel2ObjectType;
  attributes: Ocel2ObjectAttributesV1;
}

export interface Ocel2RelationshipV1 {
  objectId: string;
  qualifier: string;
}

export interface Ocel2EventAttributesV1 {
  fieldKey: string | null;
  reasonCode: string | null;
}

export interface Ocel2EventV1 {
  id: string;
  type: string;
  time: string;
  relationships: Ocel2RelationshipV1[];
  attributes: Ocel2EventAttributesV1;
}

export interface Ocel2PayloadV1 {
  objectTypes: string[];
  eventTypes: string[];
  objects: Ocel2ObjectV1[];
  events: Ocel2EventV1[];
}

export interface CorrectionTripleExportRowV1 {
  tripleId: string;
  caseAlias: string;
  workerAlias: string;
  officeAlias: string;
  fieldKey: FieldKey;
  preset: number | null;
  customerType: CustomerType;
  coverage: CoverageMode;
  photoCount: number;
  workerOriginalRedacted: string;
  officeFinalRedacted: string;
  reasonCode: CorrectionReasonCode;
  humanVerifiedTheme: HumanTheme | null;
  correctedAt: string;
}

export interface EpisodeExportRowV1 {
  episodeId: string;
  caseAlias: string;
  workerAlias: string;
  submissionRound: number;
  submittedAt: string;
  dailySequence: number;
  isLateShift: boolean;
  mrtArm: "control" | "check" | null;
  checkShown: boolean;
  frictionZScore: number;
  fillActiveMinutes: number | null;
  idleMinutes?: number | null;
  hiddenMinutes?: number | null;
  timingMethod?: "split30s" | "legacy" | "mixed" | "missing";
  reviewOutcome?: "confirm" | "return" | "withdraw" | null;
  effortRating: number | null;
  fatigueRating: number | null;
  returned: boolean;
  inPlaceCorrectionCount: number;
  reviewCycleMinutes: number | null;
}

export interface ResearchDatasetExportV1Response {
  datasheet: DatasetDatasheetV1;
  ocel2Payload: Ocel2PayloadV1 | null;
  correctionTriplesPayload: CorrectionTripleExportRowV1[] | null;
  episodesPayload: EpisodeExportRowV1[] | null;
}

export interface ResearchRangeQueryV1 {
  periodId?: string;
  from: string;
  to: string;
  excludeTest?: "0" | "1";
}

export type ResearchEvidenceLevel =
  | "strong"
  | "moderate"
  | "preliminary"
  | "insufficient";

export type ResearchInsightTargetTab =
  | "processMap"
  | "laboratory"
  | "codings";

export type KpiMetricUnit = "ratio" | "minutes" | "hours" | "count";

export type KpiDeltaDirection = "up" | "down" | "flat" | "unavailable";

export interface WeeklySparklinePointV1 {
  weekStart: string;
  value: number | null;
  n: number;
}

export interface KpiMetricCardV1 {
  label: string;
  unit: KpiMetricUnit;
  currentValue: number | null;
  previousPeriodValue: number | null;
  deltaValue: number | null;
  deltaDirection: KpiDeltaDirection;
  isImprovement: boolean | null;
  sampleSize: number;
  weeklySparkline: WeeklySparklinePointV1[];
}

export interface ResearchDataHealthV1 {
  firstReview?: { passed:number; returned:number };
  dailyEffort?: {
    responses: number;
    mean: number | null;
    days: Array<{ day: string; n: number; mean: number; reviewed: number; returned: number; correctedOrders: number }>;
  };
  fieldEvidence?: {
    reviewed: number;
    returned: number;
    codedReturns: number;
    correctedOrders: number;
    fields: Array<{ key: string; returned: number; corrected: number }>;
  };
  officeCorrections?: number;
  stepTime?: Array<{role:string; activeMs:number; idleMs:number; hiddenMs:number; segments:number; legacy:number}>;
  telemetryCoverageRate: number | null;
  totalEpisodes: number;
  activeWorkerCount: number;
  surveyResponseRate: number | null;
  missingTimingCount: number;
  warnings: string[];
}

export interface ResearchNorthStarKpisV1 {
  firstPassYield: KpiMetricCardV1;
  submitToConfirmMinutes: KpiMetricCardV1;
  fieldToInvoiceHours: KpiMetricCardV1;
  returnedEpisodeCount: KpiMetricCardV1;
}

export interface ResearchWeeklyInsightV1 {
  id: string;
  headline: string;
  plainDetail: string;
  sampleSize: number;
  evidenceLevel: ResearchEvidenceLevel;
  targetTab: ResearchInsightTargetTab;
}

export interface ResearchOverviewV1Response {
  officeIntake?: import("../../../lib/office-intake-metrics").OfficeIntakeMetrics;
  rangeFrom: string;
  rangeTo: string;
  computedAt: string;
  dataHealth: ResearchDataHealthV1;
  northStarKpis: ResearchNorthStarKpisV1;
  weeklyInsights: ResearchWeeklyInsightV1[];
}

export interface DfgNodeV1 {
  nodeId: string;
  label: string;
  caseCount: number;
  activeStayingCount: number;
}

export interface DfgEdgeReasonCountV1 {
  reasonCode: string;
  count: number;
}

export interface DfgEdgeFieldCountV1 {
  fieldKey: string;
  count: number;
}

export interface DfgEdgeV1 {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  transitionCount: number;
  medianMinutes: number;
  p90Minutes: number;
  isBottleneck: boolean;
  isReturnLoop: boolean;
  topReasons: DfgEdgeReasonCountV1[];
  topFields: DfgEdgeFieldCountV1[];
  sampleCaseAliases: string[];
}

export interface ProcessVariantV1 {
  pathLabels: string[];
  caseCount: number;
  shareRatio: number;
  isConformingIdealPath: boolean;
}

export type SpcLimitMethod = "exactBinomial" | "normal3Sigma" | "none";

export interface SpcControlPointV1 {
  weekStart: string;
  totalSubmissions: number;
  returnedCount: number;
  returnRate: number | null;
  lowerControlLimit: number | null;
  upperControlLimit: number | null;
  limitMethod: SpcLimitMethod;
  lowSampleWarning: boolean;
  outOfControl: boolean;
}

export interface SpcControlChartV1 {
  metricName: string;
  centerLine: number | null;
  points: SpcControlPointV1[];
}

export interface SurvivalCurveStepV1 {
  elapsedHours: number;
  unconfirmedProbability: number;
  atRiskCount: number;
  censoredAtStepCount: number;
}

export interface SurvivalCurveV1 {
  totalSubmittedCases: number;
  confirmedEventCount: number;
  rightCensoredCount: number;
  medianSurvivalHours: number | null;
  steps: SurvivalCurveStepV1[];
}

export interface ResearchProcessMapV1Response {
  dfgNodes: DfgNodeV1[];
  dfgEdges: DfgEdgeV1[];
  variants: ProcessVariantV1[];
  spcControlChart: SpcControlChartV1;
  survivalCurve: SurvivalCurveV1;
}

export type LaboratorySnapshotStatus = "ready" | "pendingBatch";

export type HypothesisCode = "H1" | "H2" | "H3" | "H4";

export interface ResearchHypothesisV1 {
  hypothesisCode: HypothesisCode;
  title: string;
  currentSampleSize: number;
  targetSampleSize: number;
  evidenceLevel: ResearchEvidenceLevel;
  plainSummary: string;
  posteriorMeanEffect: number | null;
  hdi95Lower: number | null;
  hdi95Upper: number | null;
  posteriorDirectionProb: number | null;
}

export interface ResearchMrtSummaryV1 {
  controlCount: number;
  controlReturnRate: number | null;
  checkCardCount: number;
  checkCardReturnRate: number | null;
}

export type ShadowModelDeploymentMode = "shadowOnly" | "mrtArm";

export interface CalibrationBinV1 {
  binIndex: number;
  meanPredictedProb: number;
  observedReturnRate: number;
  count: number;
}

export interface ShapFeatureImportanceV1 {
  featureName: string;
  plainLabel: string;
  meanAbsShap: number;
}

export interface ShadowRiskModelV1 {
  deploymentMode: ShadowModelDeploymentMode;
  modelVersion: string;
  evaluatedCaseCount: number;
  promotionThresholdCases: number;
  aucRoc: number | null;
  brierScore: number | null;
  readyForMrtPromotion: boolean;
  calibrationBins: CalibrationBinV1[];
  topShapFeatures: ShapFeatureImportanceV1[];
}

export interface ResearchLaboratoryV1Response {
  snapshotStatus: LaboratorySnapshotStatus;
  algoVersion: string;
  computedAt: string | null;
  hypotheses: ResearchHypothesisV1[];
  mrtSummary: ResearchMrtSummaryV1;
  shadowRiskModel: ShadowRiskModelV1;
}

export interface ResearchSnapshotRefreshV1Request {
  rangeFrom: string;
  rangeTo: string;
  excludeTest: boolean;
}

export type SnapshotRefreshStatus = "queued" | "running";

export type SnapshotRefreshDispatchMode =
  | "webhookDispatched"
  | "queuedForNextBatch"
  | "dockerWorkerClaimed";

export interface ResearchSnapshotRefreshV1Response {
  jobId: string;
  status: SnapshotRefreshStatus;
  requestedAt: string;
  dispatchMode: SnapshotRefreshDispatchMode;
}
