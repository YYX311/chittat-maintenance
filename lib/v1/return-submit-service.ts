import { ensureOfficeHandler, notifyOfficeSubmission, currentOfficeAssignee } from "../office-assignments";
import { requiredIssues } from "../../src/required-fields.js";
import type { Staff } from "../access";
import { validateWorkerSubmission, type CaseRecord } from "../case-rules";
import type { Queryable } from "../case-service";
import { computeBallState, type BallStateV1 } from "./ball-state";
import {
  serializeFeedbackRowV1,
  type CaseFeedbackRowDb,
  type CaseRowDb,
  type FeedbackItemV1,
} from "./case-serializer";
import { ApiV1HttpError, generateRequestId, type InvalidFieldDetail } from "./http";
import {
  createStaffNotificationV1,
  hasActivePushSubscriptionV1,
} from "./notifications-service";
import { hasReturnedFieldChanged } from "../returned-field";
import { recordDomainOutboxEventV1 } from "./research-events-service";
import {
  ITEM_LEVEL_RETURN_FIELD_KEY_SET,
  parseCaseIdV1,
  type FieldKeyV1,
  type ReturnCaseV1Body,
  type SubmitCaseV1Body,
} from "./schemas";

export interface ReturnCaseResponseV1 {
  caseId: string;
  serviceNo: string;
  status: "needsInfo";
  serverVersion: number;
  updatedAt: string;
  ballState: BallStateV1;
  feedbackItems: FeedbackItemV1[];
  notificationQueued: boolean;
}

export interface SurveyPromptV1 {
  shouldPrompt: boolean;
  caseVersion: number;
}

export interface SubmitCaseResponseV1 {
  caseId: string;
  serviceNo: string;
  status: "submitted";
  serverVersion: number;
  submissionRound: number;
  submittedAt: string;
  ballState: BallStateV1;
  surveyPrompt: SurveyPromptV1;
}

export interface Loop2MutationOptions {
  idempotencyKey?: string | null;
  now?: Date;
}

interface LockedCaseRow extends CaseRowDb {
  deleted_at: string | Date | null;
}

function generateUuidV4(): string {
  return generateRequestId().toLowerCase();
}

async function sha256Hex(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Deterministic survey prompt sampler using FNV-1a 32-bit hash (pure Web-standard, no RNG).
 */
export function shouldSampleSurvey(caseId: string, caseVersion: number): boolean {
  const input = `${caseId}:${caseVersion}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 4 === 0;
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

async function allocateServiceNo(client: Queryable): Promise<string> {
  const { rows } = await client.query(
    `INSERT INTO counters(key, value) VALUES ('service', 1)
     ON CONFLICT(key) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
  );
  return `CT-MNA-${String(Number(rows[0].value)).padStart(4, "0")}`;
}

function validateWorkerRequiredFieldsV1(data: Record<string, unknown>, caseId: string): void {
  const recordForValidation: CaseRecord = {
    ...(data as CaseRecord),
    items: Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [],
    photos: Array.isArray(data.photos) ? (data.photos as Record<string, unknown>[]) : [],
    // Loop 2 handles structured feedback resolution explicitly via case_feedback_items.
    feedback: [],
  };

  try {
    validateWorkerSubmission(recordForValidation);
  } catch (err) {
    const errorObj = err as Error & { missingFields?: unknown[] };
    const invalidFields: InvalidFieldDetail[] = [];

    if (errorObj.message === "missing-service-fields") {
      const issues = requiredIssues(recordForValidation, true);
      for (const issue of issues) {
        const entry = issue as { field: string; itemId?: string; hk?: string; en?: string };
        invalidFields.push({
          fieldKey: String(entry.field || "request").slice(0, 64),
          itemId: entry.itemId ? String(entry.itemId).slice(0, 100) : null,
          reason: String(entry.hk || entry.en || "Required field is missing").slice(0, 300),
        });
      }
      if (invalidFields.length === 0 && Array.isArray(errorObj.missingFields)) {
        for (const key of errorObj.missingFields) {
          invalidFields.push({
            fieldKey: String(key || "request").slice(0, 64),
            itemId: null,
            reason: "Required field is missing",
          });
        }
      }
    } else if (errorObj.message === "invalid-time-range") {
      invalidFields.push({
        fieldKey: "completedAt",
        itemId: null,
        reason: "完工時間不可早於開工時間。",
      });
    } else if (errorObj.message === "missing-items") {
      invalidFields.push({
        fieldKey: "items",
        itemId: null,
        reason: "請至少填寫一項有效工作明細與數量。",
      });
    } else if (errorObj.message === "missing-evidence") {
      invalidFields.push({
        fieldKey: "photos",
        itemId: null,
        reason: "請上載現場相片或填寫現場描述。",
      });
    } else {
      invalidFields.push({
        fieldKey: "request",
        itemId: null,
        reason: String(errorObj.message || "Missing required fields").slice(0, 300),
      });
    }

    throw new ApiV1HttpError({
      status: 400,
      errorCode: "MISSING_REQUIRED_FIELDS",
      message: "尚有必填欄位未完成，請檢查標紅項目。",
      caseId,
      invalidFields,
    });
  }
}

export async function returnCaseV1(
  client: Queryable,
  staff: Staff,
  rawCaseId: string,
  body: ReturnCaseV1Body,
  options: Loop2MutationOptions = {},
): Promise<ReturnCaseResponseV1> {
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
  const data = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;

  if (staff.role === "worker") {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "目前任務狀態不允許執行退回操作。",
      caseId,
    });
  }

  const requestHash = await sha256Hex(
    JSON.stringify({
      serverVersion: body.serverVersion,
      items: body.items.map((item) => ({
        fieldKey: item.fieldKey,
        itemId: item.itemId,
        photoId: item.photoId,
        reasonCode: item.reasonCode,
        instruction: item.instruction.trim(),
      })),
    }),
  );

  // Idempotency replay check BEFORE status / version conflict checks
  if (idempotencyKey) {
    const existingAudit = await client.query(
      `SELECT detail, created_at
       FROM audit_events
       WHERE case_id = $1
         AND actor_user_id = $2
         AND action = 'return'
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

      const feedbackIds = Array.isArray(detail.feedbackIds)
        ? detail.feedbackIds.map((id) => String(id))
        : [];
      const feedbackQuery =
        feedbackIds.length > 0
          ? await client.query(
              `SELECT f.id, f.case_id, f.submission_round, f.field_key, f.item_id, f.photo_id,
                      f.reason_code, f.instruction, f.created_by, u.name AS created_by_name,
                      f.created_at, f.addressed, f.worker_reply, f.resolved, f.resolved_at
               FROM case_feedback_items f
               LEFT JOIN "user" u ON u.id = f.created_by
               WHERE f.case_id = $1 AND f.id = ANY($2::text[])
               ORDER BY f.created_at ASC, f.id ASC`,
              [caseId, feedbackIds],
            )
          : await client.query(
              `SELECT f.id, f.case_id, f.submission_round, f.field_key, f.item_id, f.photo_id,
                      f.reason_code, f.instruction, f.created_by, u.name AS created_by_name,
                      f.created_at, f.addressed, f.worker_reply, f.resolved, f.resolved_at
               FROM case_feedback_items f
               LEFT JOIN "user" u ON u.id = f.created_by
               WHERE f.case_id = $1 AND f.resolved = FALSE AND f.field_key <> 'customerSignature'
               ORDER BY f.created_at ASC, f.id ASC`,
              [caseId],
            );

      const orderById = new Map(feedbackIds.map((id, idx) => [id, idx]));
      const orderedRows = [...(feedbackQuery.rows as CaseFeedbackRowDb[])].sort((a, b) => {
        const ia = orderById.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const ib = orderById.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });
      const feedbackItems = orderedRows.map((entry) => serializeFeedbackRowV1(entry, now));
      const returnedAtIso = toIsoUtc(
        detail.returnedAt ?? row.stage_entered_at ?? row.updated_at,
        now,
      );
      const returnedAtDate = new Date(returnedAtIso);
      const unresolvedCount = Math.max(
        feedbackItems.filter((item) => !item.resolved).length,
        Number(detail.count ?? feedbackItems.length) || feedbackItems.length,
      );
      const serviceNo = asString(data.serviceNo ?? row.service_no ?? row.entry_no);

      const ballState = computeBallState(
        {
          status: "needsInfo",
          source: row.source,
          ownerUserId: row.owner_user_id,
          createdById: asNullableString(data.createdById),
          createdByName: asNullableString(data.createdByName),
          technician: asNullableString(data.technician),
          updatedAt: returnedAtIso,
          createdAt: toIsoUtc(row.created_at ?? data.createdAt, now),
          unresolvedFeedbackCount: unresolvedCount,
        },
        returnedAtDate,
        returnedAtDate,
      );

      return {
        caseId: row.id,
        serviceNo,
        status: "needsInfo",
        serverVersion: Math.max(1, Number(detail.version ?? row.row_version)),
        updatedAt: returnedAtIso,
        ballState,
        feedbackItems,
        notificationQueued: false,
      };
    }
  }

  await ensureOfficeHandler(client, staff, caseId, true);

  if (row.source !== "worker" || !row.owner_user_id || !["submitted", "draft"].includes(row.status)) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有由維修人員提交、且有原負責人的任務可退回。",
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

  const validItemIds = new Set<string>(
    (Array.isArray(data.items) ? data.items : [])
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
      .map((entry) => asString(entry.id).trim())
      .filter(Boolean),
  );

  const validPhotoIds = new Set<string>(
    (Array.isArray(data.photos) ? data.photos : [])
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
      .map((entry) => asString(entry.id).trim())
      .filter(Boolean),
  );

  const domainInvalidFields: InvalidFieldDetail[] = [];
  for (const item of body.items) {
    const isItemLevel = ITEM_LEVEL_RETURN_FIELD_KEY_SET.has(item.fieldKey);
    if (isItemLevel) {
      if (!item.itemId || !validItemIds.has(item.itemId)) {
        domainInvalidFields.push({
          fieldKey: item.fieldKey,
          itemId: item.itemId,
          reason: `Referenced work item "${item.itemId ?? ""}" does not exist on this case`,
        });
      }
    } else if (item.itemId !== null) {
      domainInvalidFields.push({
        fieldKey: item.fieldKey,
        itemId: item.itemId,
        reason: `Non-item field "${item.fieldKey}" must have itemId set to null`,
      });
    }

    if (item.photoId !== null && !validPhotoIds.has(item.photoId)) {
      domainInvalidFields.push({
        fieldKey: item.fieldKey,
        itemId: item.itemId,
        reason: `Referenced photo "${item.photoId}" does not exist on this case`,
      });
    }
  }

  if (domainInvalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_RETURN_ITEMS",
      message: "請至少標註一項具體退回欄位及說明。",
      caseId,
      invalidFields: domainInvalidFields,
    });
  }

  const submissionRound = Math.max(
    1,
    Array.isArray(data.serviceDocuments) ? data.serviceDocuments.length : 1,
  );
  const nowIso = now.toISOString();

  const insertedFeedbackItems: FeedbackItemV1[] = [];
  const legacyAppends: Record<string, unknown>[] = [];

  for (const item of body.items) {
    const feedbackId = generateUuidV4();
    const instruction = item.instruction.trim();
    const inserted = await client.query(
      `INSERT INTO case_feedback_items (
         id, case_id, submission_round, field_key, item_id, photo_id,
         reason_code, instruction, created_by, created_at,
         addressed, worker_reply, resolved, resolved_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz, FALSE, '', FALSE, NULL)
       RETURNING id, case_id, submission_round, field_key, item_id, photo_id,
                 reason_code, instruction, created_by, created_at,
                 addressed, worker_reply, resolved, resolved_at`,
      [
        feedbackId,
        caseId,
        submissionRound,
        item.fieldKey,
        item.itemId,
        item.photoId,
        item.reasonCode,
        instruction,
        staff.userId,
        nowIso,
      ],
    );

    const insertedRow = inserted.rows[0] as CaseFeedbackRowDb;
    insertedFeedbackItems.push(
      serializeFeedbackRowV1({ ...insertedRow, created_by_name: staff.name }, now),
    );

    legacyAppends.push({
      id: feedbackId,
      submissionRound,
      field: item.fieldKey,
      fieldKey: item.fieldKey,
      itemId: item.itemId,
      photoId: item.photoId,
      reasonCode: item.reasonCode,
      text: instruction,
      instruction,
      createdByName: staff.name,
      at: nowIso,
      createdAt: nowIso,
      addressed: false,
      workerReply: "",
      resolved: false,
      resolvedAt: null,
    });
  }

  const existingLegacyFeedback = Array.isArray(data.feedback) ? data.feedback : [];
  const nextData: Record<string, unknown> = {
    ...data,
    status: "needsInfo",
    feedback: [...existingLegacyFeedback, ...legacyAppends],
  };

  const updated = await client.query(
    `UPDATE cases
     SET status = 'needsInfo',
         stage_entered_at = $2::timestamptz,
         row_version = row_version + 1,
         updated_at = $2::timestamptz,
         data = $3::jsonb
     WHERE id = $1
     RETURNING row_version, updated_at, stage_entered_at`,
    [caseId, nowIso, JSON.stringify(nextData)],
  );

  const newServerVersion = Number(updated.rows[0].row_version);
  const updatedAtIso = toIsoUtc(updated.rows[0].updated_at, now);
  const stageEnteredAtDate = new Date(toIsoUtc(updated.rows[0].stage_entered_at, now));

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'return', $3::jsonb, clock_timestamp())`,
    [
      caseId,
      staff.userId,
      JSON.stringify({
        version: newServerVersion,
        count: insertedFeedbackItems.length,
        reasons: body.items.map((item) => item.reasonCode),
        fields: body.items.map((item) => item.fieldKey),
        feedbackIds: insertedFeedbackItems.map((item) => item.id),
        returnedAt: updatedAtIso,
        idempotencyKey,
        requestHash,
      }),
    ],
  );

  await recordDomainOutboxEventV1(client, {
    eventType: "case.returned",
    caseId,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: caseId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
    ],
    attributes: {
      fieldKey: insertedFeedbackItems[0]?.fieldKey ?? null,
      reasonCode: insertedFeedbackItems[0]?.reasonCode ?? null,
      returnItemCount: insertedFeedbackItems.length,
      submissionRound,
    },
    occurredAt: now,
  });

  const unresolvedCountQuery = await client.query(
    `SELECT count(*)::int AS n
     FROM case_feedback_items
     WHERE case_id = $1 AND resolved = FALSE AND field_key <> 'customerSignature'`,
    [caseId],
  );
  const unresolvedCount = Math.max(
    insertedFeedbackItems.length,
    Number(unresolvedCountQuery.rows[0]?.n ?? 0),
  );

  const serviceNo = asString(nextData.serviceNo ?? row.service_no ?? row.entry_no);
  const ballState = computeBallState(
    {
      status: "needsInfo",
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(nextData.createdById),
      createdByName: asNullableString(nextData.createdByName),
      technician: asNullableString(nextData.technician),
      updatedAt: updatedAtIso,
      createdAt: toIsoUtc(row.created_at ?? nextData.createdAt, now),
      unresolvedFeedbackCount: unresolvedCount,
    },
    stageEnteredAtDate,
    stageEnteredAtDate,
  );

  const firstReturnedFieldKey = (insertedFeedbackItems[0]?.fieldKey ?? null) as FieldKeyV1 | null;
  let notificationQueued = false;
  if (row.owner_user_id) {
    await createStaffNotificationV1(client, {
      recipientUserId: row.owner_user_id,
      kind: "caseReturned",
      actionRequired: true,
      caseId: row.id,
      serviceNo: serviceNo || null,
      title: `${serviceNo || "維修任務"} 需補充 ${insertedFeedbackItems.length} 項現場資料`,
      body: "維修部已標註需補充或更正的欄位，請點擊直接跳轉修改。",
      targetFieldKey: firstReturnedFieldKey,
      createdAt: now,
    });
    notificationQueued = await hasActivePushSubscriptionV1(client, row.owner_user_id);
  }

  return {
    caseId: row.id,
    serviceNo,
    status: "needsInfo",
    serverVersion: newServerVersion,
    updatedAt: updatedAtIso,
    ballState,
    feedbackItems: insertedFeedbackItems,
    notificationQueued,
  };
}

export async function submitCaseV1(
  client: Queryable,
  staff: Staff,
  rawCaseId: string,
  body: SubmitCaseV1Body,
  options: Loop2MutationOptions = {},
): Promise<SubmitCaseResponseV1> {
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
  const data = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;

  if (staff.role !== "worker" || row.owner_user_id !== staff.userId || row.source !== "worker") {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有負責該單的維修師傅可在草稿或退回狀態提交。",
      caseId,
    });
  }

  const requestHash = await sha256Hex(
    JSON.stringify({
      serverVersion: body.serverVersion,
      resolutions: body.resolutions.map((r) => ({
        feedbackId: r.feedbackId,
        workerReply: r.workerReply.trim(),
      })),
    }),
  );

  // Idempotency replay check BEFORE status / version conflict checks
  if (idempotencyKey) {
    const existingAudit = await client.query(
      `SELECT detail, created_at
       FROM audit_events
       WHERE case_id = $1
         AND actor_user_id = $2
         AND action = 'submit'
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

      const recordedVersion = Math.max(1, Number(detail.version ?? row.row_version));
      const recordedRound = Math.max(
        1,
        Number(
          detail.submissionRound ??
            (Array.isArray(data.serviceDocuments) ? data.serviceDocuments.length : 1),
        ),
      );
      const submittedAtIso = toIsoUtc(
        detail.submittedAt ?? data.submittedAt ?? row.stage_entered_at ?? row.updated_at,
        now,
      );
      const submittedAtDate = new Date(submittedAtIso);
      const serviceNo = asString(data.serviceNo ?? row.service_no ?? row.entry_no);

      const ballState = computeBallState(
        {
          status: "submitted",
          source: row.source,
          ownerUserId: row.owner_user_id,
          createdById: asNullableString(data.createdById),
          createdByName: asNullableString(data.createdByName),
          technician: asNullableString(data.technician),
          updatedAt: submittedAtIso,
          createdAt: toIsoUtc(row.created_at ?? data.createdAt, now),
          submissionRound: recordedRound,
        },
        submittedAtDate,
        submittedAtDate,
      );

      return {
        caseId: row.id,
        serviceNo,
        status: "submitted",
        serverVersion: recordedVersion,
        submissionRound: recordedRound,
        submittedAt: submittedAtIso,
        ballState,
        surveyPrompt: {
          shouldPrompt: shouldSampleSurvey(row.id, recordedVersion),
          caseVersion: recordedVersion,
        },
      };
    }
  }

  if (!["editing", "needsInfo"].includes(row.status)) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: "只有負責該單的維修師傅可在草稿或退回狀態提交。",
      caseId,
    });
  }

  if (Number(row.row_version) !== body.serverVersion) {
    throw new ApiV1HttpError({
      status: 409,
      errorCode: "VERSION_CONFLICT",
      message: "案件已被更新，請刷新後重試。",
      caseId,
      expectedServerVersion: body.serverVersion,
      currentServerVersion: Number(row.row_version),
    });
  }

  validateWorkerRequiredFieldsV1(data, caseId);

  const latestServiceVersionQuery = await client.query(
    `SELECT revision, snapshot
     FROM case_versions
     WHERE case_id = $1 AND kind = 'service'
     ORDER BY revision DESC
     LIMIT 1`,
    [caseId],
  );
  const latestServiceRow = latestServiceVersionQuery.rows[0] as
    | { revision: number; snapshot: Record<string, unknown> }
    | undefined;
  const priorSnapshot =
    latestServiceRow?.snapshot && typeof latestServiceRow.snapshot === "object"
      ? latestServiceRow.snapshot
      : null;

  const submittedAtIso = now.toISOString();
  const resolutionById = new Map<string, string>();
  let resolvedCount = 0;

  if (row.status === "needsInfo") {
    const unresolvedQuery = await client.query(
      `SELECT id, case_id, submission_round, field_key, item_id, photo_id, reason_code,
              instruction, created_by, created_at, addressed, worker_reply, resolved, resolved_at
       FROM case_feedback_items
       WHERE case_id = $1 AND resolved = FALSE AND field_key <> 'customerSignature'
       ORDER BY created_at ASC, id ASC`,
      [caseId],
    );
    const unresolvedRows = unresolvedQuery.rows as CaseFeedbackRowDb[];
    const unresolvedById = new Map(unresolvedRows.map((entry) => [entry.id, entry]));
    const invalidFields: InvalidFieldDetail[] = [];

    for (const resolution of body.resolutions) {
      if (resolutionById.has(resolution.feedbackId)) {
        invalidFields.push({
          fieldKey: "resolutions",
          itemId: null,
          reason: `Duplicate resolution for feedbackId "${resolution.feedbackId}"`,
        });
        continue;
      }
      if (!unresolvedById.has(resolution.feedbackId)) {
        invalidFields.push({
          fieldKey: "resolutions",
          itemId: null,
          reason: `Unknown or already resolved feedbackId "${resolution.feedbackId}"`,
        });
        continue;
      }
      resolutionById.set(resolution.feedbackId, resolution.workerReply.trim());
    }

    for (const feedbackRow of unresolvedRows) {
      if (!resolutionById.has(feedbackRow.id)) {
        invalidFields.push({
          fieldKey: feedbackRow.field_key,
          itemId: feedbackRow.item_id,
          reason: `Missing resolution for returned feedback item "${feedbackRow.id}"`,
        });
        continue;
      }

      const workerReply = resolutionById.get(feedbackRow.id) ?? "";
      const changed = hasReturnedFieldChanged(feedbackRow.field_key,
        ITEM_LEVEL_RETURN_FIELD_KEY_SET.has(feedbackRow.field_key) ? feedbackRow.item_id : null, data, priorSnapshot);
      if (!changed && workerReply.length < 2) {
        invalidFields.push({
          fieldKey: feedbackRow.field_key,
          itemId: feedbackRow.item_id,
          reason: "Returned field was not changed; workerReply must be at least 2 characters",
        });
      }
    }

    if (invalidFields.length > 0) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "UNRESOLVED_FEEDBACK_ITEMS",
        message: "尚有退回標註項目未處理或未填寫補充說明。",
        caseId,
        invalidFields,
      });
    }

    for (const feedbackRow of unresolvedRows) {
      const workerReply = resolutionById.get(feedbackRow.id) ?? "";
      await client.query(
        `UPDATE case_feedback_items
         SET addressed = TRUE,
             worker_reply = $2,
             resolved = TRUE,
             resolved_at = $3::timestamptz
         WHERE id = $1 AND case_id = $4`,
        [feedbackRow.id, workerReply, submittedAtIso, caseId],
      );
      resolvedCount += 1;
    }
  } else if (body.resolutions.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "UNRESOLVED_FEEDBACK_ITEMS",
      message: "尚有退回標註項目未處理或未填寫補充說明。",
      caseId,
      invalidFields: body.resolutions.map((r) => ({
        fieldKey: "resolutions",
        itemId: null,
        reason: `Unexpected feedbackId "${r.feedbackId}" when case has no unresolved returns`,
      })),
    });
  }

  let serviceNo = asString(data.serviceNo ?? row.service_no).trim();
  if (!serviceNo) {
    serviceNo = await allocateServiceNo(client);
  }

  const currentItems = Array.isArray(data.items)
    ? (data.items as Record<string, unknown>[])
    : [];
  const difficulty = currentItems.length > 4 ? "high" : currentItems.length > 1 ? "medium" : "low";
  await client.query(
    `UPDATE research_cases SET difficulty = $2
     WHERE case_id = $1 AND trial_period IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM audit_events WHERE case_id = $1 AND action = 'submit')`,
    [caseId, difficulty],
  );

  const existingServiceDocs = Array.isArray(data.serviceDocuments) ? data.serviceDocuments : [];
  const nextRevision = Math.max(
    existingServiceDocs.length,
    latestServiceRow ? Number(latestServiceRow.revision) + 1 : 0,
  );
  const submissionRound = nextRevision + 1;

  const existingLegacyFeedback = Array.isArray(data.feedback) ? data.feedback : [];
  const nextLegacyFeedback = existingLegacyFeedback.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const rec = entry as Record<string, unknown>;
    const id = asString(rec.id);
    const reply = resolutionById.has(id) ? resolutionById.get(id) : rec.workerReply;
    return {
      ...rec,
      addressed: true,
      workerReply: typeof reply === "string" ? reply : "",
      resolved: true,
      resolvedAt: rec.resolvedAt ?? submittedAtIso,
    };
  });

  const nextData: Record<string, unknown> = {
    ...data,
    serviceNo,
    entryNo: asString(data.entryNo ?? row.entry_no) || serviceNo,
    status: "submitted",
    submittedAt: submittedAtIso,
    feedback: nextLegacyFeedback,
  };

  const serviceSnapshot: Record<string, unknown> = {
    ...nextData,
    items: currentItems.map((item) => ({ ...item, price: "" })),
    history: [],
    approvalHistory: [],
    invoiceHistory: [],
    serviceDocuments: [],
    approvedSnapshot: undefined,
  };

  await client.query(
    `INSERT INTO case_versions(id, case_id, kind, revision, snapshot, created_by)
     VALUES ($1, $2, 'service', $3, $4::jsonb, $5)`,
    [generateUuidV4(), caseId, nextRevision, JSON.stringify(serviceSnapshot), staff.userId],
  );

  nextData.serviceDocuments = [
    ...existingServiceDocs,
    {
      at: submittedAtIso,
      rev: nextRevision,
      snapshot: serviceSnapshot,
      assetKey: null,
    },
  ];

  const updated = await client.query(
    `UPDATE cases
     SET status = 'submitted',
         service_no = $2,
         stage_entered_at = $3::timestamptz,
         row_version = row_version + 1,
         updated_at = $3::timestamptz,
         data = $4::jsonb
     WHERE id = $1
     RETURNING row_version, updated_at, stage_entered_at`,
    [caseId, serviceNo, submittedAtIso, JSON.stringify(nextData)],
  );

  const newServerVersion = Number(updated.rows[0].row_version);
  const stageEnteredAtDate = new Date(toIsoUtc(updated.rows[0].stage_entered_at, now));

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'submit', $3::jsonb, clock_timestamp())`,
    [
      caseId,
      staff.userId,
      JSON.stringify({
        version: newServerVersion,
        submissionRound,
        submittedAt: submittedAtIso,
        resolvedCount,
        idempotencyKey,
        requestHash,
      }),
    ],
  );

  const submittedPhotoRefs = (Array.isArray(nextData.photos) ? nextData.photos : [])
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object" && p.id))
    .map((p) => ({
      objectId: String(p.id),
      objectType: "photo" as const,
      qualifier: "attachment",
    }));

  await recordDomainOutboxEventV1(client, {
    eventType: "case.submitted",
    caseId,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: caseId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
      ...submittedPhotoRefs,
    ],
    attributes: {
      fieldKey: null,
      reasonCode: null,
      submissionRound,
      resolvedCount,
    },
    occurredAt: now,
  });

  const ballState = computeBallState(
    {
      status: "submitted",
      source: row.source,
      ownerUserId: row.owner_user_id,
      createdById: asNullableString(nextData.createdById),
      createdByName: asNullableString(nextData.createdByName),
      technician: asNullableString(nextData.technician),
      updatedAt: submittedAtIso,
      createdAt: toIsoUtc(row.created_at ?? nextData.createdAt, now),
      submissionRound,
    },
    stageEnteredAtDate,
    stageEnteredAtDate,
  );

  const recipient = await currentOfficeAssignee(client, caseId);
  await notifyOfficeSubmission(client, caseId, serviceNo || null, recipient,
    staff.name + " 已完成第 " + submissionRound + " 輪現場提交，請覆核。", now);

  return {
    caseId: row.id,
    serviceNo,
    status: "submitted",
    serverVersion: newServerVersion,
    submissionRound,
    submittedAt: submittedAtIso,
    ballState,
    surveyPrompt: {
      shouldPrompt: shouldSampleSurvey(row.id, newServerVersion),
      caseVersion: newServerVersion,
    },
  };
}
