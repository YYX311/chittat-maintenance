import type { Staff } from "../access";
import { computeBallState, type BallStateV1 } from "./ball-state";
import { getPriceCatalogItem } from "./price-catalog";
import { MONEY_STRING_REGEX, type CaseStatusV1 } from "./schemas";

export type CoverageModeV1 = "unknown" | "contract" | "expired" | "none";
export type CustomerTypeV1 = "property" | "owner";

export interface WorkItemV1 {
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

export interface CasePhotoV1 {
  id: string;
  assetKey: string;
  sha256: string | null;
  name: string;
  caption: string;
  url: string;
  capturedAt: string | null;
}

export interface FeedbackItemV1 {
  id: string;
  submissionRound: number;
  fieldKey: string;
  itemId: string | null;
  photoId: string | null;
  reasonCode: string;
  instruction: string;
  createdByName: string;
  createdAt: string;
  addressed: boolean;
  workerReply: string;
  resolved: boolean;
  resolvedAt: string | null;
}

export interface InPlaceCorrectionV1 {
  id: string;
  fieldKey: string;
  itemId: string | null;
  workerOriginalValue: string;
  officeFinalValue: string;
  reasonCode: string;
  correctedByName: string;
  correctedAt: string;
}

export interface VersionMetaV1 {
  serviceRevisions: Array<{ rev: number; at: string; assetUrl: string | null }>;
  confirmationRevisions: Array<{ rev: number; at: string; confirmedByName: string }>;
  issuedDocuments: Array<{
    kind: "service" | "confirmation" | "quotation" | "invoice";
    rev: number;
    fileName: string;
    assetUrl: string;
    generatedAt: string;
  }>;
}

export interface CaseSummaryV1 {
  id: string;
  entryNo: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  source: "worker" | "office";
  status: CaseStatusV1;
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
  ballState: BallStateV1;
}

export interface CaseDetailV1 {
  id: string;
  entryNo: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  source: "worker" | "office";
  status: CaseStatusV1;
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
  customerType: CustomerTypeV1;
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
  coverage: CoverageModeV1;
  coverageNotes: string;
  material: string;
  notes: string;
  startedAt: string;
  completedAt: string;
  timeConfirmed: {
    startedAt: boolean;
    completedAt: boolean;
  };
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
  items: WorkItemV1[];
  photos: CasePhotoV1[];
  feedbackItems: FeedbackItemV1[];
  inPlaceCorrections: InPlaceCorrectionV1[];
  ballState: BallStateV1;
  versionMeta: VersionMetaV1;
}

export interface ProjectV1 {
  id: string;
  code: string;
  name: string;
  property: string;
  contractRef: string;
  coverage: CoverageModeV1;
  coverageNotes: string;
  brand: string;
  itemTerms: string;
  previousCodes: string[];
  active: boolean;
}

export interface CaseRowDb {
  id: string;
  owner_user_id: string;
  source: "worker" | "office";
  status: CaseStatusV1;
  row_version: number;
  entry_no: string | null;
  service_no: string | null;
  quote_ref: string | null;
  quote_revision: number;
  project_id: string | null;
  data: Record<string, unknown>;
  created_at: string | Date;
  updated_at: string | Date;
  stage_entered_at?: string | Date | null;
  unresolved_feedback_count?: number | null;
  has_feedback_rows?: boolean | null;
}

export interface CaseFeedbackRowDb {
  id: string;
  case_id: string;
  submission_round: number;
  field_key: string;
  item_id: string | null;
  photo_id: string | null;
  reason_code: string;
  instruction: string;
  created_by: string;
  created_by_name?: string | null;
  created_at: string | Date;
  addressed: boolean;
  worker_reply: string;
  resolved: boolean;
  resolved_at: string | Date | null;
}

export interface CaseCorrectionTripleRowDb {
  id: string;
  case_id: string;
  service_revision: number;
  confirmation_revision: number;
  field_key: string;
  item_id: string | null;
  worker_original_value: unknown;
  office_final_value: unknown;
  reason_code: string;
  office_user_id: string;
  corrected_by_name?: string | null;
  corrected_at: string | Date;
}

export interface CaseDocumentVersionRowDb {
  kind: string;
  revision: number;
  asset_key: string;
  created_at: string | Date;
}

export interface ProjectRowDb {
  id: string;
  code: string;
  name: string;
  details: Record<string, unknown> | null;
  active: boolean;
}

const VALID_COVERAGES = new Set<CoverageModeV1>(["unknown", "contract", "expired", "none"]);

const VALID_FIELD_KEYS = new Set<string>([
  "date", "address", "tower", "floor", "flat", "customerType", "customer", "contact",
  "occupant", "phone", "contractRef", "brand", "coverage", "coverageNotes", "material",
  "notes", "startedAt", "completedAt", "serviceRemark1", "serviceRemark2", "serviceRemark3",
  "projectId", "projectCode", "projectName", "remark", "remarkTemplate", "paymentTerms",
  "ledger", "invoiceDate", "invoiceRef", "discountAmount", "chargeAmount",
  "items", "preset", "description", "model", "qty", "unit", "reference", "price",
  "photos",
]);

const VALID_RETURN_REASONS = new Set<string>([
  "missingPhoto", "blurryPhoto", "equipmentMismatch", "quantityDiscrepancy",
  "unclearDescription", "timeDiscrepancy", "locationMismatch", "customerRequestChanged", "other",
]);

const VALID_CORRECTION_REASONS = new Set<string>([
  "typoCleanup", "inferredFromPhoto", "customerMasterAligned",
  "unitQuantityNormalized", "wordingRefined", "other",
]);

const SHA256_REGEX = /^[0-9a-f]{64}$/;

export function normalizeCoverageV1(value: unknown): CoverageModeV1 {
  if (typeof value === "string" && VALID_COVERAGES.has(value as CoverageModeV1)) {
    return value as CoverageModeV1;
  }
  return "unknown";
}

function toIsoUtc(value: unknown, fallback: Date): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallback.toISOString();
}

function toNullableIsoUtc(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return null;
}

function asString(value: unknown): string {
  return value == null ? "" : String(value);
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value);
  return text.length > 0 ? text : null;
}

function formatCentsToMoney(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const whole = Math.floor(safe / 100);
  const frac = safe % 100;
  return `${whole}.${String(frac).padStart(2, "0")}`;
}

function parseMoneyToCents(value: unknown): number | null {
  if (value === "" || value == null) return null;
  const str = String(value).trim();
  if (!MONEY_STRING_REGEX.test(str)) return null;
  const parsed = Number(str);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

function normalizeMoneyString(value: unknown, fallback: string): string {
  const cents = parseMoneyToCents(value);
  return cents == null ? fallback : formatCentsToMoney(cents);
}

function serializeItems(rawItems: unknown, redactCommercial: boolean) {
  const list = Array.isArray(rawItems) ? rawItems : [];
  const items: WorkItemV1[] = list.map((raw, index) => {
    const entry = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const rawPreset = Number(entry.preset);
    const preset = Number.isInteger(rawPreset) && rawPreset >= 0 && rawPreset <= 14 ? rawPreset : 14;
    const catalogItem = getPriceCatalogItem(preset);

    const rawQty = Number(entry.qty);
    const qty = Number.isFinite(rawQty) && rawQty >= 0 ? Math.min(10000, Math.trunc(rawQty)) : 0;

    let price: string | null = null;
    if (!redactCommercial) {
      if (entry.price === "" || entry.price == null) {
        price = "";
      } else {
        const priceCents = parseMoneyToCents(entry.price);
        price = priceCents == null ? "" : formatCentsToMoney(priceCents);
      }
    }

    return {
      id: asString(entry.id) || `item-${index + 1}`,
      preset,
      description: asString(entry.description),
      model: asString(entry.model),
      brand: asString(entry.brand),
      unit: asString(entry.unit) || catalogItem.unit,
      reference: asString(entry.reference),
      qty,
      price,
    };
  });

  let itemSummary = "";
  if (items.length > 0) {
    const first = items[0];
    const title = first.description.trim() || getPriceCatalogItem(first.preset).titleZh;
    itemSummary =
      items.length === 1
        ? `${title} × ${first.qty}`
        : `${title} × ${first.qty} 等 ${items.length} 項`;
  }

  return { items, itemSummary };
}

function serializePhotos(rawPhotos: unknown): CasePhotoV1[] {
  if (!Array.isArray(rawPhotos)) return [];
  return rawPhotos
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, index) => {
      const assetKey = asString(entry.assetKey);
      const rawSha = asString(entry.sha256).toLowerCase();
      return {
        id: asString(entry.id) || `photo-${index + 1}`,
        assetKey,
        sha256: SHA256_REGEX.test(rawSha) ? rawSha : null,
        name: asString(entry.name) || "photo.jpg",
        caption: asString(entry.caption),
        url: asString(entry.url) || (assetKey ? `/api/assets/${encodeURIComponent(assetKey)}` : ""),
        capturedAt: toNullableIsoUtc(entry.capturedAt),
      };
    });
}

export function serializeFeedbackRowV1(
  row: CaseFeedbackRowDb,
  fallbackNow: Date = new Date(),
): FeedbackItemV1 {
  const fieldKey = VALID_FIELD_KEYS.has(row.field_key) ? row.field_key : "notes";
  const reasonCode = VALID_RETURN_REASONS.has(row.reason_code) ? row.reason_code : "other";
  const rawRound = Number(row.submission_round);
  const submissionRound = Number.isInteger(rawRound) && rawRound >= 1 ? rawRound : 1;
  return {
    id: row.id,
    submissionRound,
    fieldKey,
    itemId: asNullableString(row.item_id),
    photoId: asNullableString(row.photo_id),
    reasonCode,
    instruction: asString(row.instruction).trim() || "請補充資料",
    createdByName: asString(row.created_by_name).trim() || "維修部",
    createdAt: toIsoUtc(row.created_at, fallbackNow),
    addressed: Boolean(row.addressed),
    workerReply: asString(row.worker_reply),
    resolved: Boolean(row.resolved),
    resolvedAt: toNullableIsoUtc(row.resolved_at),
  };
}

function serializeFeedbackItems(rawFeedback: unknown, fallbackNow: Date): FeedbackItemV1[] {
  if (!Array.isArray(rawFeedback)) return [];
  return rawFeedback
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .filter((entry) => (entry.fieldKey ?? entry.field) !== "customerSignature")
    .map((entry, index) => {
      const rawFieldKey = asString(entry.fieldKey ?? entry.field);
      const fieldKey = VALID_FIELD_KEYS.has(rawFieldKey) ? rawFieldKey : "notes";
      const rawReason = asString(entry.reasonCode ?? entry.reason);
      const reasonCode = VALID_RETURN_REASONS.has(rawReason) ? rawReason : "other";
      const rawRound = Number(entry.submissionRound);
      const submissionRound = Number.isInteger(rawRound) && rawRound >= 1 ? rawRound : 1;
      const instruction = asString(entry.instruction ?? entry.text).trim() || "請補充資料";
      return {
        id: asString(entry.id) || `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        submissionRound,
        fieldKey,
        itemId: asNullableString(entry.itemId),
        photoId: asNullableString(entry.photoId),
        reasonCode,
        instruction,
        createdByName: asString(entry.createdByName).trim() || "維修部",
        createdAt: toIsoUtc(entry.createdAt ?? entry.at, fallbackNow),
        addressed: Boolean(entry.addressed),
        workerReply: asString(entry.workerReply),
        resolved: Boolean(entry.resolved),
        resolvedAt: toNullableIsoUtc(entry.resolvedAt),
      };
    });
}

function formatCorrectionValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function serializeInPlaceCorrectionRowV1(
  row: CaseCorrectionTripleRowDb,
  fallbackNow: Date = new Date(),
): InPlaceCorrectionV1 {
  const fieldKey = VALID_FIELD_KEYS.has(row.field_key) ? row.field_key : "notes";
  const reasonCode = VALID_CORRECTION_REASONS.has(row.reason_code) ? row.reason_code : "other";
  return {
    id: row.id,
    fieldKey,
    itemId: asNullableString(row.item_id),
    workerOriginalValue: formatCorrectionValue(row.worker_original_value),
    officeFinalValue: formatCorrectionValue(row.office_final_value),
    reasonCode,
    correctedByName: asString(row.corrected_by_name).trim() || "維修部",
    correctedAt: toIsoUtc(row.corrected_at, fallbackNow),
  };
}

function serializeLedger(rawLedger: unknown): string[][] {
  if (!Array.isArray(rawLedger)) return [];
  return rawLedger
    .slice(0, 200)
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => {
      const cells = row.slice(0, 33).map((cell) => asString(cell).slice(0, 500));
      while (cells.length < 33) cells.push("");
      return cells;
    });
}

function serializePriceDrafts(rawDrafts: unknown): Record<string, string> {
  if (!rawDrafts || typeof rawDrafts !== "object" || Array.isArray(rawDrafts)) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawDrafts as Record<string, unknown>)) {
    result[key] = asString(value).slice(0, 50);
  }
  return result;
}

function mapDocumentVersionKind(
  rawKind: string,
): "service" | "confirmation" | "quotation" | "invoice" | null {
  if (rawKind === "confirmed-service" || rawKind === "confirmation") return "confirmation";
  if (rawKind === "service" || rawKind === "quotation" || rawKind === "invoice") return rawKind;
  return null;
}

function buildDocumentFileName(
  kind: "service" | "confirmation" | "quotation" | "invoice",
  rev: number,
  refs: { serviceNo: string; ref: string; invoiceRef: string },
): string {
  if (kind === "invoice") {
    const base = refs.invoiceRef || refs.serviceNo || "invoice";
    return rev > 0 ? `${base}-R${rev}.pdf` : `${base}.pdf`;
  }
  if (kind === "quotation") {
    const base = refs.ref || refs.serviceNo || "quotation";
    return rev > 0 ? `${base}-R${rev}.pdf` : `${base}.pdf`;
  }
  if (kind === "confirmation") {
    const base = refs.serviceNo || "confirmation";
    return `${base}-confirmation-r${rev}.pdf`;
  }
  const base = refs.serviceNo || "service";
  return `${base}-service-r${rev}.pdf`;
}

function serializeVersionMeta(
  data: Record<string, unknown>,
  fallbackNow: Date,
  documentVersionRows?: CaseDocumentVersionRowDb[],
  redactCommercial = false,
): VersionMetaV1 {
  const serviceDocs = Array.isArray(data.serviceDocuments) ? data.serviceDocuments : [];
  const serviceRevisions = serviceDocs
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, idx) => {
      const rev = Number.isInteger(Number(entry.rev)) && Number(entry.rev) >= 0 ? Number(entry.rev) : idx;
      const assetKey = asNullableString(entry.assetKey);
      return {
        rev,
        at: toIsoUtc(entry.at, fallbackNow),
        assetUrl: assetKey ? `/api/assets/${encodeURIComponent(assetKey)}` : null,
      };
    });

  const approvals = Array.isArray(data.approvalHistory) ? data.approvalHistory : [];
  const defaultConfirmer = asString(data.lastConfirmedByName).trim() || "維修部";
  const confirmationRevisions = approvals
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, idx) => {
      const rev = Number.isInteger(Number(entry.rev)) && Number(entry.rev) >= 0 ? Number(entry.rev) : idx;
      return {
        rev,
        at: toIsoUtc(entry.at, fallbackNow),
        confirmedByName: asString(entry.confirmedByName).trim() || defaultConfirmer,
      };
    });

  const issuedDocuments: VersionMetaV1["issuedDocuments"] = [];
  const seenIssued = new Set<string>();
  const serviceNo = asString(data.serviceNo);
  const ref = asString(data.ref);
  const invoiceRef = asString(data.invoiceRef);

  const pushIssuedDoc = (doc: VersionMetaV1["issuedDocuments"][number]) => {
    if (redactCommercial && doc.kind !== "service") return;
    const dedupKey = `${doc.kind}:${doc.rev}:${doc.assetUrl}`;
    if (seenIssued.has(dedupKey)) return;
    seenIssued.add(dedupKey);
    issuedDocuments.push(doc);
  };

  if (Array.isArray(documentVersionRows) && documentVersionRows.length > 0) {
    for (const row of documentVersionRows) {
      const mappedKind = mapDocumentVersionKind(row.kind);
      if (!mappedKind || !row.asset_key) continue;
      const rev = Number.isInteger(Number(row.revision)) && Number(row.revision) >= 0 ? Number(row.revision) : 0;
      pushIssuedDoc({
        kind: mappedKind,
        rev,
        fileName: buildDocumentFileName(mappedKind, rev, { serviceNo, ref, invoiceRef }),
        assetUrl: `/api/assets/${encodeURIComponent(row.asset_key)}`,
        generatedAt: toIsoUtc(row.created_at, fallbackNow),
      });
    }
  }

  const quoteHistory = Array.isArray(data.history) ? data.history : [];
  for (const raw of quoteHistory) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const assetKey = asNullableString(entry.assetKey);
    if (!assetKey) continue;
    const rev = Number.isInteger(Number(entry.rev)) && Number(entry.rev) >= 0 ? Number(entry.rev) : 0;
    pushIssuedDoc({
      kind: "quotation",
      rev,
      fileName: buildDocumentFileName("quotation", rev, { serviceNo, ref, invoiceRef }),
      assetUrl: `/api/assets/${encodeURIComponent(assetKey)}`,
      generatedAt: toIsoUtc(entry.at, fallbackNow),
    });
  }

  const invHistory = Array.isArray(data.invoiceHistory) ? data.invoiceHistory : [];
  for (const raw of invHistory) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const assetKey = asNullableString(entry.assetKey);
    if (!assetKey) continue;
    const rev = Number.isInteger(Number(entry.rev)) && Number(entry.rev) >= 0 ? Number(entry.rev) : 0;
    pushIssuedDoc({
      kind: "invoice",
      rev,
      fileName: buildDocumentFileName("invoice", rev, { serviceNo, ref, invoiceRef }),
      assetUrl: `/api/assets/${encodeURIComponent(assetKey)}`,
      generatedAt: toIsoUtc(entry.at, fallbackNow),
    });
  }

  return {
    serviceRevisions,
    confirmationRevisions,
    issuedDocuments,
  };
}

export function serializeProjectV1(row: ProjectRowDb): ProjectV1 {
  const details = (row.details && typeof row.details === "object" ? row.details : {}) as Record<
    string,
    unknown
  >;
  const prevCodes = Array.isArray(details.previousCodes)
    ? details.previousCodes.map((code) => asString(code)).filter(Boolean)
    : [];
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    property: asString(details.property),
    contractRef: asString(details.contractRef),
    coverage: normalizeCoverageV1(details.coverage),
    coverageNotes: asString(details.coverageNotes),
    brand: asString(details.brand),
    itemTerms: asString(details.itemTerms),
    previousCodes: prevCodes,
    active: Boolean(row.active),
  };
}

export function serializeCaseSummaryV1(row: CaseRowDb, now: Date = new Date()): CaseSummaryV1 {
  const data = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;
  const coverage = normalizeCoverageV1(data.coverage);
  const { items, itemSummary } = serializeItems(data.items, true);
  const photos = Array.isArray(data.photos) ? data.photos : [];
  const legacyFeedback = Array.isArray(data.feedback) ? data.feedback : [];
  const unresolvedFeedbackCount = row.has_feedback_rows
    ? Math.max(0, Math.trunc(Number(row.unresolved_feedback_count ?? 0) || 0))
    : legacyFeedback.filter(
        (item) => item && typeof item === "object" && item.field !== "customerSignature" && !item.resolved,
      ).length;
  const submissionRound = Array.isArray(data.serviceDocuments)
    ? data.serviceDocuments.length
    : undefined;

  const updatedAt = toIsoUtc(row.updated_at ?? data.updatedAt ?? row.created_at, now);
  const ballState = computeBallState(
    {
      status: row.status,
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(data.createdById),
      createdByName: asNullableString(data.createdByName),
      technician: asNullableString(data.technician),
      lastEditedById: asNullableString(data.lastEditedById),
      lastEditedByName: asNullableString(data.lastEditedByName),
      lastConfirmedById: asNullableString(data.lastConfirmedById),
      lastConfirmedByName: asNullableString(data.lastConfirmedByName),
      updatedAt,
      createdAt: toIsoUtc(row.created_at ?? data.createdAt, now),
      unresolvedFeedbackCount,
      submissionRound,
    },
    row.stage_entered_at ?? row.updated_at ?? row.created_at,
    now,
  );

  const serviceNo = asString(data.serviceNo ?? row.service_no ?? row.entry_no);
  const entryNo = asString(data.entryNo ?? row.entry_no ?? serviceNo);

  return {
    id: row.id,
    entryNo,
    serviceNo,
    ref: asString(data.ref ?? row.quote_ref),
    invoiceRef: asString(data.invoiceRef),
    rev: Math.max(0, Math.trunc(Number(data.rev ?? row.quote_revision ?? 0) || 0)),
    source: row.source === "office" ? "office" : "worker",
    status: row.status,
    serverVersion: Math.max(0, Math.trunc(Number(row.row_version ?? 0) || 0)),
    date: asString(data.date),
    address: asString(data.address),
    tower: asString(data.tower),
    floor: asString(data.floor),
    flat: asString(data.flat),
    customer: asString(data.customer),
    technician: asString(data.technician),
    itemSummary,
    itemCount: items.length,
    photoCount: photos.length,
    unresolvedFeedbackCount,
    updatedAt,
    ballState,
  };
}

export function serializeCaseDetailV1(
  row: CaseRowDb,
  staff: Staff,
  now: Date = new Date(),
  feedbackRows?: CaseFeedbackRowDb[],
  correctionRows?: CaseCorrectionTripleRowDb[],
  documentVersionRows?: CaseDocumentVersionRowDb[],
): CaseDetailV1 {
  const data = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;
  const redactCommercial = staff.role === "worker";
  const coverage = normalizeCoverageV1(data.coverage);
  const { items } = serializeItems(data.items, redactCommercial);
  const photos = serializePhotos(data.photos);
  const feedbackItems =
    Array.isArray(feedbackRows) && feedbackRows.length > 0
      ? feedbackRows.filter((entry) => entry.field_key !== "customerSignature").map((entry) => serializeFeedbackRowV1(entry, now))
      : serializeFeedbackItems(data.feedback, now);
  const unresolvedFeedbackCount = feedbackItems.filter((item) => !item.resolved).length;
  const submissionRound = Array.isArray(data.serviceDocuments)
    ? data.serviceDocuments.length
    : undefined;

  const createdAt = toIsoUtc(row.created_at ?? data.createdAt, now);
  const updatedAt = toIsoUtc(row.updated_at ?? data.updatedAt ?? row.created_at, now);
  const submittedAt = toNullableIsoUtc(data.submittedAt);
  const approvedAt = toNullableIsoUtc(data.approvedAt);
  const lastDocAt =
    (Array.isArray(data.history) && (data.history.at(-1) as Record<string, unknown> | undefined)?.at) ||
    (Array.isArray(data.invoiceHistory) &&
      (data.invoiceHistory.at(-1) as Record<string, unknown> | undefined)?.at);
  const issuedAt =
    toNullableIsoUtc(data.issuedAt) ??
    (row.status === "issued" ? toIsoUtc(lastDocAt ?? updatedAt, now) : null);

  const rawTimeConfirmed =
    data.timeConfirmed && typeof data.timeConfirmed === "object"
      ? (data.timeConfirmed as Record<string, unknown>)
      : {};

  const ballState = computeBallState(
    {
      status: row.status,
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(data.createdById),
      createdByName: asNullableString(data.createdByName),
      technician: asNullableString(data.technician),
      lastEditedById: asNullableString(data.lastEditedById),
      lastEditedByName: asNullableString(data.lastEditedByName),
      lastConfirmedById: asNullableString(data.lastConfirmedById),
      lastConfirmedByName: asNullableString(data.lastConfirmedByName),
      updatedAt,
      createdAt,
      unresolvedFeedbackCount,
      submissionRound,
    },
    row.stage_entered_at ?? row.updated_at ?? row.created_at,
    now,
  );

  const serviceNo = asString(data.serviceNo ?? row.service_no ?? row.entry_no);
  const entryNo = asString(data.entryNo ?? row.entry_no ?? serviceNo);

  const discountAmount = redactCommercial
    ? null
    : data.discountAmount === "" || data.discountAmount == null
      ? "0.00"
      : normalizeMoneyString(data.discountAmount, "0.00");

  const chargeAmount = redactCommercial
    ? null
    : data.chargeAmount === "" || data.chargeAmount == null
      ? ""
      : normalizeMoneyString(data.chargeAmount, asString(data.chargeAmount));

  const priceDrafts = redactCommercial ? null : serializePriceDrafts(data.priceDrafts);

  return {
    id: row.id,
    entryNo,
    serviceNo,
    ref: asString(data.ref ?? row.quote_ref),
    invoiceRef: asString(data.invoiceRef),
    rev: Math.max(0, Math.trunc(Number(data.rev ?? row.quote_revision ?? 0) || 0)),
    source: row.source === "office" ? "office" : "worker",
    status: row.status,
    serverVersion: Math.max(0, Math.trunc(Number(row.row_version ?? 0) || 0)),
    imported: Boolean(data.imported),
    owner: asString(data.owner),
    ownerUserId: row.owner_user_id,
    technician: asString(data.technician),
    createdById: asString(data.createdById) || row.owner_user_id,
    createdByName: asString(data.createdByName) || asString(data.technician),
    lastEditedById: asNullableString(data.lastEditedById),
    lastEditedByName: asNullableString(data.lastEditedByName),
    lastConfirmedById: asNullableString(data.lastConfirmedById),
    lastConfirmedByName: asNullableString(data.lastConfirmedByName),
    createdAt,
    updatedAt,
    submittedAt,
    approvedAt,
    issuedAt,
    date: asString(data.date),
    customerType: data.customerType === "owner" ? "owner" : "property",
    address: asString(data.address),
    tower: asString(data.tower),
    floor: asString(data.floor),
    flat: asString(data.flat),
    customer: asString(data.customer),
    contact: asString(data.contact),
    occupant: asString(data.occupant),
    phone: asString(data.phone),
    projectId: asNullableString(row.project_id ?? data.projectId),
    projectCode: asString(data.projectCode),
    projectName: asString(data.projectName),
    contractRef: asString(data.contractRef),
    brand: asString(data.brand),
    coverage,
    coverageNotes: asString(data.coverageNotes),
    material: asString(data.material),
    notes: asString(data.notes),
    startedAt: asString(data.startedAt),
    completedAt: asString(data.completedAt),
    timeConfirmed: {
      startedAt: Boolean(rawTimeConfirmed.startedAt),
      completedAt: Boolean(rawTimeConfirmed.completedAt),
    },
    serviceRemark1: asString(data.serviceRemark1),
    serviceRemark2: asString(data.serviceRemark2),
    serviceRemark3: asString(data.serviceRemark3),
    remark: asString(data.remark),
    remarkTemplate: asString(data.remarkTemplate),
    paymentTerms: asString(data.paymentTerms),
    invoiceDate: asString(data.invoiceDate),
    discountAmount,
    chargeAmount,
    priceDrafts,
    ledger: serializeLedger(data.ledger),
    items,
    photos,
    feedbackItems,
    inPlaceCorrections: Array.isArray(correctionRows)
      ? correctionRows.map((entry) => serializeInPlaceCorrectionRowV1(entry, now))
      : [],
    ballState,
    versionMeta: serializeVersionMeta(data, now, documentVersionRows, redactCommercial),
  };
}
