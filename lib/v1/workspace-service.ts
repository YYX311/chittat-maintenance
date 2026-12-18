import { requireIntakeMember } from "../office-assignments";
import { makeRecord } from "../../src/workspace-model";
import type { Staff } from "../access";
import type { Queryable } from "../case-service";
import { enrollNewFieldCase } from "../field-study-service";
import {
  normalizeCoverageV1,
  serializeCaseDetailV1,
  serializeCaseSummaryV1,
  serializeProjectV1,
  type CaseCorrectionTripleRowDb,
  type CaseDetailV1,
  type CaseDocumentVersionRowDb,
  type CaseFeedbackRowDb,
  type CaseRowDb,
  type CaseSummaryV1,
  type ProjectRowDb,
  type ProjectV1,
} from "./case-serializer";
import { ApiV1HttpError, forbiddenOriginV1Error, type InvalidFieldDetail } from "./http";
import { loadPriceCatalogV1, type PriceCatalogItemV1 } from "./price-catalog";
import { recordDomainOutboxEventV1 } from "./research-events-service";
import {
  parseCaseIdV1,
  type CaseStatusV1,
  type CreateCaseV1Body,
  type WorkspaceQueryV1,
  type WorkspaceStatusFilterV1,
} from "./schemas";

export interface WorkspaceSummaryCountsV1 {
  submitted: number;
  revision: number;
  draft: number;
  needsInfo: number;
  approvedPendingIssue: number;
}

export interface WorkspaceStaffV1 {
  userId: string;
  staffCode: string;
  name: string;
  role: Staff["role"];
  canWork: boolean;
  unreadNotificationCount: number;
}

export interface WorkspaceResponseV1 {
  schemaVersion: 5;
  serverTime: string;
  staff: WorkspaceStaffV1;
  summaryCounts: WorkspaceSummaryCountsV1;
  cases: CaseSummaryV1[];
  projects: ProjectV1[];
  priceCatalog: readonly PriceCatalogItemV1[];
}

const STATUS_SORT_PRIORITY: Record<CaseStatusV1, number> = {
  submitted: 0,
  revision: 1,
  draft: 2,
  needsInfo: 3,
  editing: 4,
  approved: 5,
  issued: 6,
};

function sanitizeEtagSegment(value: string): string {
  return value.replaceAll('"', "").replace(/\s+/g, "_");
}

/**
 * Single CTE SQL fingerprint for conditional GET /api/v1/workspace ETag / 304 support.
 * Obeys Cloudflare Hyperdrive max:1 single-connection sequential execution.
 */
export async function getWorkspaceFingerprintV1(
  client: Queryable,
  staff: Staff,
  statusFilter: WorkspaceStatusFilterV1,
): Promise<string> {
  const isWorker = staff.role === "worker";
  const ownerParam = isWorker ? staff.userId : null;
  const includeProjects = !isWorker;

  const { rows } = await client.query(
    `WITH case_stats AS (
      SELECT
        count(*)::int AS c,
        COALESCE(max(updated_at)::text, '') AS u,
        COALESCE(max(stage_entered_at)::text, '') AS s,
        COALESCE(sum(row_version)::text, '0') AS v
      FROM cases
      WHERE deleted_at IS NULL
        AND ($1::text IS NULL OR (owner_user_id = $1 AND source = 'worker'))
    ),
    proj_stats AS (
      SELECT
        count(*)::int AS c,
        md5(COALESCE(string_agg(jsonb_build_array(id, code, name, details, active)::text, '' ORDER BY id), '')) AS h
      FROM projects
      WHERE $2::boolean = TRUE
    )
    SELECT
      case_stats.c AS case_count,
      case_stats.u AS case_updated,
      case_stats.s AS case_stage,
      case_stats.v AS case_version_sum,
      proj_stats.c AS proj_count,
      proj_stats.h AS proj_hash
    FROM case_stats, proj_stats`,
    [ownerParam, includeProjects],
  );

  const row = rows[0] || {
    case_count: 0,
    case_updated: "",
    case_stage: "",
    case_version_sum: "0",
    proj_count: 0,
    proj_hash: "",
  };
  const projTag = includeProjects ? `${row.proj_count}:${row.proj_hash}` : "0";
  const tagBody = [
    "ws-v1",
    staff.role,
    statusFilter,
    String(row.case_count),
    String(row.case_version_sum),
    sanitizeEtagSegment(String(row.case_updated)),
    sanitizeEtagSegment(String(row.case_stage)),
    sanitizeEtagSegment(projTag),
  ].join("-");

  return `W/"${tagBody}"`;
}

/**
 * Single CTE SQL workspace loader obeying Cloudflare Hyperdrive max:1 sequential constraint.
 */
export async function getWorkspaceV1(
  client: Queryable,
  staff: Staff,
  query: WorkspaceQueryV1,
  now: Date = new Date(),
): Promise<WorkspaceResponseV1> {
  const isWorker = staff.role === "worker";
  const ownerParam = isWorker ? staff.userId : null;
  const includeProjects = !isWorker;

  const { rows } = await client.query(
    `WITH active_cases AS (
      SELECT
        id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
        quote_revision, project_id, data, created_at, updated_at, stage_entered_at
      FROM cases
      WHERE deleted_at IS NULL
        AND ($1::text IS NULL OR (owner_user_id = $1 AND source = 'worker'))
      ORDER BY created_at DESC
    ),
    feedback_stats AS (
      SELECT
        case_id,
        count(*)::int AS total_feedback_rows,
        count(*) FILTER (WHERE resolved = FALSE)::int AS unresolved_feedback_count
      FROM case_feedback_items
      WHERE field_key <> 'customerSignature' AND case_id IN (SELECT id FROM active_cases)
      GROUP BY case_id
    ),
    enriched_cases AS (
      SELECT
        c.*,
        COALESCE(fs.total_feedback_rows, 0) > 0 AS has_feedback_rows,
        COALESCE(fs.unresolved_feedback_count, 0) AS unresolved_feedback_count
      FROM active_cases c
      LEFT JOIN feedback_stats fs ON fs.case_id = c.id
      ORDER BY c.created_at DESC
    ),
    active_projects AS (
      SELECT id, code, name, details, active
      FROM projects
      WHERE $2::boolean = TRUE
      ORDER BY name ASC
    )
    SELECT
      COALESCE((SELECT json_agg(enriched_cases) FROM enriched_cases), '[]'::json) AS cases_json,
      COALESCE((SELECT json_agg(active_projects) FROM active_projects), '[]'::json) AS projects_json`,
    [ownerParam, includeProjects],
  );

  const rawCases: CaseRowDb[] = Array.isArray(rows[0]?.cases_json) ? rows[0].cases_json : [];
  const rawProjects: ProjectRowDb[] = Array.isArray(rows[0]?.projects_json)
    ? rows[0].projects_json
    : [];

  const summaryCounts: WorkspaceSummaryCountsV1 = {
    submitted: 0,
    revision: 0,
    draft: 0,
    needsInfo: 0,
    approvedPendingIssue: 0,
  };

  const allSummaries: CaseSummaryV1[] = [];
  for (const row of rawCases) {
    if (row.status === "submitted") summaryCounts.submitted += 1;
    else if (row.status === "revision") summaryCounts.revision += 1;
    else if (row.status === "draft") summaryCounts.draft += 1;
    else if (row.status === "needsInfo") summaryCounts.needsInfo += 1;
    else if (row.status === "approved") summaryCounts.approvedPendingIssue += 1;

    if (query.statusFilter === "all" || row.status === query.statusFilter) {
      allSummaries.push(serializeCaseSummaryV1(row, now));
    }
  }

  allSummaries.sort((a, b) => {
    const prioDiff = (STATUS_SORT_PRIORITY[a.status] ?? 99) - (STATUS_SORT_PRIORITY[b.status] ?? 99);
    if (prioDiff !== 0) return prioDiff;
    const waitDiff = b.ballState.waitingMinutes - a.ballState.waitingMinutes;
    if (waitDiff !== 0) return waitDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const projects = includeProjects ? rawProjects.map(serializeProjectV1) : [];
  const priceCatalog = staff.role === "worker" ? [] : await loadPriceCatalogV1(client);

  return {
    schemaVersion: 5,
    serverTime: now.toISOString(),
    staff: {
      userId: staff.userId,
      staffCode: staff.staffCode,
      name: staff.name,
      role: staff.role,
      canWork: Boolean(staff.canWork),
      unreadNotificationCount: 0,
    },
    summaryCounts,
    cases: allSummaries,
    projects,
    priceCatalog,
  };
}

async function allocateServiceNo(client: Queryable): Promise<string> {
  const { rows } = await client.query(
    `INSERT INTO counters(key, value) VALUES ('service', 1)
     ON CONFLICT(key) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
  );
  return `CT-MNA-${String(Number(rows[0].value)).padStart(4, "0")}`;
}

export async function createCaseV1(
  client: Queryable,
  staff: Staff,
  body: CreateCaseV1Body,
  now: Date = new Date(),
): Promise<CaseDetailV1> {
  const isWorker = staff.role === "worker";

  if (isWorker) {
    const forbiddenFields: InvalidFieldDetail[] = [];
    if (body.projectId !== undefined && body.projectId !== null) {
      forbiddenFields.push({
        fieldKey: "projectId",
        itemId: null,
        reason: "Workers are not allowed to specify projectId",
      });
    }
    if (body.projectCode !== undefined && body.projectCode !== "") {
      forbiddenFields.push({
        fieldKey: "projectCode",
        itemId: null,
        reason: "Workers are not allowed to specify projectCode",
      });
    }
    if (forbiddenFields.length > 0) {
      throw forbiddenOriginV1Error(forbiddenFields);
    }
  }

  // Serialize idempotent retries on the same clientId within this transaction.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [body.clientId]);

  const existing = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at, deleted_at
     FROM cases WHERE id = $1`,
    [body.clientId],
  );

  if (existing.rows.length > 0) {
    const found = existing.rows[0] as CaseRowDb & { deleted_at: string | Date | null };
    if (found.owner_user_id !== staff.userId || found.deleted_at != null ||
        (isWorker && found.source !== "worker")) {
      throw new ApiV1HttpError({
        status: 404,
        errorCode: "CASE_NOT_FOUND",
        message: "找不到該任務記錄。",
        caseId: body.clientId,
      });
    }
    const feedbackRows = await loadCaseFeedbackRowsV1(client, found.id);
    const correctionRows = await loadCaseCorrectionRowsV1(client, found.id);
    const documentVersionRows = await loadCaseDocumentVersionRowsV1(client, found.id);
    return serializeCaseDetailV1(found, staff, now, feedbackRows, correctionRows, documentVersionRows);
  }

  let resolvedProjectId: string | null = null;
  let resolvedProjectCode = "";
  let resolvedProjectName = "";
  let resolvedContractRef = "";
  let resolvedCoverage = normalizeCoverageV1("unknown");
  let resolvedCoverageNotes = "";
  let resolvedBrand = "";
  let resolvedPaymentTerms = "";

  const hasProjectId = body.projectId !== undefined && body.projectId !== null;
  const hasProjectCode = body.projectCode !== undefined && body.projectCode !== "";
  if (hasProjectId || hasProjectCode) {
    if (!hasProjectId || !hasProjectCode) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_PROJECT",
        message: "所選 Project Code 無效或已停用。",
        invalidFields: [
          {
            fieldKey: hasProjectId ? "projectCode" : "projectId",
            itemId: null,
            reason: "projectId and projectCode must both be provided together",
          },
        ],
      });
    }

    const projectResult = await client.query(
      `SELECT id, code, name, details FROM projects
       WHERE id = $1
         AND (lower(code) = lower($2) OR COALESCE(details->'previousCodes', '[]'::jsonb) ? $2)
         AND active = TRUE`,
      [body.projectId, body.projectCode],
    );

    if (!projectResult.rows.length) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_PROJECT",
        message: "所選 Project Code 無效或已停用。",
        invalidFields: [
          {
            fieldKey: "projectCode",
            itemId: null,
            reason: "Project does not exist, does not match projectId, or is inactive",
          },
        ],
      });
    }

    const projectRow = projectResult.rows[0] as ProjectRowDb;
    const details = (projectRow.details && typeof projectRow.details === "object"
      ? projectRow.details
      : {}) as Record<string, unknown>;
    resolvedProjectId = projectRow.id;
    resolvedProjectCode = body.projectCode ?? projectRow.code;
    resolvedProjectName = projectRow.name;
    resolvedContractRef = String(details.contractRef ?? "");
    resolvedCoverage = normalizeCoverageV1(details.coverage);
    resolvedCoverageNotes = String(details.coverageNotes ?? "");
    resolvedBrand = String(details.brand ?? "");
    resolvedPaymentTerms = String(details.itemTerms ?? "");
  }

  const source: "worker" | "office" = isWorker ? "worker" : "office";
  if (source === "office") await requireIntakeMember(client, staff, true);
  const status: CaseStatusV1 = source === "worker" ? "editing" : "draft";
  const serviceNo = await allocateServiceNo(client);

  const base = makeRecord(source) as Record<string, unknown>;
  const record: Record<string, unknown> = {
    ...base,
    id: body.clientId,
    entryNo: serviceNo,
    serviceNo,
    ref: "",
    invoiceRef: "",
    rev: 0,
    source,
    status,
    imported: false,
    owner: staff.email,
    createdById: staff.userId,
    createdByName: staff.name,
    technician: staff.name,
    date: body.date,
    customerType: body.customerType,
    address: body.address ?? "",
    tower: body.tower ?? "",
    floor: body.floor ?? "",
    flat: body.flat ?? "",
    customer: body.customer ?? "",
    contact: body.contact ?? "",
    occupant: body.occupant ?? "",
    phone: body.phone ?? "",
    projectId: resolvedProjectId,
    projectCode: resolvedProjectCode,
    projectName: resolvedProjectName,
    contractRef: resolvedContractRef,
    brand: resolvedBrand,
    coverage: resolvedCoverage,
    coverageNotes: resolvedCoverageNotes,
    paymentTerms: resolvedPaymentTerms,
    timeConfirmed: { startedAt: false, completedAt: false },
    discountAmount: "0.00",
    chargeAmount: "",
    priceDrafts: {},
    remarkTemplate: "",
    invoiceDate: "",
    createdAt: now.toISOString(),
  };

  const inserted = await client.query(
    `INSERT INTO cases(
       id, owner_user_id, source, status, row_version, entry_no, project_id, data, service_no, stage_entered_at, assigned_office_id
     )
     VALUES ($1, $2, $3, $4, 0, $5, $6, $7::jsonb, $8, now(), CASE WHEN $3 = 'office' THEN $2 END)
     RETURNING id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
               quote_revision, project_id, data, created_at, updated_at, stage_entered_at`,
    [
      body.clientId,
      staff.userId,
      source,
      status,
      serviceNo,
      resolvedProjectId,
      JSON.stringify(record),
      serviceNo,
    ],
  );

  await enrollNewFieldCase(client, staff, body.clientId);

  await client.query(
    `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
     VALUES ($1, $2, 'create', '{}'::jsonb, clock_timestamp())`,
    [body.clientId, staff.userId],
  );

  await recordDomainOutboxEventV1(client, {
    eventType: "case.created",
    caseId: body.clientId,
    actorUserId: staff.userId,
    actorRole: staff.role,
    objects: [
      { objectId: body.clientId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
    ],
    attributes: {
      fieldKey: null,
      reasonCode: null,
      source,
      status,
    },
    occurredAt: now,
  });

  return serializeCaseDetailV1(inserted.rows[0] as CaseRowDb, staff, now);
}

export async function loadCaseFeedbackRowsV1(
  client: Queryable,
  caseId: string,
): Promise<CaseFeedbackRowDb[]> {
  const { rows } = await client.query(
    `SELECT
       f.id,
       f.case_id,
       f.submission_round,
       f.field_key,
       f.item_id,
       f.photo_id,
       f.reason_code,
       f.instruction,
       f.created_by,
       u.name AS created_by_name,
       f.created_at,
       f.addressed,
       f.worker_reply,
       f.resolved,
       f.resolved_at
     FROM case_feedback_items f
     LEFT JOIN "user" u ON u.id = f.created_by
     WHERE f.case_id = $1
     ORDER BY f.created_at ASC, f.id ASC`,
    [caseId],
  );
  return rows as CaseFeedbackRowDb[];
}

export async function loadCaseCorrectionRowsV1(
  client: Queryable,
  caseId: string,
): Promise<CaseCorrectionTripleRowDb[]> {
  const { rows } = await client.query(
    `SELECT
       t.id,
       t.case_id,
       t.service_revision,
       t.confirmation_revision,
       t.field_key,
       t.item_id,
       t.worker_original_value,
       t.office_final_value,
       t.reason_code,
       t.office_user_id,
       u.name AS corrected_by_name,
       t.corrected_at
     FROM case_correction_triples t
     LEFT JOIN "user" u ON u.id = t.office_user_id
     WHERE t.case_id = $1
     ORDER BY t.corrected_at DESC, t.id ASC`,
    [caseId],
  );
  return rows as CaseCorrectionTripleRowDb[];
}

export async function loadCaseDocumentVersionRowsV1(
  client: Queryable,
  caseId: string,
): Promise<CaseDocumentVersionRowDb[]> {
  const { rows } = await client.query(
    `SELECT kind, revision, asset_key, created_at
     FROM case_versions
     WHERE case_id = $1 AND asset_key IS NOT NULL
     ORDER BY created_at ASC, revision ASC`,
    [caseId],
  );
  return rows as CaseDocumentVersionRowDb[];
}

export async function getCaseDetailV1(
  client: Queryable,
  staff: Staff,
  rawCaseId: string,
  options: { markReviewOpened?: boolean } = {},
  now: Date = new Date(),
): Promise<CaseDetailV1> {
  const caseId = parseCaseIdV1(rawCaseId);

  const { rows } = await client.query(
    `SELECT id, owner_user_id, source, status, row_version, entry_no, service_no, quote_ref,
            quote_revision, project_id, data, created_at, updated_at, stage_entered_at
     FROM cases
     WHERE id = $1 AND deleted_at IS NULL`,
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

  const row = rows[0] as CaseRowDb;
  if (staff.role === "worker" && (row.owner_user_id !== staff.userId || row.source !== "worker")) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      caseId,
    });
  }

  if (options.markReviewOpened && staff.role !== "worker" && row.status === "submitted") {
    await client.query(
      `INSERT INTO audit_events(case_id, actor_user_id, action, detail, created_at)
       SELECT $1, $2, 'review', '{"opened":true}'::jsonb, clock_timestamp()
       WHERE NOT EXISTS (
         SELECT 1 FROM audit_events
         WHERE case_id = $1 AND action = 'review'
           AND created_at >= COALESCE(
             (SELECT max(created_at) FROM audit_events WHERE case_id = $1 AND action = 'submit'),
             '-infinity'::timestamptz
           )
       )`,
      [caseId, staff.userId],
    );
  }

  const feedbackRows = await loadCaseFeedbackRowsV1(client, caseId);
  const correctionRows = await loadCaseCorrectionRowsV1(client, caseId);
  const documentVersionRows = await loadCaseDocumentVersionRowsV1(client, caseId);
  return serializeCaseDetailV1(row, staff, now, feedbackRows, correctionRows, documentVersionRows);
}
