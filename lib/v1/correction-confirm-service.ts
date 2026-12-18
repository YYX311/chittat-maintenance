import { ensureOfficeHandler } from "../office-assignments";
import { validMoney, validQuantity } from "../../src/numeric-rules.js";
import { requiredIssues } from "../../src/required-fields.js";
import type { Staff } from "../access";
import { formalContent, validateConfirmation, type CaseRecord } from "../case-rules";
import type { Queryable } from "../case-service";
import { generateCaseDocument } from "../document-service";
import type { ObjectStore } from "../object-storage";
import type { DocumentKind } from "../pdf-document";
import { computeBallState, type BallStateV1 } from "./ball-state";
import {
  type CaseRowDb,
} from "./case-serializer";
import { ApiV1HttpError, generateRequestId, type InvalidFieldDetail } from "./http";
import { createStaffNotificationV1 } from "./notifications-service";
import { recordDomainOutboxEventV1 } from "./research-events-service";
import {
  CORRECTION_REASON_CODES,
  parseCaseIdV1,
  type CaseStatusV1,
  type ConfirmCaseV1Body,
  type CorrectionReasonCodeV1,
  type DocumentKindV1,
  type FieldKeyV1,
  type GenerateDocumentV1Body,
  type PatchCaseV1Body,
} from "./schemas";

export interface PendingCorrectionV1 {
  fieldKey: FieldKeyV1;
  itemId: string | null;
  workerOriginalValue: string;
  currentDraftValue: string;
  reasonCode: CorrectionReasonCodeV1;
}

export interface PatchCaseResponseV1 {
  caseId: string;
  serviceNo: string;
  status: CaseStatusV1;
  serverVersion: number;
  updatedAt: string;
  lastEditedById: string | null;
  lastEditedByName: string | null;
  ballState: BallStateV1;
  pendingCorrections: PendingCorrectionV1[];
}

export interface ConfirmCaseResponseV1 {
  caseId: string;
  serviceNo: string;
  ref: string;
  invoiceRef: string;
  rev: number;
  status: "approved";
  serverVersion: number;
  approvedAt: string;
  confirmedByName: string;
  ballState: BallStateV1;
  recordedCorrectionCount: number;
  workerNoticeQueued: boolean;
}

export interface GenerateDocumentResponseV1 {
  caseId: string;
  kind: DocumentKindV1;
  revision: number;
  fileName: string;
  assetKey: string;
  downloadUrl: string;
  byteSize: number;
  generatedAt: string;
  caseStatus: CaseStatusV1;
  serverVersion: number;
  ballState: BallStateV1;
}

export interface Loop3MutationOptions {
  idempotencyKey?: string | null;
  now?: Date;
}

interface LockedCaseRow extends CaseRowDb {
  deleted_at: string | Date | null;
}

interface ComputedL1Diff {
  fieldKey: FieldKeyV1;
  itemId: string | null;
  workerOriginalValue: string;
  currentDraftValue: string;
  rawOriginal: string | number;
  rawFinal: string | number;
  reasonCode: CorrectionReasonCodeV1;
}

const L1_CASE_FIELDS: readonly FieldKeyV1[] = [
  "date",
  "address",
  "tower",
  "floor",
  "flat",
  "customerType",
  "customer",
  "contact",
  "occupant",
  "phone",
  "brand",
  "material",
  "notes",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
];

const L1_ITEM_FIELDS: readonly FieldKeyV1[] = [
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
];

const L2_COMMERCIAL_TOP_FIELDS = [
  "projectId",
  "projectCode",
  "projectName",
  "contractRef",
  "coverage",
  "coverageNotes",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "invoiceDate",
  "invoiceRef",
  "discountAmount",
  "chargeAmount",
  "priceDrafts",
  "ledger",
] as const;

const DIRECT_ASSIGN_FIELDS = [
  "date",
  "address",
  "tower",
  "floor",
  "flat",
  "customerType",
  "customer",
  "contact",
  "occupant",
  "phone",
  "brand",
  "material",
  "notes",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "startedAt",
  "completedAt",
  "projectId",
  "projectCode",
  "projectName",
  "contractRef",
  "coverage",
  "coverageNotes",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "invoiceDate",
  "invoiceRef",
  "discountAmount",
  "chargeAmount",
  "priceDrafts",
  "ledger",
] as const;

const VALID_CORRECTION_REASON_SET = new Set<string>(CORRECTION_REASON_CODES);

function generateUuidV4(): string {
  return generateRequestId().toLowerCase();
}

async function sha256Hex(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function asString(value: unknown): string {
  return value == null ? "" : String(value);
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value);
  return text.length > 0 ? text : null;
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

function correctionReasonKey(fieldKey: string, itemId: string | null): string {
  return `${fieldKey}::${itemId ?? ""}`;
}

function readPendingReasonsMap(data: Record<string, unknown>): Record<string, CorrectionReasonCodeV1> {
  const raw = data._pendingCorrectionReasons;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, CorrectionReasonCodeV1> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && VALID_CORRECTION_REASON_SET.has(v)) {
      result[k] = v as CorrectionReasonCodeV1;
    }
  }
  return result;
}

function computeL1Diffs(
  serviceSnapshot: Record<string, unknown> | null,
  currentData: Record<string, unknown>,
  reasonMap: Record<string, CorrectionReasonCodeV1>,
): ComputedL1Diff[] {
  if (!serviceSnapshot || typeof serviceSnapshot !== "object") return [];

  const diffs: ComputedL1Diff[] = [];

  for (const fieldKey of L1_CASE_FIELDS) {
    const origStr = asString(serviceSnapshot[fieldKey]);
    const currStr = asString(currentData[fieldKey]);
    if (origStr !== currStr) {
      const reasonCode = reasonMap[correctionReasonKey(fieldKey, null)] ?? "other";
      diffs.push({
        fieldKey,
        itemId: null,
        workerOriginalValue: origStr,
        currentDraftValue: currStr,
        rawOriginal: origStr,
        rawFinal: currStr,
        reasonCode,
      });
    }
  }

  const origItems = Array.isArray(serviceSnapshot.items)
    ? (serviceSnapshot.items as Record<string, unknown>[])
    : [];
  const currItems = Array.isArray(currentData.items)
    ? (currentData.items as Record<string, unknown>[])
    : [];

  const origById = new Map<string, Record<string, unknown>>();
  for (const item of origItems) {
    if (item && typeof item === "object" && typeof item.id === "string" && item.id) {
      origById.set(item.id, item);
    }
  }

  for (const currItem of currItems) {
    if (!currItem || typeof currItem !== "object" || typeof currItem.id !== "string" || !currItem.id) {
      continue;
    }
    const origItem = origById.get(currItem.id);
    if (!origItem) continue;

    for (const fieldKey of L1_ITEM_FIELDS) {
      if (fieldKey === "preset" || fieldKey === "qty") {
        const origNum = Number(origItem[fieldKey] ?? 0);
        const currNum = Number(currItem[fieldKey] ?? 0);
        if (origNum !== currNum) {
          const reasonCode = reasonMap[correctionReasonKey(fieldKey, currItem.id)] ?? "other";
          diffs.push({
            fieldKey,
            itemId: currItem.id,
            workerOriginalValue: String(origNum),
            currentDraftValue: String(currNum),
            rawOriginal: origNum,
            rawFinal: currNum,
            reasonCode,
          });
        }
      } else {
        const origStr = asString(origItem[fieldKey]);
        const currStr = asString(currItem[fieldKey]);
        if (origStr !== currStr) {
          const reasonCode = reasonMap[correctionReasonKey(fieldKey, currItem.id)] ?? "other";
          diffs.push({
            fieldKey,
            itemId: currItem.id,
            workerOriginalValue: origStr,
            currentDraftValue: currStr,
            rawOriginal: origStr,
            rawFinal: currStr,
            reasonCode,
          });
        }
      }
    }
  }

  return diffs;
}

async function nextCounter(client: Queryable, key: string): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO counters(key, value) VALUES ($1, 1)
     ON CONFLICT(key) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
    [key],
  );
  return Number(rows[0].value);
}

async function resolveProjectIdForCase(
  client: Queryable,
  caseId: string,
  projectId: unknown,
  projectCode: unknown,
): Promise<{ ok: true; projectId: string | null } | { ok: false; invalidFields: InvalidFieldDetail[] }> {
  const idStr = projectId == null ? "" : String(projectId).trim();
  const codeStr = projectCode == null ? "" : String(projectCode).trim();
  if (!idStr && !codeStr) {
    return { ok: true, projectId: null };
  }
  if (!idStr || !codeStr) {
    return {
      ok: false,
      invalidFields: [
        {
          fieldKey: idStr ? "projectCode" : "projectId",
          itemId: null,
          reason: "projectId and projectCode must both be provided together",
        },
      ],
    };
  }
  const { rows } = await client.query(
    `SELECT id FROM projects
     WHERE id = $1
       AND (lower(code) = lower($2) OR COALESCE(details->'previousCodes', '[]'::jsonb) ? $2)
       AND (active = TRUE OR EXISTS(SELECT 1 FROM cases WHERE cases.id = $3 AND cases.project_id = projects.id))`,
    [idStr, codeStr, caseId],
  );
  if (!rows.length) {
    return {
      ok: false,
      invalidFields: [
        {
          fieldKey: "projectCode",
          itemId: null,
          reason: "Project does not exist, does not match projectId, or is inactive",
        },
      ],
    };
  }
  return { ok: true, projectId: String(rows[0].id) };
}

function buildDocumentFileName(
  kind: DocumentKindV1,
  revision: number,
  refs: { serviceNo: string; ref: string; invoiceRef: string; caseId: string },
): string {
  if (kind === "invoice") {
    const base = refs.invoiceRef || refs.serviceNo || refs.caseId;
    return revision > 0 ? `${base}-R${revision}.pdf` : `${base}.pdf`;
  }
  if (kind === "quotation") {
    const base = refs.ref || refs.serviceNo || refs.caseId;
    return revision > 0 ? `${base}-R${revision}.pdf` : `${base}.pdf`;
  }
  if (kind === "confirmation") {
    const base = refs.serviceNo || refs.caseId;
    return `${base}-confirmation-r${revision}.pdf`;
  }
  const base = refs.serviceNo || refs.caseId;
  return `${base}-service-r${revision}.pdf`;
}

/**
 * Interface 3.1: PATCH /api/v1/cases/{caseId}
 * Enforces the 3-tier L0/L1/L2 field permission matrix and returns live pendingCorrections preview.
 */
export async function patchCaseV1(
  client: Queryable,
  staff: Staff,
  rawCaseId: string,
  body: PatchCaseV1Body,
  options: Loop3MutationOptions = {},
): Promise<PatchCaseResponseV1> {
  const caseId = parseCaseIdV1(rawCaseId);
  const now = options.now ?? new Date();
  const idempotencyKey = options.idempotencyKey ?? null;

  const { rows } = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at, deleted_at
     FROM cases
     WHERE id = $1
     FOR UPDATE`,
    [caseId],
  );

  if (!rows.length || (rows[0] as LockedCaseRow).deleted_at != null) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const row = rows[0] as LockedCaseRow;
  await ensureOfficeHandler(client, staff, caseId, true);
  if (staff.role === "worker" && (row.owner_user_id !== staff.userId || row.source !== "worker")) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const requestHash = await sha256Hex(
    JSON.stringify({
      serverVersion: body.serverVersion,
      fields: body.fields,
      correctionReasons: body.correctionReasons ?? [],
    }),
  );

  // Idempotency replay check BEFORE status / version conflict checks
  if (idempotencyKey) {
    const existingAudit = await client.query(
      `SELECT detail
       FROM audit_events
       WHERE case_id = $1
         AND actor_user_id = $2
         AND action = 'v1-patch-idempotency'
         AND detail->>'idempotencyKey' = $3
       ORDER BY created_at DESC
       LIMIT 1`,
      [caseId, staff.userId, idempotencyKey],
    );

    if (existingAudit.rows.length > 0) {
      const detail = (existingAudit.rows[0].detail || {}) as Record<string, unknown>;
      if (detail.requestHash && detail.requestHash !== requestHash) {
        throw new ApiV1HttpError({
          status: 409,
          errorCode: "IDEMPOTENCY_CONFLICT",
          message: "重複請求金鑰與原始請求內容不一致。",
          caseId,
          expectedServerVersion: body.serverVersion,
          currentServerVersion: Number(row.row_version),
        });
      }
      if (detail.response && typeof detail.response === "object") {
        return detail.response as PatchCaseResponseV1;
      }
    }
  }

  // Role/status editability check per §3.1
  const canEditInV1 =
    staff.role === "worker"
      ? row.owner_user_id === staff.userId && ["editing", "needsInfo"].includes(row.status)
      : ["submitted", "draft", "revision"].includes(row.status);

  if (!canEditInV1) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "CASE_NOT_EDITABLE",
      message: "目前任務狀態不可編輯。",
      caseId,
    });
  }

  // Optimistic lock check
  if (Number(row.row_version) !== body.serverVersion) {
    throw new ApiV1HttpError({
      status: 409,
      errorCode: "VERSION_CONFLICT",
      message: "案件已被其他人員更新，請刷新後重試。",
      caseId,
      expectedServerVersion: body.serverVersion,
      currentServerVersion: Number(row.row_version),
    });
  }

  const currentData = (row.data && typeof row.data === "object"
    ? row.data
    : {}) as Record<string, unknown>;
  const fields = body.fields;

  // 3-Tier Field Permission Matrix HARD CHECK
  const readonlyInvalidFields: InvalidFieldDetail[] = [];

  if (staff.role !== "worker") {
    // timeConfirmed is L0 worker-only
    if (fields.timeConfirmed !== undefined) {
      readonlyInvalidFields.push({
        fieldKey: "timeConfirmed",
        itemId: null,
        reason: "L0 field timeConfirmed cannot be modified by office/manager",
      });
    }

    if (row.source === "worker") {
      if (fields.startedAt !== undefined && fields.startedAt !== asString(currentData.startedAt)) {
        readonlyInvalidFields.push({
          fieldKey: "startedAt",
          itemId: null,
          reason: "L0 field startedAt is read-only for office/manager on worker-created cases",
        });
      }
      if (
        fields.completedAt !== undefined &&
        fields.completedAt !== asString(currentData.completedAt)
      ) {
        readonlyInvalidFields.push({
          fieldKey: "completedAt",
          itemId: null,
          reason: "L0 field completedAt is read-only for office/manager on worker-created cases",
        });
      }
      if (fields.photos !== undefined) {
        const existingPhotos = Array.isArray(currentData.photos)
          ? (currentData.photos as Record<string, unknown>[])
          : [];
        const incomingPhotos = fields.photos;
        const photosStructureChanged =
          incomingPhotos.length !== existingPhotos.length ||
          existingPhotos.some(
            (existingPhoto, idx) =>
              asString(existingPhoto?.assetKey) !== incomingPhotos[idx].assetKey ||
              asString(existingPhoto?.id) !== incomingPhotos[idx].id,
          );
        if (photosStructureChanged) {
          readonlyInvalidFields.push({
            fieldKey: "photos",
            itemId: null,
            reason:
              "L0 field photos cannot be added, deleted, swapped, or reordered by office/manager on worker-created cases (caption edits only)",
          });
        }
      }
    }
  } else {
    // staff.role === "worker": forbid all L2 commercial fields
    for (const l2Field of L2_COMMERCIAL_TOP_FIELDS) {
      if (fields[l2Field] !== undefined) {
        readonlyInvalidFields.push({
          fieldKey: l2Field,
          itemId: null,
          reason: `L2 commercial field "${l2Field}" cannot be modified by worker role`,
        });
      }
    }
    if (fields.items !== undefined) {
      for (const item of fields.items) {
        if (item.price !== null) {
          readonlyInvalidFields.push({
            fieldKey: "price",
            itemId: item.id,
            reason: "L2 commercial field price must be null for worker role",
          });
        }
      }
    }
  }

  if (readonlyInvalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FIELD_READONLY_FOR_ROLE",
      message: "此欄位屬於現場憑證或商務專屬欄位，您目前角色不可直接修改。",
      caseId,
      invalidFields: readonlyInvalidFields,
    });
  }

  // Validate numeric rules & photo asset ownership
  const valueInvalidFields: InvalidFieldDetail[] = [];

  if (fields.items !== undefined) {
    for (const item of fields.items) {
      if (!validQuantity(item.qty)) {
        valueInvalidFields.push({
          fieldKey: "qty",
          itemId: item.id,
          reason: "Quantity must be an integer between 0 and 10000",
        });
      }
      if (item.price !== null && item.price !== "" && !validMoney(item.price)) {
        valueInvalidFields.push({
          fieldKey: "price",
          itemId: item.id,
          reason: "price must be empty or a valid non-negative HKD amount <= 100000000",
        });
      }
    }
  }

  if (
    fields.discountAmount !== undefined &&
    fields.discountAmount !== "" &&
    Number(fields.discountAmount) > 100_000_000
  ) {
    valueInvalidFields.push({
      fieldKey: "discountAmount",
      itemId: null,
      reason: "discountAmount must not exceed 100000000",
    });
  }

  if (
    fields.chargeAmount !== undefined &&
    fields.chargeAmount !== "" &&
    Number(fields.chargeAmount) > 100_000_000
  ) {
    valueInvalidFields.push({
      fieldKey: "chargeAmount",
      itemId: null,
      reason: "chargeAmount must not exceed 100000000",
    });
  }

  // Verify photos[].assetKey ownership sequentially
  const assetMetaByKey = new Map<string, { sha256: string | null; createdAt: string | null }>();
  if (fields.photos !== undefined && fields.photos.length > 0) {
    const uniqueAssetKeys = [...new Set(fields.photos.map((p) => p.assetKey))];
    const assetResult = await client.query(
      `SELECT key, sha256, created_at
       FROM assets
       WHERE case_id = $1 AND key = ANY($2::text[])`,
      [caseId, uniqueAssetKeys],
    );
    for (const assetRow of assetResult.rows) {
      assetMetaByKey.set(String(assetRow.key), {
        sha256: asNullableString(assetRow.sha256),
        createdAt: assetRow.created_at ? toIsoUtc(assetRow.created_at, now) : null,
      });
    }
    for (const photo of fields.photos) {
      if (!assetMetaByKey.has(photo.assetKey)) {
        valueInvalidFields.push({
          fieldKey: "photos",
          itemId: null,
          reason: `Photo assetKey "${photo.assetKey}" does not belong to this case`,
        });
      }
    }
  }

  if (valueInvalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_FIELD_VALUE",
      message: "部分欄位格式不正確，請檢查金額或數量。",
      caseId,
      invalidFields: valueInvalidFields,
    });
  }

  // Apply changes onto nextData
  const nextData: Record<string, unknown> = { ...currentData };

  for (const fieldKey of DIRECT_ASSIGN_FIELDS) {
    if (fields[fieldKey] !== undefined) {
      nextData[fieldKey] = fields[fieldKey];
    }
  }

  if (staff.role === "worker") {
    const prevTc =
      currentData.timeConfirmed && typeof currentData.timeConfirmed === "object"
        ? (currentData.timeConfirmed as Record<string, unknown>)
        : {};
    const nextTc = {
      startedAt: Boolean(prevTc.startedAt),
      completedAt: Boolean(prevTc.completedAt),
    };
    if (fields.startedAt !== undefined && fields.startedAt !== asString(currentData.startedAt)) {
      nextTc.startedAt = false;
    }
    if (
      fields.completedAt !== undefined &&
      fields.completedAt !== asString(currentData.completedAt)
    ) {
      nextTc.completedAt = false;
    }
    if (fields.timeConfirmed !== undefined) {
      nextTc.startedAt = Boolean(fields.timeConfirmed.startedAt && nextData.startedAt);
      nextTc.completedAt = Boolean(fields.timeConfirmed.completedAt && nextData.completedAt);
    }
    nextData.timeConfirmed = nextTc;
  }

  if (fields.items !== undefined) {
    const existingItems = Array.isArray(currentData.items)
      ? (currentData.items as Record<string, unknown>[])
      : [];
    const existingItemById = new Map<string, Record<string, unknown>>();
    for (const existingItem of existingItems) {
      if (existingItem && typeof existingItem === "object" && typeof existingItem.id === "string") {
        existingItemById.set(existingItem.id, existingItem);
      }
    }

    const mappedItems = fields.items.map((incomingItem) => {
      const prev = existingItemById.get(incomingItem.id);
      const nextItem: Record<string, unknown> = {
        id: incomingItem.id,
        preset: incomingItem.preset,
        description: incomingItem.description,
        model: incomingItem.model,
        brand: incomingItem.brand,
        unit: incomingItem.unit,
        reference: incomingItem.reference,
        qty: incomingItem.qty,
        price:
          staff.role === "worker"
            ? (prev?.price ?? "")
            : incomingItem.price === null || incomingItem.price === ""
              ? ""
              : incomingItem.price,
      };
      return nextItem;
    });

    nextData.items = mappedItems;

    // Prune stale priceDrafts for deleted items
    if (nextData.priceDrafts && typeof nextData.priceDrafts === "object" && !Array.isArray(nextData.priceDrafts)) {
      const validIds = new Set(mappedItems.map((i) => String(i.id)));
      nextData.priceDrafts = Object.fromEntries(
        Object.entries(nextData.priceDrafts as Record<string, unknown>).filter(([id]) =>
          validIds.has(id),
        ),
      );
    }

  }

  if (fields.photos !== undefined) {
    const existingPhotos = Array.isArray(currentData.photos)
      ? (currentData.photos as Record<string, unknown>[])
      : [];
    const existingPhotoByKey = new Map<string, Record<string, unknown>>();
    for (const p of existingPhotos) {
      if (p && typeof p === "object" && typeof p.assetKey === "string") {
        existingPhotoByKey.set(p.assetKey, p);
      }
    }
    nextData.photos = fields.photos.map((photo) => {
      const prev = existingPhotoByKey.get(photo.assetKey);
      const assetMeta = assetMetaByKey.get(photo.assetKey);
      return {
        id: photo.id,
        assetKey: photo.assetKey,
        sha256: asNullableString(prev?.sha256) ?? assetMeta?.sha256 ?? null,
        name: photo.name,
        caption: photo.caption,
        url: `/api/assets/${encodeURIComponent(photo.assetKey)}`,
        capturedAt: prev?.capturedAt ?? assetMeta?.createdAt ?? null,
      };
    });
  }

  // Resolve project_id column if project fields were updated
  let nextProjectId: string | null = row.project_id;
  if (fields.projectId !== undefined || fields.projectCode !== undefined) {
    const resolvedProject = await resolveProjectIdForCase(
      client,
      caseId,
      nextData.projectId,
      nextData.projectCode,
    );
    if (!resolvedProject.ok) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_FIELD_VALUE",
        message: "部分欄位格式不正確，請檢查金額或數量。",
        caseId,
        invalidFields: resolvedProject.invalidFields,
      });
    }
    nextProjectId = resolvedProject.projectId;
  }

  // Merge correctionReasons and compute live pendingCorrections against latest service snapshot
  const mergedReasons = readPendingReasonsMap(currentData);
  if (Array.isArray(body.correctionReasons)) {
    for (const entry of body.correctionReasons) {
      mergedReasons[correctionReasonKey(entry.fieldKey, entry.itemId)] = entry.reasonCode;
    }
  }

  let pendingCorrections: PendingCorrectionV1[] = [];
  if (staff.role !== "worker") {
    const latestServiceResult = await client.query(
      `SELECT revision, snapshot
       FROM case_versions
       WHERE case_id = $1 AND kind = 'service'
       ORDER BY revision DESC
       LIMIT 1`,
      [caseId],
    );
    const serviceSnapshot =
      latestServiceResult.rows.length > 0 &&
      latestServiceResult.rows[0].snapshot &&
      typeof latestServiceResult.rows[0].snapshot === "object"
        ? (latestServiceResult.rows[0].snapshot as Record<string, unknown>)
        : null;

    const diffs = computeL1Diffs(serviceSnapshot, nextData, mergedReasons);
    pendingCorrections = diffs.map((d) => ({
      fieldKey: d.fieldKey,
      itemId: d.itemId,
      workerOriginalValue: d.workerOriginalValue,
      currentDraftValue: d.currentDraftValue,
      reasonCode: d.reasonCode,
    }));

    // Retain only active diff reasons so reverted fields don't carry stale reason codes
    const activeReasonMap: Record<string, CorrectionReasonCodeV1> = {};
    for (const d of diffs) {
      const key = correctionReasonKey(d.fieldKey, d.itemId);
      if (mergedReasons[key]) {
        activeReasonMap[key] = mergedReasons[key];
      }
    }
    if (Object.keys(activeReasonMap).length > 0) {
      nextData._pendingCorrectionReasons = activeReasonMap;
    } else {
      delete nextData._pendingCorrectionReasons;
    }
  }

  nextData.lastEditedById = staff.userId;
  nextData.lastEditedByName = staff.name;

  const nowIso = now.toISOString();
  const updated = await client.query(
    `UPDATE cases
     SET data = $2::jsonb,
         project_id = $3,
         row_version = row_version + 1,
         updated_at = $4::timestamptz
     WHERE id = $1
     RETURNING row_version, updated_at, stage_entered_at`,
    [caseId, JSON.stringify(nextData), nextProjectId, nowIso],
  );

  const newServerVersion = Number(updated.rows[0].row_version);
  const updatedAtIso = toIsoUtc(updated.rows[0].updated_at, now);

  let unresolvedFeedbackCount: number | undefined;
  if (row.status === "needsInfo") {
    const fbCountRes = await client.query(
      `SELECT count(*)::int AS n FROM case_feedback_items WHERE case_id = $1 AND resolved = FALSE AND field_key <> 'customerSignature'`,
      [caseId],
    );
    unresolvedFeedbackCount = Number(fbCountRes.rows[0]?.n ?? 0);
  }

  const submissionRound = Array.isArray(nextData.serviceDocuments)
    ? nextData.serviceDocuments.length
    : undefined;

  const ballState = computeBallState(
    {
      status: row.status,
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(nextData.createdById),
      createdByName: asNullableString(nextData.createdByName),
      technician: asNullableString(nextData.technician),
      lastEditedById: staff.userId,
      lastEditedByName: staff.name,
      lastConfirmedById: asNullableString(nextData.lastConfirmedById),
      lastConfirmedByName: asNullableString(nextData.lastConfirmedByName),
      updatedAt: updatedAtIso,
      createdAt: toIsoUtc(row.created_at ?? nextData.createdAt, now),
      unresolvedFeedbackCount,
      submissionRound,
    },
    updated.rows[0].stage_entered_at ?? row.stage_entered_at ?? updatedAtIso,
    now,
  );

  const serviceNo = asString(nextData.serviceNo ?? row.service_no ?? row.entry_no);

  const response: PatchCaseResponseV1 = {
    caseId: row.id,
    serviceNo,
    status: row.status,
    serverVersion: newServerVersion,
    updatedAt: updatedAtIso,
    lastEditedById: staff.userId,
    lastEditedByName: staff.name,
    ballState,
    pendingCorrections,
  };

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'save', $3::jsonb, clock_timestamp())`,
    [
      caseId,
      staff.userId,
      JSON.stringify({
        version: newServerVersion,
        pendingCorrectionCount: pendingCorrections.length,
      }),
    ],
  );

  await recordDomainOutboxEventV1(client, {
    eventType: "case.updated",
    caseId,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: caseId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
    ],
    attributes: {
      fieldKey: pendingCorrections[0]?.fieldKey ?? null,
      reasonCode: pendingCorrections[0]?.reasonCode ?? null,
      pendingCorrectionCount: pendingCorrections.length,
      serverVersion: newServerVersion,
    },
    occurredAt: now,
  });

  if (idempotencyKey) {
    await client.query(
      `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
       VALUES ($1, $2, 'v1-patch-idempotency', $3::jsonb, clock_timestamp())`,
      [
        caseId,
        staff.userId,
        JSON.stringify({
          idempotencyKey,
          requestHash,
          response,
        }),
      ],
    );
  }

  return response;
}

function mapConfirmationErrorToInvalidFields(
  err: unknown,
  record: CaseRecord,
): InvalidFieldDetail[] {
  const errorObj = err as Error & { missingFields?: unknown[] };
  const invalidFields: InvalidFieldDetail[] = [];

  if (errorObj.message === "missing-confirmation-fields") {
    const issues = requiredIssues(record, false);
    for (const issue of issues) {
      const entry = issue as { field: string; itemId?: string; hk?: string; en?: string };
      invalidFields.push({
        fieldKey: String(entry.field || "request").slice(0, 64),
        itemId: entry.itemId ? String(entry.itemId).slice(0, 100) : null,
        reason: String(entry.hk || entry.en || "Required confirmation field is missing").slice(0, 300),
      });
    }
    if (invalidFields.length === 0 && Array.isArray(errorObj.missingFields)) {
      for (const key of errorObj.missingFields) {
        invalidFields.push({
          fieldKey: String(key || "request").slice(0, 64),
          itemId: null,
          reason: "Required confirmation field is missing",
        });
      }
    }
  } else if (errorObj.message === "missing-price") {
    if (Array.isArray(errorObj.missingFields) && errorObj.missingFields.length > 0) {
      for (const rawKey of errorObj.missingFields) {
        const key = String(rawKey);
        if (key.startsWith("price-")) {
          invalidFields.push({
            fieldKey: "price",
            itemId: key.slice("price-".length).slice(0, 100) || null,
            reason: "Item price is missing or has an uncommitted priceDraft",
          });
        } else {
          invalidFields.push({
            fieldKey: key.slice(0, 64),
            itemId: null,
            reason: "At least one priced work item is required",
          });
        }
      }
    } else {
      invalidFields.push({
        fieldKey: "price",
        itemId: null,
        reason: "All work items must have valid prices",
      });
    }
  } else if (errorObj.message === "invalid-discount") {
    invalidFields.push({
      fieldKey: "discountAmount",
      itemId: null,
      reason: "Discount amount must be a valid amount not exceeding subtotal",
    });
  } else if (errorObj.message === "invalid-charge-amount") {
    invalidFields.push({
      fieldKey: "chargeAmount",
      itemId: null,
      reason: "Charge amount format is invalid",
    });
  } else if (errorObj.message === "unresolved-feedback") {
    invalidFields.push({
      fieldKey: "notes",
      itemId: null,
      reason: "All returned feedback items must be resolved before confirmation",
    });
  } else {
    invalidFields.push({
      fieldKey: "request",
      itemId: null,
      reason: String(errorObj.message || "Missing confirmation fields").slice(0, 300),
    });
  }

  return invalidFields;
}

/**
 * Interface 3.2: POST /api/v1/cases/{caseId}/confirm
 * Confirms case, freezes confirmation snapshot, extracts & persists L1 correction triples,
 * and records non-blocking worker notice audit event when corrections were recorded.
 */
export async function confirmCaseV1(
  client: Queryable,
  staff: Staff,
  rawCaseId: string,
  body: ConfirmCaseV1Body,
  options: Loop3MutationOptions = {},
): Promise<ConfirmCaseResponseV1> {
  const caseId = parseCaseIdV1(rawCaseId);
  const now = options.now ?? new Date();
  const idempotencyKey = options.idempotencyKey ?? null;

  const { rows } = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at, deleted_at
     FROM cases
     WHERE id = $1
     FOR UPDATE`,
    [caseId],
  );

  if (!rows.length || (rows[0] as LockedCaseRow).deleted_at != null) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const row = rows[0] as LockedCaseRow;
  await ensureOfficeHandler(client, staff, caseId, true);
  if (staff.role === "worker") {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有維修部可確認待處理或修改中的任務。",
      caseId,
    });
  }

  const requestHash = await sha256Hex(JSON.stringify({ serverVersion: body.serverVersion }));

  // Idempotency replay check BEFORE status / version conflict checks
  if (idempotencyKey) {
    const existingAudit = await client.query(
      `SELECT detail
       FROM audit_events
       WHERE case_id = $1
         AND actor_user_id = $2
         AND action = 'v1-confirm-idempotency'
         AND detail->>'idempotencyKey' = $3
       ORDER BY created_at DESC
       LIMIT 1`,
      [caseId, staff.userId, idempotencyKey],
    );

    if (existingAudit.rows.length > 0) {
      const detail = (existingAudit.rows[0].detail || {}) as Record<string, unknown>;
      if (detail.requestHash && detail.requestHash !== requestHash) {
        throw new ApiV1HttpError({
          status: 409,
          errorCode: "IDEMPOTENCY_CONFLICT",
          message: "重複請求金鑰與原始請求內容不一致。",
          caseId,
          expectedServerVersion: body.serverVersion,
          currentServerVersion: Number(row.row_version),
        });
      }
      if (detail.response && typeof detail.response === "object") {
        return detail.response as ConfirmCaseResponseV1;
      }
    }
  }

  if (!["submitted", "draft", "revision"].includes(row.status)) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有維修部可確認待處理或修改中的任務。",
      caseId,
    });
  }

  if (Number(row.row_version) !== body.serverVersion) {
    throw new ApiV1HttpError({
      status: 409,
      errorCode: "VERSION_CONFLICT",
      message: "案件已被其他人員更新，請刷新後重試。",
      caseId,
      expectedServerVersion: body.serverVersion,
      currentServerVersion: Number(row.row_version),
    });
  }

  const currentData = (row.data && typeof row.data === "object"
    ? row.data
    : {}) as Record<string, unknown>;

  // Validate project + unresolved feedback + confirmation completeness
  const confirmationInvalidFields: InvalidFieldDetail[] = [];

  const resolvedProject = await resolveProjectIdForCase(
    client,
    caseId,
    currentData.projectId ?? row.project_id,
    currentData.projectCode,
  );
  if (!resolvedProject.ok) {
    confirmationInvalidFields.push(...resolvedProject.invalidFields);
  } else if (!resolvedProject.projectId) {
    confirmationInvalidFields.push({
      fieldKey: "projectCode",
      itemId: null,
      reason: "A valid active Project Code is required before confirmation",
    });
  }

  const unresolvedFeedbackRes = await client.query(
    `SELECT field_key, item_id FROM case_feedback_items WHERE case_id = $1 AND resolved = FALSE AND field_key <> 'customerSignature'`,
    [caseId],
  );
  for (const fbRow of unresolvedFeedbackRes.rows) {
    confirmationInvalidFields.push({
      fieldKey: String(fbRow.field_key || "notes").slice(0, 64),
      itemId: asNullableString(fbRow.item_id),
      reason: "Returned feedback item is still unresolved",
    });
  }

  const recordForConfirm: CaseRecord = {
    ...(currentData as CaseRecord),
    id: caseId,
    source: row.source,
    status: row.status,
    projectId: resolvedProject.ok ? resolvedProject.projectId : currentData.projectId,
    items: Array.isArray(currentData.items) ? (currentData.items as Record<string, unknown>[]) : [],
    photos: Array.isArray(currentData.photos) ? (currentData.photos as Record<string, unknown>[]) : [],
    feedback:
      unresolvedFeedbackRes.rows.length > 0
        ? []
        : Array.isArray(currentData.feedback)
          ? currentData.feedback
          : [],
  };

  try {
    validateConfirmation(recordForConfirm);
  } catch (err) {
    confirmationInvalidFields.push(...mapConfirmationErrorToInvalidFields(err, recordForConfirm));
  }

  if (confirmationInvalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "MISSING_CONFIRMATION_FIELDS",
      message: "確認前請填妥有效 Project Code、定價及客戶資料。",
      caseId,
      invalidFields: confirmationInvalidFields,
    });
  }

  const confirmedProjectId = resolvedProject.ok ? resolvedProject.projectId : row.project_id;
  const pendingReasonsMap = readPendingReasonsMap(currentData);

  const nextData: Record<string, unknown> = { ...currentData };
  delete nextData._pendingCorrectionReasons;
  nextData.projectId = confirmedProjectId;

  // Allocate serviceNo if missing
  if (!asString(nextData.serviceNo).trim()) {
    const seq = await nextCounter(client, "service");
    const serviceNo = `CT-MNA-${String(seq).padStart(4, "0")}`;
    nextData.serviceNo = serviceNo;
    if (!asString(nextData.entryNo).trim()) {
      nextData.entryNo = serviceNo;
    }
  }

  // Allocate quotation ref & invoiceRef if missing
  if (!asString(nextData.ref).trim()) {
    const year = now.toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" }).slice(2, 4);
    const prefix = `CT-MNA${year}-Q-${row.source === "worker" ? "S-" : ""}`;
    const count = await nextCounter(client, `quotation-${year}-${row.source}`);
    const ref = `${prefix}${String(count).padStart(3, "0")}`;
    nextData.ref = ref;
    nextData.invoiceRef = ref.replace("-Q-", "-I-");
  } else if (!asString(nextData.invoiceRef).trim()) {
    nextData.invoiceRef = asString(nextData.ref).replace("-Q-", "-I-");
  }

  // Determine confirmation revision & persist case_versions(kind='confirmation')
  const priorConfResult = await client.query(
    `SELECT revision, snapshot
     FROM case_versions
     WHERE case_id = $1 AND kind = 'confirmation'
     ORDER BY revision DESC
     LIMIT 1`,
    [caseId],
  );
  const previousConf = priorConfResult.rows[0];
  const nextRecordForFormal: CaseRecord = {
    ...(nextData as CaseRecord),
    items: Array.isArray(nextData.items) ? (nextData.items as Record<string, unknown>[]) : [],
    photos: Array.isArray(nextData.photos) ? (nextData.photos as Record<string, unknown>[]) : [],
  };
  const changed =
    !previousConf || formalContent(previousConf.snapshot) !== formalContent(nextRecordForFormal);
  const nextRev = previousConf ? Number(previousConf.revision) + (changed ? 1 : 0) : 0;

  const nowIso = now.toISOString();
  delete nextData.revisionBaseStatus;
  nextData.rev = nextRev;
  nextData.status = "approved";
  delete nextData.issuedAt;
  nextData.approvedAt = nowIso;
  nextData.lastConfirmedById = staff.userId;
  nextData.lastConfirmedByName = staff.name;
  nextData.imported = false;

  const snapshotPayload = {
    ...nextData,
    approvedSnapshot: undefined,
    history: [],
    approvalHistory: [],
    invoiceHistory: [],
    serviceDocuments: [],
  };
  nextData.approvedSnapshot = snapshotPayload;

  if (changed) {
    await client.query(
      `INSERT INTO case_versions(id, case_id, kind, revision, snapshot, created_by)
       VALUES ($1, $2, 'confirmation', $3, $4::jsonb, $5)`,
      [generateUuidV4(), caseId, nextRev, JSON.stringify(snapshotPayload), staff.userId],
    );
    const existingApprovals = Array.isArray(currentData.approvalHistory)
      ? currentData.approvalHistory
      : [];
    nextData.approvalHistory = [
      ...existingApprovals,
      {
        at: nowIso,
        rev: nextRev,
        confirmedByName: staff.name,
        snapshot: snapshotPayload,
      },
    ];
  }

  // Atomic Correction Triples Extraction & Persistence (strictly sequential awaits)
  const latestServiceResult = await client.query(
    `SELECT revision, snapshot, created_by
     FROM case_versions
     WHERE case_id = $1 AND kind = 'service'
     ORDER BY revision DESC
     LIMIT 1`,
    [caseId],
  );

  let recordedCorrectionCount = 0;
  let firstCorrectedFieldKey: FieldKeyV1 | null = null;
  let correctionWorkerUserId: string = row.owner_user_id;
  if (latestServiceResult.rows.length > 0) {
    const serviceRow = latestServiceResult.rows[0];
    const serviceRevision = Number(serviceRow.revision);
    const serviceSnapshot =
      serviceRow.snapshot && typeof serviceRow.snapshot === "object"
        ? (serviceRow.snapshot as Record<string, unknown>)
        : null;
    const workerUserId = asString(serviceRow.created_by).trim() || row.owner_user_id;
    correctionWorkerUserId = workerUserId;

    const diffs = computeL1Diffs(serviceSnapshot, nextData, pendingReasonsMap);

    if (diffs.length > 0) {
      firstCorrectedFieldKey = diffs[0].fieldKey;
      const items = Array.isArray(nextData.items)
        ? (nextData.items as Record<string, unknown>[])
        : [];
      const caseContext = {
        source: row.source,
        customerType: asString(nextData.customerType || "property"),
        address: asString(nextData.address),
        projectCode: asString(nextData.projectCode),
        brand: asString(nextData.brand),
        coverage: asString(nextData.coverage || "unknown"),
        itemCount: items.length,
        itemsSummary: items.map((item) => ({
          id: asString(item.id),
          preset: Number(item.preset ?? 0),
          brand: asString(item.brand),
          model: asString(item.model),
          qty: Number(item.qty ?? 0),
          unit: asString(item.unit),
        })),
      };

      const photoAssetKeys = (Array.isArray(nextData.photos) ? nextData.photos : [])
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => asString(p.assetKey).trim())
        .filter(Boolean);

      for (const diff of diffs) {
        await client.query(
          `INSERT INTO case_correction_triples(
             id, case_id, service_revision, confirmation_revision, field_key, item_id,
             worker_original_value, office_final_value, reason_code, case_context,
             photo_asset_keys, worker_user_id, office_user_id, corrected_at
           )
           VALUES (
             $1, $2, $3, $4, $5, $6,
             $7::jsonb, $8::jsonb, $9, $10::jsonb,
             $11::text[], $12, $13, $14::timestamptz
           )`,
          [
            generateUuidV4(),
            caseId,
            serviceRevision,
            nextRev,
            diff.fieldKey,
            diff.itemId,
            JSON.stringify(diff.rawOriginal),
            JSON.stringify(diff.rawFinal),
            diff.reasonCode,
            JSON.stringify(caseContext),
            photoAssetKeys,
            workerUserId,
            staff.userId,
            nowIso,
          ],
        );
        recordedCorrectionCount += 1;
      }
    }
  }

  // Persist confirmed case state
  const updated = await client.query(
    `UPDATE cases
     SET status = 'approved',
         stage_entered_at = $2::timestamptz,
         row_version = row_version + 1,
         service_no = $3,
         quote_ref = $4,
         quote_revision = $5,
         project_id = $6,
         updated_at = $2::timestamptz,
         data = $7::jsonb
     WHERE id = $1
     RETURNING row_version, updated_at, stage_entered_at`,
    [
      caseId,
      nowIso,
      asString(nextData.serviceNo) || null,
      asString(nextData.ref) || null,
      nextRev,
      confirmedProjectId,
      JSON.stringify(nextData),
    ],
  );

  const newServerVersion = Number(updated.rows[0].row_version);
  const stageEnteredAtDate = new Date(toIsoUtc(updated.rows[0].stage_entered_at, now));
  const workerNoticeQueued = recordedCorrectionCount > 0;

  if (workerNoticeQueued) {
    await client.query(
      `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
       VALUES ($1, $2, 'in-place-correction-notice', $3::jsonb, clock_timestamp())`,
      [
        caseId,
        staff.userId,
        JSON.stringify({
          actionRequired: false,
          count: recordedCorrectionCount,
          targetWorkerUserId: correctionWorkerUserId,
          confirmationRevision: nextRev,
        }),
      ],
    );

    if (correctionWorkerUserId) {
      const notifServiceNo = asString(nextData.serviceNo ?? row.service_no ?? row.entry_no) || null;
      await createStaffNotificationV1(client, {
        recipientUserId: correctionWorkerUserId,
        kind: "inPlaceCorrectionNotice",
        actionRequired: false,
        caseId: row.id,
        serviceNo: notifServiceNo,
        title: `${notifServiceNo ?? "維修任務"} 維修部已代為修正 ${recordedCorrectionCount} 項資料（免操作）`,
        body: "維修部已就地修正現場資料並確認完成，無需您重新提交。",
        targetFieldKey: firstCorrectedFieldKey,
        createdAt: now,
      });
    }
  }

  const ballState = computeBallState(
    {
      status: "approved",
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(nextData.createdById),
      createdByName: asNullableString(nextData.createdByName),
      technician: asNullableString(nextData.technician),
      lastEditedById: asNullableString(nextData.lastEditedById),
      lastEditedByName: asNullableString(nextData.lastEditedByName),
      lastConfirmedById: staff.userId,
      lastConfirmedByName: staff.name,
      updatedAt: nowIso,
      createdAt: toIsoUtc(row.created_at ?? nextData.createdAt, now),
    },
    stageEnteredAtDate,
    stageEnteredAtDate,
  );

  const response: ConfirmCaseResponseV1 = {
    caseId: row.id,
    serviceNo: asString(nextData.serviceNo ?? row.service_no ?? row.entry_no),
    ref: asString(nextData.ref),
    invoiceRef: asString(nextData.invoiceRef),
    rev: nextRev,
    status: "approved",
    serverVersion: newServerVersion,
    approvedAt: nowIso,
    confirmedByName: staff.name,
    ballState,
    recordedCorrectionCount,
    workerNoticeQueued,
  };

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'confirm', $3::jsonb, clock_timestamp())`,
    [
      caseId,
      staff.userId,
      JSON.stringify({
        version: newServerVersion,
        rev: nextRev,
        recordedCorrectionCount,
        workerNoticeQueued,
      }),
    ],
  );

  await recordDomainOutboxEventV1(client, {
    eventType: "case.confirmed",
    caseId,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: caseId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
      ...(asString(nextData.ref)
        ? [{ objectId: asString(nextData.ref), objectType: "quotation" as const, qualifier: "issued" }]
        : []),
      ...(asString(nextData.invoiceRef)
        ? [{ objectId: asString(nextData.invoiceRef), objectType: "invoice" as const, qualifier: "issued" }]
        : []),
    ],
    attributes: {
      fieldKey: firstCorrectedFieldKey,
      reasonCode: null,
      rev: nextRev,
      recordedCorrectionCount,
    },
    occurredAt: now,
  });

  if (idempotencyKey) {
    await client.query(
      `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
       VALUES ($1, $2, 'v1-confirm-idempotency', $3::jsonb, clock_timestamp())`,
      [
        caseId,
        staff.userId,
        JSON.stringify({
          idempotencyKey,
          requestHash,
          response,
        }),
      ],
    );
  }

  return response;
}

/**
 * Interface 3.3: POST /api/v1/cases/{caseId}/documents
 * Generates or reuses a protected formal PDF document and advances approved -> issued
 * for both quotation and invoice kinds.
 */
export async function generateDocumentV1(
  client: Queryable,
  store: ObjectStore,
  staff: Staff,
  rawCaseId: string,
  body: GenerateDocumentV1Body,
  options: { now?: Date } = {},
): Promise<GenerateDocumentResponseV1> {
  const caseId = parseCaseIdV1(rawCaseId);
  const now = options.now ?? new Date();

  const { rows } = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at, deleted_at
     FROM cases
     WHERE id = $1
     FOR UPDATE`,
    [caseId],
  );

  if (!rows.length || (rows[0] as LockedCaseRow).deleted_at != null) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const row = rows[0] as LockedCaseRow;
  if (staff.role === "worker" && (row.owner_user_id !== staff.userId || row.source !== "worker")) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const currentData = (row.data && typeof row.data === "object"
    ? row.data
    : {}) as Record<string, unknown>;

  if (staff.role === "worker" && body.kind !== "service") {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
      message: "任務尚未確認或您無權生成此類單據。",
      caseId,
    });
  }

  if (
    body.kind !== "service" &&
    (!["approved", "issued", "revision"].includes(row.status) || Boolean(currentData.imported))
  ) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
      message: "任務尚未確認或您無權生成此類單據。",
      caseId,
    });
  }

  const sourceKind = body.kind === "service" ? "service" : "confirmation";
  let resolvedRevision: number;

  if (body.revision !== null) {
    const revCheck = await client.query(
      `SELECT revision FROM case_versions WHERE case_id = $1 AND kind = $2 AND revision = $3`,
      [caseId, sourceKind, body.revision],
    );
    if (!revCheck.rows.length) {
      throw new ApiV1HttpError({
        status: 404,
        errorCode: "REVISION_NOT_FOUND",
        message: "找不到指定的歷史單據版本。",
        caseId,
      });
    }
    resolvedRevision = body.revision;
  } else {
    const latestRev = await client.query(
      `SELECT revision FROM case_versions WHERE case_id = $1 AND kind = $2 ORDER BY revision DESC LIMIT 1`,
      [caseId, sourceKind],
    );
    if (!latestRev.rows.length) {
      throw new ApiV1HttpError({
        status: 403,
        errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
        message: "任務尚未確認或您無權生成此類單據。",
        caseId,
      });
    }
    resolvedRevision = Number(latestRev.rows[0].revision);
  }

  const mappedKind: DocumentKind = body.kind === "confirmation" ? "confirmed-service" : body.kind;
  const previousRowVersion = Number(row.row_version);
  const wasApproved = row.status === "approved";
  const currentRev = Number(currentData.rev ?? row.quote_revision ?? 0);

  if ((body.kind === "quotation" || body.kind === "invoice") && wasApproved && resolvedRevision === currentRev) {
    await ensureOfficeHandler(client, staff, caseId, true, false);
  }

  let generated: { assetKey: string; record: CaseRecord };
  try {
    generated = await generateCaseDocument(
      client,
      store,
      staff,
      caseId,
      mappedKind,
      resolvedRevision,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "invalid-quotation-remarks-too-long") {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "REMARK_OVERFLOWS_SINGLE_PAGE",
        message: "備註內容過長無法排入單頁 PDF，請精簡文字後重試。",
        caseId,
        invalidFields: [
          {
            fieldKey: "remark",
            itemId: null,
            reason: "Quotation remark overflows single-page layout even at minimum 7pt font size",
          },
        ],
      });
    }
    if (msg === "forbidden" || msg === "missing-confirmation-fields") {
      throw new ApiV1HttpError({
        status: 403,
        errorCode: "DOCUMENT_NOT_READY_OR_FORBIDDEN",
        message: "任務尚未確認或您無權生成此類單據。",
        caseId,
      });
    }
    if (msg === "not-found" || msg === "invalid-revision") {
      throw new ApiV1HttpError({
        status: 404,
        errorCode: "REVISION_NOT_FOUND",
        message: "找不到指定的歷史單據版本。",
        caseId,
      });
    }
    throw err;
  }

  const shouldTransitionToIssued =
    (body.kind === "quotation" || body.kind === "invoice") &&
    wasApproved &&
    resolvedRevision === currentRev;

  const nowIso = now.toISOString();

  if (shouldTransitionToIssued) {
    const latestState = await client.query(
      `SELECT status, row_version, data FROM cases WHERE id = $1`,
      [caseId],
    );
    const dbRow = latestState.rows[0];
    const dbData = (dbRow.data && typeof dbRow.data === "object"
      ? dbRow.data
      : {}) as Record<string, unknown>;
    const updatedData: Record<string, unknown> = {
      ...dbData,
      status: "issued",
      issuedAt: dbData.issuedAt ?? nowIso,
    };
    const alreadyBumped = Number(dbRow.row_version) > previousRowVersion;

    await client.query(
      `UPDATE cases
       SET status = 'issued',
           stage_entered_at = $2::timestamptz,
           updated_at = $2::timestamptz,
           row_version = ${alreadyBumped ? "row_version" : "row_version + 1"},
           data = $3::jsonb
       WHERE id = $1`,
      [caseId, nowIso, JSON.stringify(updatedData)],
    );
  }

  // Read asset metadata sequentially
  const assetResult = await client.query(
    `SELECT byte_size, created_at FROM assets WHERE key = $1`,
    [generated.assetKey],
  );
  const assetRow = assetResult.rows[0];

  // Read authoritative post-operation case row sequentially
  const finalCaseResult = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at
     FROM cases
     WHERE id = $1`,
    [caseId],
  );
  const finalRow = finalCaseResult.rows[0] as CaseRowDb;
  const finalData = (finalRow.data && typeof finalRow.data === "object"
    ? finalRow.data
    : {}) as Record<string, unknown>;

  const generatedAt = toIsoUtc(assetRow?.created_at, now);
  const finalStageEnteredAt =
    shouldTransitionToIssued
      ? new Date(nowIso)
      : new Date(toIsoUtc(finalRow.stage_entered_at ?? finalRow.updated_at, now));

  const ballState = computeBallState(
    {
      status: finalRow.status,
      source: finalRow.source,
      ownerUserId: finalRow.owner_user_id,
      createdById: asNullableString(finalData.createdById),
      createdByName: asNullableString(finalData.createdByName),
      technician: asNullableString(finalData.technician),
      lastEditedById: asNullableString(finalData.lastEditedById),
      lastEditedByName: asNullableString(finalData.lastEditedByName),
      lastConfirmedById: asNullableString(finalData.lastConfirmedById),
      lastConfirmedByName: asNullableString(finalData.lastConfirmedByName),
      updatedAt: toIsoUtc(finalRow.updated_at, now),
      createdAt: toIsoUtc(finalRow.created_at ?? finalData.createdAt, now),
      submissionRound: Array.isArray(finalData.serviceDocuments)
        ? finalData.serviceDocuments.length
        : undefined,
    },
    finalStageEnteredAt,
    shouldTransitionToIssued ? finalStageEnteredAt : now,
  );

  const serviceNo = asString(finalData.serviceNo ?? finalRow.service_no ?? finalRow.entry_no);
  const ref = asString(finalData.ref ?? finalRow.quote_ref);
  const invoiceRef = asString(finalData.invoiceRef);
  const fileName = buildDocumentFileName(body.kind, resolvedRevision, {
    serviceNo,
    ref,
    invoiceRef,
    caseId: finalRow.id,
  });

  const docObjectRefs =
    body.kind === "quotation"
      ? [{ objectId: ref || generated.assetKey, objectType: "quotation" as const, qualifier: "artifact" }]
      : body.kind === "invoice"
        ? [{ objectId: invoiceRef || generated.assetKey, objectType: "invoice" as const, qualifier: "artifact" }]
        : [];

  await recordDomainOutboxEventV1(client, {
    eventType: "document.generated",
    caseId: finalRow.id,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: finalRow.id, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
      ...docObjectRefs,
    ],
    attributes: {
      fieldKey: null,
      reasonCode: null,
      kind: body.kind,
      revision: resolvedRevision,
    },
    occurredAt: now,
  });

  return {
    caseId: finalRow.id,
    kind: body.kind,
    revision: resolvedRevision,
    fileName,
    assetKey: generated.assetKey,
    downloadUrl: `/api/assets/${encodeURIComponent(generated.assetKey)}`,
    byteSize: Math.max(1, Number(assetRow?.byte_size ?? 1)),
    generatedAt,
    caseStatus: finalRow.status,
    serverVersion: Number(finalRow.row_version),
    ballState,
  };
}
