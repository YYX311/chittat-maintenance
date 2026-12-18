import { ensureOfficeHandler } from "../office-assignments";
import type { Staff } from "../access";
import { canSee, type CaseRecord } from "../case-rules";
import type { Queryable } from "../case-service";
import type { ObjectStore } from "../object-storage";
import { patchCaseV1 } from "./correction-confirm-service";
import { computeSha256Hex } from "../../src/sha256";
import { ApiV1HttpError, generateRequestId } from "./http";
import { submitCaseV1 } from "./return-submit-service";
import {
  FIELD_KEYS,
  parseCaseIdV1,
  parseRequiredIdempotencyKey,
  type CaseAssetUploadFormInputV1,
  type CaseStatusV1,
  type FieldKeyV1,
  type PatchCaseFieldsV1,
  type SyncBatchOperationV1,
  type SyncBatchV1Body,
} from "./schemas";
import { createCaseV1 } from "./workspace-service";

export type AllowedImageMimeV1 = "image/jpeg" | "image/png" | "image/webp";

export interface UploadCaseAssetResponseV1 {
  assetKey: string;
  url: string;
  sha256: string;
  byteSize: number;
  mimeType: AllowedImageMimeV1;
  deduplicated: boolean;
}

export interface SyncConflictingFieldV1 {
  fieldKey: FieldKeyV1;
  itemId: string | null;
  clientValue: string;
  serverValue: string;
}

export interface SyncConflictDetailV1 {
  currentServerVersion: number;
  currentStatus: CaseStatusV1;
  lastEditedByName: string | null;
  updatedAt: string;
  conflictingFields: SyncConflictingFieldV1[];
}

export type SyncOperationOutcomeV1 = "applied" | "duplicate" | "conflict" | "rejected";

export interface SyncBatchOperationResultV1 {
  operationId: string;
  caseId: string;
  serviceNo: string | null;
  outcome: SyncOperationOutcomeV1;
  newServerVersion: number | null;
  newStatus: CaseStatusV1 | null;
  errorCode: string | null;
  errorMessage: string | null;
  conflictDetail: SyncConflictDetailV1 | null;
}

export interface SyncBatchResponseV1 {
  batchId: string;
  processedAt: string;
  appliedCount: number;
  conflictCount: number;
  rejectedCount: number;
  results: SyncBatchOperationResultV1[];
}

export interface Loop5MutationOptions {
  now?: Date;
}

const ASSET_UPLOAD_ENDPOINT = "POST /api/v1/cases/:caseId/assets";
const SYNC_BATCH_ENDPOINT = "POST /api/v1/sync/batch";
const MAX_IMAGE_BYTES = 20_971_520; // 20 MB

const ALLOWED_IMAGE_MIME_SET = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const FIELD_KEY_SET = new Set<string>(FIELD_KEYS);

const SCALAR_CONFLICT_FIELD_KEYS: readonly FieldKeyV1[] = [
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
  "contractRef",
  "brand",
  "coverage",
  "coverageNotes",
  "material",
  "notes",
  "startedAt",
  "completedAt",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "projectId",
  "projectCode",
  "projectName",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "invoiceDate",
  "invoiceRef",
  "discountAmount",
  "chargeAmount",
];

const ITEM_CONFLICT_FIELD_KEYS: readonly FieldKeyV1[] = [
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
  "price",
];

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

async function sha256StringHex(payload: string): Promise<string> {
  return computeSha256Hex(new TextEncoder().encode(payload));
}

function hasValidImageMagic(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.length < pngMagic.length) return false;
    for (let i = 0; i < pngMagic.length; i += 1) {
      if (bytes[i] !== pngMagic[i]) return false;
    }
    return true;
  }
  if (mimeType === "image/webp") {
    if (bytes.length < 12) return false;
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

interface CaseVisibilityRow {
  id: string;
  owner_user_id: string;
  source: "worker" | "office";
  status: CaseStatusV1;
  row_version: number;
  entry_no?: string | null;
  service_no?: string | null;
  data: Record<string, unknown>;
  updated_at?: string | Date;
}

function isCaseVisibleToStaff(staff: Staff, row: CaseVisibilityRow): boolean {
  const data = row.data && typeof row.data === "object" ? row.data : {};
  const recordForVisibility: CaseRecord = {
    ...(data as CaseRecord),
    id: row.id,
    owner: asString(data.owner),
    createdById: asString(data.createdById) || row.owner_user_id,
    source: row.source,
    status: row.status,
  };
  if (staff.role === "worker" && row.owner_user_id !== staff.userId) {
    return false;
  }
  return canSee(staff, recordForVisibility);
}

/**
 * Interface 5.1: POST /api/v1/cases/{caseId}/assets
 * Uploads a client-compressed photo with X-Idempotency-Key & (case_id, sha256, asset_kind) deduplication.
 */
export async function uploadCaseAssetV1(
  client: Queryable,
  store: ObjectStore,
  staff: Staff,
  rawCaseId: string,
  input: CaseAssetUploadFormInputV1,
  rawIdempotencyKey: string,
): Promise<UploadCaseAssetResponseV1> {
  const caseId = parseCaseIdV1(rawCaseId);
  const idempotencyKey = parseRequiredIdempotencyKey(rawIdempotencyKey, caseId);

  const requestHash = await sha256StringHex(
    JSON.stringify({
      caseId,
      sha256: input.sha256,
      mimeType: input.mimeType,
      byteSize: input.bytes.length,
      originalByteSize: input.originalByteSize,
      capturedAt: input.capturedAt,
    }),
  );

  // 1. Check idempotency_records first
  const existingIdemp = await client.query(
    `SELECT operation_id, actor_user_id, endpoint, request_hash, response_payload
     FROM idempotency_records
     WHERE operation_id = $1`,
    [idempotencyKey],
  );

  if (existingIdemp.rows.length > 0) {
    const rec = existingIdemp.rows[0] as {
      actor_user_id: string;
      endpoint: string;
      request_hash: string;
      response_payload: UploadCaseAssetResponseV1;
    };
    if (
      rec.actor_user_id !== staff.userId ||
      rec.endpoint !== ASSET_UPLOAD_ENDPOINT ||
      rec.request_hash !== requestHash
    ) {
      throw new ApiV1HttpError({
        status: 409,
        errorCode: "IDEMPOTENCY_CONFLICT",
        message: "重複請求金鑰與原始請求內容不一致。",
        caseId,
      });
    }
    return {
      ...rec.response_payload,
      deduplicated: true,
    };
  }

  // 2. Lock case row
  const caseRes = await client.query(
    `SELECT id, owner_user_id, source, status, data, row_version
     FROM cases
     WHERE id = $1 AND deleted_at IS NULL
     FOR UPDATE`,
    [caseId],
  );

  if (!caseRes.rows.length) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到對應任務，請先同步建立草稿。",
      caseId,
    });
  }

  const row = caseRes.rows[0] as CaseVisibilityRow;
  if (!isCaseVisibleToStaff(staff, row)) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到對應任務，請先同步建立草稿。",
      caseId,
    });
  }

  await ensureOfficeHandler(client, staff, caseId, true, false);

  // 3. Role & status permission check
  const allowedToUpload =
    staff.role === "worker"
      ? row.owner_user_id === staff.userId &&
        (row.status === "editing" || row.status === "needsInfo")
      : row.source === "office" &&
        (row.status === "draft" || row.status === "revision");

  if (!allowedToUpload) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "PHOTO_UPLOAD_FORBIDDEN",
      message: "目前角色或任務狀態不允許新增相片。",
      caseId,
    });
  }

  // 4. Binary format, size, magic bytes, and SHA-256 verification
  if (
    !ALLOWED_IMAGE_MIME_SET.has(input.mimeType) ||
    input.bytes.length < 1 ||
    input.bytes.length > MAX_IMAGE_BYTES ||
    !hasValidImageMagic(input.bytes, input.mimeType)
  ) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
      message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
      caseId,
      invalidFields: [
        {
          fieldKey: "file",
          itemId: null,
          reason: "Image must be a valid JPEG, PNG, or WebP between 1 byte and 20MB",
        },
      ],
    });
  }

  const actualSha256 = await computeSha256Hex(input.bytes);
  if (actualSha256 !== input.sha256) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
      message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
      caseId,
      invalidFields: [
        {
          fieldKey: "sha256",
          itemId: null,
          reason: "Computed SHA-256 digest does not match supplied sha256",
        },
      ],
    });
  }

  // 5. Deduplication check via (case_id, sha256, asset_kind = 'photo')
  const existingAssetRes = await client.query(
    `SELECT key, content_type, byte_size, sha256
     FROM assets
     WHERE case_id = $1 AND sha256 = $2 AND asset_kind = 'photo'
     LIMIT 1`,
    [caseId, actualSha256],
  );

  if (existingAssetRes.rows.length > 0) {
    const existing = existingAssetRes.rows[0] as {
      key: string;
      content_type: string;
      byte_size: number;
      sha256: string;
    };
    const dedupResponse: UploadCaseAssetResponseV1 = {
      assetKey: existing.key,
      url: `/api/assets/${encodeURIComponent(existing.key)}`,
      sha256: existing.sha256,
      byteSize: Number(existing.byte_size),
      mimeType: existing.content_type as AllowedImageMimeV1,
      deduplicated: true,
    };
    await client.query(
      `INSERT INTO idempotency_records(
         operation_id, actor_user_id, endpoint, request_hash, response_payload
       )
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (operation_id) DO NOTHING`,
      [idempotencyKey, staff.userId, ASSET_UPLOAD_ENDPOINT, requestHash, JSON.stringify(dedupResponse)],
    );
    return dedupResponse;
  }

  // 6. Store binary in object store and insert asset + idempotency record
  const assetKey = generateRequestId().toLowerCase();
  const objectKey = `cases/${caseId}/${assetKey}`;
  await store.put(objectKey, input.bytes, input.mimeType);

  await client.query(
    `INSERT INTO assets(
       key, case_id, uploaded_by, object_key, content_type, byte_size,
       sha256, asset_kind, original_byte_size, captured_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'photo', $8, $9)`,
    [
      assetKey,
      caseId,
      staff.userId,
      objectKey,
      input.mimeType,
      input.bytes.length,
      actualSha256,
      input.originalByteSize,
      input.capturedAt,
    ],
  );

  const response: UploadCaseAssetResponseV1 = {
    assetKey,
    url: `/api/assets/${encodeURIComponent(assetKey)}`,
    sha256: actualSha256,
    byteSize: input.bytes.length,
    mimeType: input.mimeType as AllowedImageMimeV1,
    deduplicated: false,
  };

  await client.query(
    `INSERT INTO idempotency_records(
       operation_id, actor_user_id, endpoint, request_hash, response_payload
     )
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (operation_id) DO NOTHING`,
    [idempotencyKey, staff.userId, ASSET_UPLOAD_ENDPOINT, requestHash, JSON.stringify(response)],
  );

  return response;
}

async function withdrawCaseInSyncV1(
  client: Queryable,
  staff: Staff,
  caseId: string,
  baseServerVersion: number,
  now: Date,
): Promise<{
  caseId: string;
  serviceNo: string;
  status: CaseStatusV1;
  serverVersion: number;
}> {
  const { rows } = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, data, updated_at
     FROM cases
     WHERE id = $1 AND deleted_at IS NULL
     FOR UPDATE`,
    [caseId],
  );

  if (!rows.length) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  const row = rows[0] as CaseVisibilityRow;
  if (!isCaseVisibleToStaff(staff, row)) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  if (staff.role !== "worker" || row.owner_user_id !== staff.userId) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有負責該單的維修師傅可撤回已提交的任務。",
      caseId,
    });
  }

  if (Number(row.row_version) !== baseServerVersion) {
    throw new ApiV1HttpError({
      status: 409,
      errorCode: "VERSION_CONFLICT",
      message: "案件版本已變更，請核對差異。",
      caseId,
      expectedServerVersion: baseServerVersion,
      currentServerVersion: Number(row.row_version),
    });
  }

  if (row.status !== "submitted") {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "目前任務狀態不可撤回。",
      caseId,
    });
  }

  const nowIso = now.toISOString();
  const nextVersion = Number(row.row_version) + 1;
  const currentData = (row.data && typeof row.data === "object"
    ? row.data
    : {}) as Record<string, unknown>;
  const serviceNo = asString(currentData.serviceNo ?? row.service_no ?? row.entry_no);

  const updatedData: Record<string, unknown> = {
    ...currentData,
    status: "editing",
    updatedAt: nowIso,
    lastEditedById: staff.userId,
    lastEditedByName: staff.name,
  };

  await client.query(
    `UPDATE cases
     SET status = 'editing',
         row_version = $2,
         data = $3::jsonb,
         updated_at = $4,
         stage_entered_at = $4
     WHERE id = $1`,
    [caseId, nextVersion, JSON.stringify(updatedData), nowIso],
  );

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'withdraw', $3::jsonb, clock_timestamp())`,
    [
      caseId,
      staff.userId,
      JSON.stringify({
        fromStatus: "submitted",
        toStatus: "editing",
        version: nextVersion,
      }),
    ],
  );

  return {
    caseId: row.id,
    serviceNo,
    status: "editing",
    serverVersion: nextVersion,
  };
}

function computePatchConflictingFields(
  fields: PatchCaseFieldsV1 | undefined,
  serverData: Record<string, unknown>,
  staffRole: Staff["role"],
): SyncConflictingFieldV1[] {
  if (!fields) return [];
  const conflicts: SyncConflictingFieldV1[] = [];

  for (const fieldKey of SCALAR_CONFLICT_FIELD_KEYS) {
    const clientRaw = (fields as Record<string, unknown>)[fieldKey];
    if (clientRaw === undefined) continue;
    const clientValue = asString(clientRaw);
    const serverValue = asString(serverData[fieldKey]);
    if (clientValue !== serverValue) {
      conflicts.push({
        fieldKey,
        itemId: null,
        clientValue,
        serverValue,
      });
    }
  }

  if (fields.items !== undefined) {
    const serverItems = Array.isArray(serverData.items)
      ? (serverData.items as Record<string, unknown>[])
      : [];
    const serverById = new Map<string, Record<string, unknown>>();
    for (const item of serverItems) {
      if (item && typeof item === "object" && typeof item.id === "string") {
        serverById.set(item.id, item);
      }
    }

    let hadItemFieldDiff = false;
    for (const clientItem of fields.items) {
      const serverItem = serverById.get(clientItem.id);
      if (!serverItem) {
        conflicts.push({
          fieldKey: "items",
          itemId: clientItem.id,
          clientValue: JSON.stringify(clientItem),
          serverValue: "",
        });
        hadItemFieldDiff = true;
        continue;
      }
      for (const itemField of ITEM_CONFLICT_FIELD_KEYS) {
        if (itemField === "price" && staffRole === "worker") continue;
        const cVal = asString((clientItem as Record<string, unknown>)[itemField]);
        const sVal = asString(serverItem[itemField]);
        if (cVal !== sVal) {
          conflicts.push({
            fieldKey: itemField,
            itemId: clientItem.id,
            clientValue: cVal,
            serverValue: sVal,
          });
          hadItemFieldDiff = true;
        }
      }
    }

    if (!hadItemFieldDiff && fields.items.length !== serverItems.length) {
      conflicts.push({
        fieldKey: "items",
        itemId: null,
        clientValue: `${fields.items.length} items`,
        serverValue: `${serverItems.length} items`,
      });
    }
  }

  if (fields.photos !== undefined) {
    const serverPhotos = Array.isArray(serverData.photos)
      ? (serverData.photos as Record<string, unknown>[]).map((p) => ({
          id: asString(p?.id),
          assetKey: asString(p?.assetKey),
          name: asString(p?.name),
          caption: asString(p?.caption),
        }))
      : [];
    const clientPhotos = fields.photos.map((p) => ({
      id: p.id,
      assetKey: p.assetKey,
      name: p.name,
      caption: p.caption,
    }));
    const clientJson = JSON.stringify(clientPhotos);
    const serverJson = JSON.stringify(serverPhotos);
    if (clientJson !== serverJson) {
      conflicts.push({
        fieldKey: "photos",
        itemId: null,
        clientValue: clientJson,
        serverValue: serverJson,
      });
    }
  }

  if (fields.ledger !== undefined) {
    const clientJson = JSON.stringify(fields.ledger);
    const serverJson = JSON.stringify(Array.isArray(serverData.ledger) ? serverData.ledger : []);
    if (clientJson !== serverJson) {
      conflicts.push({
        fieldKey: "ledger",
        itemId: null,
        clientValue: clientJson,
        serverValue: serverJson,
      });
    }
  }

  return conflicts.filter((entry) => FIELD_KEY_SET.has(entry.fieldKey));
}

/**
 * Interface 5.2: POST /api/v1/sync/batch
 * Sequentially replays 1..25 offline operations in one DB transaction using SAVEPOINT op_i isolation.
 */
export async function syncBatchV1(
  client: Queryable,
  staff: Staff,
  body: SyncBatchV1Body,
  options: Loop5MutationOptions = {},
): Promise<SyncBatchResponseV1> {
  const now = options.now ?? new Date();
  const results: SyncBatchOperationResultV1[] = [];

  for (let i = 0; i < body.operations.length; i += 1) {
    const op: SyncBatchOperationV1 = body.operations[i];

    const requestHash = await sha256StringHex(
      JSON.stringify({
        kind: op.kind,
        caseId: op.caseId,
        baseServerVersion: op.baseServerVersion,
        createPayload: op.createPayload,
        patchPayload: op.patchPayload,
        submitPayload: op.submitPayload,
      }),
    );

    // 1. Check idempotency_records before touching savepoint
    const existingIdemp = await client.query(
      `SELECT actor_user_id, endpoint, request_hash, response_payload
       FROM idempotency_records
       WHERE operation_id = $1`,
      [op.operationId],
    );

    if (existingIdemp.rows.length > 0) {
      const rec = existingIdemp.rows[0] as {
        actor_user_id: string;
        endpoint: string;
        request_hash: string;
        response_payload: SyncBatchOperationResultV1;
      };
      if (
        rec.actor_user_id === staff.userId &&
        rec.endpoint === SYNC_BATCH_ENDPOINT &&
        rec.request_hash === requestHash
      ) {
        results.push({
          ...rec.response_payload,
          outcome: "duplicate",
        });
      } else {
        results.push({
          operationId: op.operationId,
          caseId: op.caseId,
          serviceNo: null,
          outcome: "rejected",
          newServerVersion: null,
          newStatus: null,
          errorCode: "IDEMPOTENCY_CONFLICT",
          errorMessage: "重複操作識別碼與原始內容不一致。",
          conflictDetail: null,
        });
      }
      continue;
    }

    const spName = `op_${i}`;
    await client.query(`SAVEPOINT ${spName}`);

    try {
      let opResult: SyncBatchOperationResultV1;

      if (op.kind === "createCase") {
        const created = await createCaseV1(
          client,
          staff,
          {
            clientId: op.caseId,
            ...op.createPayload!,
          },
          now,
        );
        opResult = {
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
      } else if (op.kind === "patchCase") {
        const patched = await patchCaseV1(
          client,
          staff,
          op.caseId,
          {
            serverVersion: op.baseServerVersion!,
            fields: op.patchPayload!.fields,
            correctionReasons: op.patchPayload!.correctionReasons,
          },
          { now },
        );
        opResult = {
          operationId: op.operationId,
          caseId: patched.caseId,
          serviceNo: patched.serviceNo,
          outcome: "applied",
          newServerVersion: patched.serverVersion,
          newStatus: patched.status,
          errorCode: null,
          errorMessage: null,
          conflictDetail: null,
        };
      } else if (op.kind === "submitCase") {
        const submitted = await submitCaseV1(
          client,
          staff,
          op.caseId,
          {
            serverVersion: op.baseServerVersion!,
            resolutions: op.submitPayload!.resolutions,
          },
          { now },
        );
        opResult = {
          operationId: op.operationId,
          caseId: submitted.caseId,
          serviceNo: submitted.serviceNo,
          outcome: "applied",
          newServerVersion: submitted.serverVersion,
          newStatus: submitted.status,
          errorCode: null,
          errorMessage: null,
          conflictDetail: null,
        };
      } else {
        const withdrawn = await withdrawCaseInSyncV1(
          client,
          staff,
          op.caseId,
          op.baseServerVersion!,
          now,
        );
        opResult = {
          operationId: op.operationId,
          caseId: withdrawn.caseId,
          serviceNo: withdrawn.serviceNo,
          outcome: "applied",
          newServerVersion: withdrawn.serverVersion,
          newStatus: withdrawn.status,
          errorCode: null,
          errorMessage: null,
          conflictDetail: null,
        };
      }

      await client.query(
        `INSERT INTO idempotency_records(
           operation_id, actor_user_id, endpoint, request_hash, response_payload
         )
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (operation_id) DO NOTHING`,
        [op.operationId, staff.userId, SYNC_BATCH_ENDPOINT, requestHash, JSON.stringify(opResult)],
      );
      await client.query(`RELEASE SAVEPOINT ${spName}`);
      results.push(opResult);
    } catch (err) {
      await client.query(`ROLLBACK TO SAVEPOINT ${spName}`);
      await client.query(`RELEASE SAVEPOINT ${spName}`);

      const apiErr = err instanceof ApiV1HttpError ? err : null;

      // Inspect current server case row (if visible) for conflict diff or metadata
      const currentRes = await client.query(
        `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, data, updated_at
         FROM cases
         WHERE id = $1 AND deleted_at IS NULL`,
        [op.caseId],
      );
      const rawRow = currentRes.rows.length > 0 ? (currentRes.rows[0] as CaseVisibilityRow) : null;
      const visibleRow = rawRow && isCaseVisibleToStaff(staff, rawRow) ? rawRow : null;
      const serverData =
        visibleRow && visibleRow.data && typeof visibleRow.data === "object"
          ? visibleRow.data
          : {};
      const serverServiceNo = visibleRow
        ? asNullableString(serverData.serviceNo ?? visibleRow.service_no ?? visibleRow.entry_no)
        : null;

      const isVersionConflict =
        apiErr?.errorCode === "VERSION_CONFLICT" ||
        (op.baseServerVersion !== null &&
          visibleRow !== null &&
          Number(visibleRow.row_version) !== op.baseServerVersion &&
          (apiErr?.errorCode === "CASE_NOT_EDITABLE" ||
            apiErr?.errorCode === "FORBIDDEN_ROLE_OR_STATUS"));

      if (isVersionConflict && visibleRow) {
        const conflictingFields =
          op.kind === "patchCase"
            ? computePatchConflictingFields(op.patchPayload?.fields, serverData, staff.role)
            : [];

        results.push({
          operationId: op.operationId,
          caseId: op.caseId,
          serviceNo: serverServiceNo,
          outcome: "conflict",
          newServerVersion: Number(visibleRow.row_version),
          newStatus: visibleRow.status,
          errorCode: "VERSION_CONFLICT",
          errorMessage:
            apiErr?.errorCode === "VERSION_CONFLICT"
              ? apiErr.message
              : "案件版本已變更，請核對差異。",
          conflictDetail: {
            currentServerVersion: Number(visibleRow.row_version),
            currentStatus: visibleRow.status,
            lastEditedByName: asNullableString(serverData.lastEditedByName),
            updatedAt: toIsoUtc(visibleRow.updated_at, now),
            conflictingFields,
          },
        });
      } else {
        results.push({
          operationId: op.operationId,
          caseId: op.caseId,
          serviceNo: serverServiceNo,
          outcome: "rejected",
          newServerVersion: visibleRow ? Number(visibleRow.row_version) : null,
          newStatus: visibleRow ? visibleRow.status : null,
          errorCode: apiErr ? apiErr.errorCode : "OPERATION_FAILED",
          errorMessage: apiErr ? apiErr.message : "操作執行失敗。",
          conflictDetail: null,
        });
      }
    }
  }

  let appliedCount = 0;
  let conflictCount = 0;
  let rejectedCount = 0;
  for (const r of results) {
    if (r.outcome === "applied") appliedCount += 1;
    else if (r.outcome === "conflict") conflictCount += 1;
    else if (r.outcome === "rejected") rejectedCount += 1;
  }

  return {
    batchId: body.batchId,
    processedAt: now.toISOString(),
    appliedCount,
    conflictCount,
    rejectedCount,
    results,
  };
}
