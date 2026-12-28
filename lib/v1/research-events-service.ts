import { resolveResearchWindow } from "./research-periods";
import type { Staff } from "../access";
import type { Queryable } from "../case-service";
import { ApiV1HttpError, generateRequestId } from "./http";
import type {
  CorrectionReasonCodeV1,
  DatasetExportKindV1,
  DatasetExportQueryV1,
  FieldKeyV1,
  HandoverCodingV1Body,
  ResearchTelemetryV1Body,
} from "./schemas";

export type Ocel2ObjectTypeV1 = "case" | "quotation" | "invoice" | "photo" | "staff";

export interface DomainOutboxObjectRefV1 {
  objectId: string;
  objectType: Ocel2ObjectTypeV1;
  qualifier: string;
}

export interface RecordDomainOutboxEventInputV1 {
  id?: string;
  eventType: string;
  caseId: string | null;
  actorUserId: string | null;
  actorRole: string | null;
  objects?: DomainOutboxObjectRefV1[];
  attributes?: Record<string, unknown>;
  occurredAt?: Date | string;
}

export interface ResearchTelemetryResponseV1 {
  studyId: "service-handover";
  collectionActive: boolean;
  phase: "baseline" | "mrt" | "adaptive";
  recordedCount: number;
  deduplicatedCount: number;
}

export interface CodingAgreementStatsV1 {
  doubleCodedCount: number;
  exactMatchRate: number | null;
  cohensKappa: number | null;
  quoteVerificationRate: number | null;
}

export interface HandoverCodingResponseV1 {
  targetId: string;
  codedAt: string;
  agreementStats: CodingAgreementStatsV1;
}

export interface DatasetDatasheetV1 {
  datasetKind: DatasetExportKindV1;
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

export interface Ocel2ObjectV1 {
  id: string;
  type: Ocel2ObjectTypeV1;
  attributes: {
    role: string | null;
    source: string | null;
    customerType: string | null;
    coverage: string | null;
  };
}

export interface Ocel2EventRelationshipV1 {
  objectId: string;
  qualifier: string;
}

export interface Ocel2EventV1 {
  id: string;
  type: string;
  time: string;
  relationships: Ocel2EventRelationshipV1[];
  attributes: {
    fieldKey: string | null;
    reasonCode: string | null;
  };
}

export interface Ocel2PayloadV1 {
  objectTypes: Ocel2ObjectTypeV1[];
  eventTypes: string[];
  objects: Ocel2ObjectV1[];
  events: Ocel2EventV1[];
}

export interface CorrectionTripleExportRowV1 {
  tripleId: string;
  caseAlias: string;
  workerAlias: string;
  officeAlias: string;
  fieldKey: FieldKeyV1;
  preset: number | null;
  customerType: "property" | "owner";
  coverage: "unknown" | "contract" | "expired" | "none";
  photoCount: number;
  workerOriginalRedacted: string;
  officeFinalRedacted: string;
  reasonCode: CorrectionReasonCodeV1;
  humanVerifiedTheme: string | null;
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

export interface DatasetExportResponseV1 {
  datasheet: DatasetDatasheetV1;
  ocel2Payload: Ocel2PayloadV1 | null;
  correctionTriplesPayload: CorrectionTripleExportRowV1[] | null;
  episodesPayload: EpisodeExportRowV1[] | null;
}

export interface ResearchAdminOptionsV1 {
  researchAdminPhone?: string;
  pseudonymSecret?: string;
  now?: Date;
}

const TELEMETRY_24H_BUDGET = 2000;
const OCEL2_OBJECT_TYPES: Ocel2ObjectTypeV1[] = [
  "case",
  "quotation",
  "invoice",
  "photo",
  "staff",
];
const EXCLUDED_PERSONAL_FIELDS: readonly string[] = [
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
const REDACTED_FIELD_KEYS: ReadonlySet<string> = new Set(EXCLUDED_PERSONAL_FIELDS);
const VALID_CUSTOMER_TYPES: ReadonlySet<string> = new Set(["property", "owner"]);
const VALID_COVERAGE_MODES: ReadonlySet<string> = new Set([
  "unknown",
  "contract",
  "expired",
  "none",
]);

function normalizeHkPhone(value: string): string {
  return value.replace(/[\s()-]/g, "").replace(/^00852/, "+852");
}

/**
 * Dual-verified Research Admin guard: requires active staff session AND exact phone match
 * against RESEARCH_ADMIN_PHONE. Empty configuration denies everyone.
 */
export function assertResearchAdminV1(
  staff: Staff,
  configured: string | undefined = process.env.RESEARCH_ADMIN_PHONE,
): void {
  const expected = normalizeHkPhone(configured || "");
  if (!/^\+852\d{8}$/.test(expected) || normalizeHkPhone(staff.phone || "") !== expected) {
    throw new ApiV1HttpError({
      status: 403,
      errorCode: "RESEARCH_ADMIN_ONLY",
      message: "此功能僅限授權研究管理員存取。",
    });
  }
}

/**
 * Web-standard HMAC-SHA256 study-scoped pseudonymization (zero node:crypto imports).
 */
export async function pseudonymizeIdV1(
  prefix: string,
  rawId: string,
  secret: string | undefined = process.env.RESEARCH_PSEUDONYM_SECRET,
): Promise<string> {
  const resolvedSecret =
    secret && secret.trim().length > 0 ? secret : "dev-research-pseudonym-secret";
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(resolvedSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${prefix}:${rawId}`),
  );
  const bytes = new Uint8Array(sig).subarray(0, 4);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `${prefix}-${hex}`;
}

function objectTypeToPrefix(objectType: Ocel2ObjectTypeV1): string {
  switch (objectType) {
    case "case":
      return "CASE";
    case "staff":
      return "STAFF";
    case "quotation":
      return "QUOTE";
    case "invoice":
      return "INV";
    case "photo":
      return "PHOTO";
  }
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

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

export function redactFreeTextV1(value: unknown, fieldKey?: string): string {
  const raw =
    value == null
      ? ""
      : typeof value === "string"
        ? value
        : typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : JSON.stringify(value);
  if (raw.length === 0) return "";
  if (fieldKey && REDACTED_FIELD_KEYS.has(fieldKey)) {
    return "[REDACTED]";
  }
  return raw
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, "[REDACTED_SIGNATURE]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+?852[\s-]?)?(?:00852[\s-]?)?\b[2-9]\d{3}[\s-]?\d{4}\b/g, "[REDACTED_PHONE]")
    .replace(/\b\d{8,15}\b/g, "[REDACTED_PHONE]");
}

/**
 * Transactional Outbox writer for OCEL 2.0 domain events.
 * Uses ON CONFLICT (id) DO NOTHING for idempotency.
 */
export async function recordDomainOutboxEventV1(
  client: Queryable,
  input: RecordDomainOutboxEventInputV1,
): Promise<{ inserted: boolean; id: string }> {
  const id = input.id ?? generateRequestId().toLowerCase();
  const occurredAtIso =
    input.occurredAt instanceof Date
      ? input.occurredAt.toISOString()
      : typeof input.occurredAt === "string"
        ? input.occurredAt
        : new Date().toISOString();

  const { rows } = await client.query(
    `INSERT INTO domain_events_outbox (
       id, schema_version, event_type, case_id, actor_user_id, actor_role,
       objects, attributes, occurred_at
     )
     VALUES ($1, 2, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::timestamptz)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [
      id,
      input.eventType,
      input.caseId,
      input.actorUserId,
      input.actorRole,
      JSON.stringify(input.objects ?? []),
      JSON.stringify(input.attributes ?? {}),
      occurredAtIso,
    ],
  );

  return { inserted: rows.length > 0, id };
}

/**
 * Interface 7.1: POST /api/v1/research/telemetry
 */
export async function recordResearchTelemetryV1(
  client: Queryable,
  staff: Staff,
  body: ResearchTelemetryV1Body,
  options: { now?: Date } = {},
): Promise<ResearchTelemetryResponseV1> {
  const now = options.now ?? new Date();
  const windowStartIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const budgetRes = await client.query(
    `SELECT count(*)::int AS n
     FROM domain_events_outbox
     WHERE actor_user_id = $1
       AND event_type LIKE 'telemetry.%'
       AND occurred_at >= $2::timestamptz`,
    [staff.userId, windowStartIso],
  );
  const existing24h = Number(budgetRes.rows[0]?.n ?? 0);

  if (existing24h + body.events.length > TELEMETRY_24H_BUDGET) {
    throw new ApiV1HttpError({
      status: 429,
      errorCode: "TELEMETRY_DAILY_BUDGET_EXCEEDED",
      message: "今日遙測記錄已達上限，已略過新事件。",
    });
  }

  const uniqueCaseIds = [...new Set(body.events.map((e) => e.caseId))];
  const existingCaseIds = new Set<string>();
  if (uniqueCaseIds.length > 0) {
    const existingCasesRes = await client.query(
      `SELECT id FROM cases WHERE id = ANY($1::text[])`,
      [uniqueCaseIds],
    );
    for (const row of existingCasesRes.rows) {
      existingCaseIds.add(String(row.id));
    }
  }

  let recordedCount = 0;
  let deduplicatedCount = 0;

  for (const evt of body.events) {
    const objects: DomainOutboxObjectRefV1[] = [
      { objectId: evt.caseId, objectType: "case", qualifier: "subject" },
      { objectId: staff.userId, objectType: "staff", qualifier: "actor" },
    ];
    const attributes: Record<string, unknown> = {
      studyId: body.studyId,
      caseId: evt.caseId,
      eventName: evt.eventName,
      stepKey: evt.stepKey,
      fieldKey: evt.fieldKey,
      activeDurationMs: evt.activeDurationMs,
      ...(evt.idleDurationMs !== undefined && {
        idleDurationMs: evt.idleDurationMs, hiddenDurationMs: evt.hiddenDurationMs,
      }),
      ratingValue: evt.ratingValue,
      caseVersion: evt.caseVersion,
      errorCode: evt.errorCode,
    };

    const result = await recordDomainOutboxEventV1(client, {
      id: evt.id,
      eventType: `telemetry.${evt.eventName}`,
      caseId: existingCaseIds.has(evt.caseId) ? evt.caseId : null,
      actorUserId: staff.userId,
      actorRole: staff.role,
      objects,
      attributes,
      occurredAt: new Date(evt.occurredAtMs),
    });

    if (result.inserted) {
      recordedCount += 1;
    } else {
      deduplicatedCount += 1;
    }
  }

  return {
    studyId: "service-handover",
    collectionActive: true,
    phase: "mrt",
    recordedCount,
    deduplicatedCount,
  };
}

export async function computeAgreementStatsV1(
  client: Queryable,
): Promise<CodingAgreementStatsV1> {
  const { rows } = await client.query(
    `SELECT human_theme, ai_theme, ai_quote_verified
     FROM research_double_codings`,
  );

  const pairs: Array<{ human: string; ai: string }> = [];
  let verifiedTotal = 0;
  let verifiedTrue = 0;

  for (const raw of rows) {
    const human = asNullableString(raw.human_theme);
    const ai = asNullableString(raw.ai_theme);
    if (human && ai) {
      pairs.push({ human, ai });
    }
    if (typeof raw.ai_quote_verified === "boolean") {
      verifiedTotal += 1;
      if (raw.ai_quote_verified === true) {
        verifiedTrue += 1;
      }
    }
  }

  const doubleCodedCount = pairs.length;
  let exactMatchRate: number | null = null;
  let cohensKappa: number | null = null;

  if (doubleCodedCount > 0) {
    let matches = 0;
    const humanCounts = new Map<string, number>();
    const aiCounts = new Map<string, number>();
    const categories = new Set<string>();

    for (const pair of pairs) {
      if (pair.human === pair.ai) matches += 1;
      humanCounts.set(pair.human, (humanCounts.get(pair.human) ?? 0) + 1);
      aiCounts.set(pair.ai, (aiCounts.get(pair.ai) ?? 0) + 1);
      categories.add(pair.human);
      categories.add(pair.ai);
    }

    const po = matches / doubleCodedCount;
    exactMatchRate = round4(po);

    let pe = 0;
    for (const cat of categories) {
      const pHuman = (humanCounts.get(cat) ?? 0) / doubleCodedCount;
      const pAi = (aiCounts.get(cat) ?? 0) / doubleCodedCount;
      pe += pHuman * pAi;
    }

    if (Math.abs(1 - pe) >= 1e-12) {
      const rawKappa = (po - pe) / (1 - pe);
      cohensKappa = round4(Math.max(-1, Math.min(1, rawKappa)));
    }
  }

  const quoteVerificationRate =
    verifiedTotal > 0 ? round4(verifiedTrue / verifiedTotal) : null;

  return {
    doubleCodedCount,
    exactMatchRate,
    cohensKappa,
    quoteVerificationRate,
  };
}

export function inferBaselineAiCodingV1(
  targetKind: "returnItem" | "correctionTriple",
  row: Record<string, unknown>,
): { aiTheme: string; aiReasonCode: string; aiEvidenceQuote: string } {
  if (targetKind === "returnItem") {
    const reasonCode = asNullableString(row.reason_code) ?? "other";
    const instruction = redactFreeTextV1(row.instruction ?? "").trim();
    const fieldKey = asNullableString(row.field_key) ?? "field";
    let aiTheme = "missing";
    if (reasonCode === "unclearDescription" || reasonCode === "wrongModel" || reasonCode === "inconsistentData") {
      aiTheme = "interpretation";
    } else if (reasonCode === "other") {
      aiTheme = "coordination";
    }
    const aiEvidenceQuote =
      instruction.length > 0
        ? instruction.slice(0, 140)
        : `退回欄位 ${fieldKey}（${reasonCode}）`;
    return { aiTheme, aiReasonCode: reasonCode, aiEvidenceQuote };
  }

  const correctionReason = asNullableString(row.reason_code) ?? "other";
  const fieldKey = asNullableString(row.field_key) ?? "field";
  const beforeText = redactFreeTextV1(row.worker_original_value ?? "", fieldKey).trim();
  const afterText = redactFreeTextV1(row.office_final_value ?? "", fieldKey).trim();
  let aiTheme = "interpretation";
  if (correctionReason === "inferredFromPhoto") {
    aiTheme = "missing";
  } else if (correctionReason === "customerMasterAligned") {
    aiTheme = "coordination";
  } else {
    aiTheme = "interpretation";
  }
  const aiEvidenceQuote = `${fieldKey}: ${beforeText || "（空）"} → ${afterText || "（空）"}`.slice(0, 140);
  return { aiTheme, aiReasonCode: correctionReason, aiEvidenceQuote };
}

export interface HandoverCodingSampleItemV1 {
  targetId: string;
  targetKind: "returnItem" | "correctionTriple";
  caseAlias: string;
  fieldKey: string;
  sourceKind: "workers-ai" | "baseline";
  summaryText: string;
  evidenceSnippet: string;
  recordedAt: string;
  aiTheme: string | null;
  aiReasonCode: string | null;
  aiEvidenceQuote: string | null;
  humanTheme: string | null;
  humanReasonCode: string | null;
  aiQuoteVerified: boolean | null;
  codedAt: string | null;
}

export interface HandoverCodingSamplesResponseV1 {
  samples: HandoverCodingSampleItemV1[];
  agreementStats: CodingAgreementStatsV1;
}

export async function listHandoverCodingSamplesV1(
  client: Queryable,
  staff: Staff,
  options: ResearchAdminOptionsV1 & {range?:{from:string;to:string;excludeTest:boolean;periodId?:string}} = {},
): Promise<HandoverCodingSamplesResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);
  const window = options.range && await resolveResearchWindow(client, options.range);
  const bounds = [window?.startIso ?? null, window?.endIso ?? null, options.range?.excludeTest ?? false];
  const now = options.now ?? new Date();

  const feedbackRes = await client.query(
    `SELECT
       f.id,
       f.case_id,
       f.field_key,
       f.reason_code,
       f.instruction,
       f.created_at,
       rdc.human_theme,
       rdc.human_reason_code,
       COALESCE(a.ai_provenance, rdc.ai_provenance, 'baseline') AS source_kind,
       COALESCE(a.ai_theme, rdc.ai_theme) AS ai_theme,
       COALESCE(a.ai_reason_code, rdc.ai_reason_code) AS ai_reason_code,
       COALESCE(a.ai_evidence_quote, rdc.ai_evidence_quote) AS ai_evidence_quote,
       rdc.ai_quote_verified,
       rdc.coded_at
     FROM case_feedback_items f
     LEFT JOIN research_double_codings rdc ON rdc.target_id = f.id
     LEFT JOIN research_ai_coding_results a ON a.target_id = f.id AND a.target_kind = 'returnItem'
     JOIN cases c ON c.id=f.case_id
     WHERE c.deleted_at IS NULL AND ($1::timestamptz IS NULL OR f.created_at >= $1::timestamptz)
       AND ($2::timestamptz IS NULL OR f.created_at < $2::timestamptz)
       AND (NOT $3::boolean OR NOT (coalesce(c.data->>'isTest','')='true' OR coalesce(c.service_no,'') ILIKE 'TEST%'
         OR coalesce(c.data->>'customer','') ILIKE '%[TEST]%' OR coalesce(c.data->>'notes','') ILIKE '%[TEST]%'))
     ORDER BY f.created_at DESC, f.id DESC
     LIMIT 20`, bounds,
  );

  const triplesRes = await client.query(
    `SELECT
       t.id,
       t.case_id,
       t.field_key,
       t.worker_original_value,
       t.office_final_value,
       t.reason_code,
       t.corrected_at,
       rdc.human_theme,
       rdc.human_reason_code,
       COALESCE(a.ai_provenance, rdc.ai_provenance, 'baseline') AS source_kind,
       COALESCE(a.ai_theme, rdc.ai_theme) AS ai_theme,
       COALESCE(a.ai_reason_code, rdc.ai_reason_code) AS ai_reason_code,
       COALESCE(a.ai_evidence_quote, rdc.ai_evidence_quote) AS ai_evidence_quote,
       rdc.ai_quote_verified,
       rdc.coded_at
     FROM case_correction_triples t
     LEFT JOIN research_double_codings rdc ON rdc.target_id = t.id
     LEFT JOIN research_ai_coding_results a ON a.target_id = t.id AND a.target_kind = 'correctionTriple'
     JOIN cases c ON c.id=t.case_id
     WHERE c.deleted_at IS NULL AND ($1::timestamptz IS NULL OR t.corrected_at >= $1::timestamptz)
       AND ($2::timestamptz IS NULL OR t.corrected_at < $2::timestamptz)
       AND (NOT $3::boolean OR NOT (coalesce(c.data->>'isTest','')='true' OR coalesce(c.service_no,'') ILIKE 'TEST%'
         OR coalesce(c.data->>'customer','') ILIKE '%[TEST]%' OR coalesce(c.data->>'notes','') ILIKE '%[TEST]%'))
     ORDER BY t.corrected_at DESC, t.id DESC
     LIMIT 20`, bounds,
  );

  const agreementStats = await computeAgreementStatsV1(client);
  const samples: HandoverCodingSampleItemV1[] = [];

  for (const row of feedbackRes.rows) {
    const caseAlias = await pseudonymizeIdV1("CASE", String(row.case_id), options.pseudonymSecret);
    const fieldKey = String(row.field_key ?? "notes");
    const baseline = inferBaselineAiCodingV1("returnItem", row);
    const instruction = redactFreeTextV1(row.instruction ?? "").trim();
    samples.push({
      targetId: String(row.id),
      targetKind: "returnItem",
      caseAlias,
      fieldKey,
      summaryText: instruction || `退回項目：${fieldKey}`,
      evidenceSnippet: `退回欄位：${fieldKey} · 原因碼：${String(row.reason_code ?? "other")}${instruction ? ` · 指示：「${instruction}」` : ""}`,
      recordedAt: toIsoUtc(row.created_at, now),
      sourceKind: row.source_kind==="workers-ai" ? "workers-ai" : "baseline",
      aiTheme: asNullableString(row.ai_theme) ?? baseline.aiTheme,
      aiReasonCode: asNullableString(row.ai_reason_code) ?? baseline.aiReasonCode,
      aiEvidenceQuote: asNullableString(row.ai_evidence_quote) ?? baseline.aiEvidenceQuote,
      humanTheme: asNullableString(row.human_theme),
      humanReasonCode: asNullableString(row.human_reason_code),
      aiQuoteVerified: typeof row.ai_quote_verified === "boolean" ? row.ai_quote_verified : null,
      codedAt: row.coded_at ? toIsoUtc(row.coded_at, now) : null,
    });
  }

  for (const row of triplesRes.rows) {
    const caseAlias = await pseudonymizeIdV1("CASE", String(row.case_id), options.pseudonymSecret);
    const fieldKey = String(row.field_key ?? "model");
    const baseline = inferBaselineAiCodingV1("correctionTriple", row);
    const beforeText = redactFreeTextV1(row.worker_original_value ?? "", fieldKey).trim() || "（空）";
    const afterText = redactFreeTextV1(row.office_final_value ?? "", fieldKey).trim() || "（空）";
    samples.push({
      targetId: String(row.id),
      targetKind: "correctionTriple",
      caseAlias,
      fieldKey,
      summaryText: `就地修正 ${fieldKey}：${beforeText} → ${afterText}`,
      evidenceSnippet: `修正欄位：${fieldKey} · 師傅原值：「${beforeText}」→ 維修部終值：「${afterText}」（原因：${String(row.reason_code ?? "other")}）`,
      recordedAt: toIsoUtc(row.corrected_at, now),
      sourceKind: row.source_kind==="workers-ai" ? "workers-ai" : "baseline",
      aiTheme: asNullableString(row.ai_theme) ?? baseline.aiTheme,
      aiReasonCode: asNullableString(row.ai_reason_code) ?? baseline.aiReasonCode,
      aiEvidenceQuote: asNullableString(row.ai_evidence_quote) ?? baseline.aiEvidenceQuote,
      humanTheme: asNullableString(row.human_theme),
      humanReasonCode: asNullableString(row.human_reason_code),
      aiQuoteVerified: typeof row.ai_quote_verified === "boolean" ? row.ai_quote_verified : null,
      codedAt: row.coded_at ? toIsoUtc(row.coded_at, now) : null,
    });
  }

  return { samples, agreementStats };
}

/**
 * Interface 7.2: POST /api/v1/research/handover/codings
 */
export async function submitHandoverCodingV1(
  client: Queryable,
  staff: Staff,
  body: HandoverCodingV1Body,
  options: ResearchAdminOptionsV1 = {},
): Promise<HandoverCodingResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();

  const targetRes =
    body.targetKind === "returnItem"
      ? await client.query(
          `SELECT id, field_key, reason_code, instruction FROM case_feedback_items WHERE id = $1`,
          [body.targetId],
        )
      : await client.query(
          `SELECT id, field_key, worker_original_value, office_final_value, reason_code FROM case_correction_triples WHERE id = $1`,
          [body.targetId],
        );

  if (targetRes.rows.length === 0) {
    throw new ApiV1HttpError({
      status: 404,
      errorCode: "CODING_TARGET_NOT_FOUND",
      message: "找不到指定的交接記錄。",
    });
  }

  const baselineAi = inferBaselineAiCodingV1(body.targetKind, targetRes.rows[0]);

  const upsertRes = await client.query(
    `WITH ai AS (
       SELECT ai_theme, ai_reason_code, ai_evidence_quote, ai_provenance
       FROM research_ai_coding_results WHERE target_id = $1 AND target_kind = $2
     )
     INSERT INTO research_double_codings (
       target_id, target_kind, human_theme, human_reason_code,
       ai_theme, ai_reason_code, ai_evidence_quote,
       ai_quote_verified, coded_by, coded_at, ai_provenance
     )
     SELECT $1, $2, $3, $4, COALESCE(ai.ai_theme, $5), COALESCE(ai.ai_reason_code, $6),
       COALESCE(ai.ai_evidence_quote, $7), $8, $9, $10::timestamptz, ai.ai_provenance
     FROM (SELECT 1) seed LEFT JOIN ai ON true
     ON CONFLICT (target_id) DO UPDATE SET
       target_kind = EXCLUDED.target_kind,
       human_theme = EXCLUDED.human_theme,
       human_reason_code = EXCLUDED.human_reason_code,
       ai_theme = CASE WHEN EXCLUDED.ai_provenance IS NOT NULL THEN EXCLUDED.ai_theme
         ELSE COALESCE(research_double_codings.ai_theme, EXCLUDED.ai_theme) END,
       ai_reason_code = CASE WHEN EXCLUDED.ai_provenance IS NOT NULL THEN EXCLUDED.ai_reason_code
         ELSE COALESCE(research_double_codings.ai_reason_code, EXCLUDED.ai_reason_code) END,
       ai_evidence_quote = CASE WHEN EXCLUDED.ai_provenance IS NOT NULL THEN EXCLUDED.ai_evidence_quote
         ELSE COALESCE(research_double_codings.ai_evidence_quote, EXCLUDED.ai_evidence_quote) END,
       ai_provenance = COALESCE(EXCLUDED.ai_provenance, research_double_codings.ai_provenance),
       ai_quote_verified = EXCLUDED.ai_quote_verified,
       coded_by = EXCLUDED.coded_by,
       coded_at = EXCLUDED.coded_at
     RETURNING target_id, coded_at`,
    [
      body.targetId,
      body.targetKind,
      body.humanTheme,
      body.humanReasonCode,
      baselineAi.aiTheme,
      baselineAi.aiReasonCode,
      baselineAi.aiEvidenceQuote,
      body.aiQuoteVerified,
      staff.userId,
      nowIso,
    ],
  );

  const agreementStats = await computeAgreementStatsV1(client);
  const codedAt = toIsoUtc(upsertRes.rows[0]?.coded_at, now);

  return {
    targetId: body.targetId,
    codedAt,
    agreementStats,
  };
}

function isTestCaseData(
  serviceNo: unknown,
  data: Record<string, unknown> | null | undefined,
): boolean {
  const sNo = String(serviceNo ?? "").trim();
  if (/^TEST/i.test(sNo)) return true;
  if (!data || typeof data !== "object") return false;
  if (data.isTest === true || data.isTest === "true") return true;
  if (/\[TEST\]/i.test(String(data.customer ?? ""))) return true;
  if (/\[TEST\]/i.test(String(data.notes ?? ""))) return true;
  return false;
}

function hkDateString(date: Date): string {
  const hkMs = date.getTime() + 8 * 60 * 60 * 1000;
  return new Date(hkMs).toISOString().slice(0, 10);
}

function hkHour(date: Date): number {
  const hkMs = date.getTime() + 8 * 60 * 60 * 1000;
  return new Date(hkMs).getUTCHours();
}

async function buildOcel2PayloadV1(
  client: Queryable,
  rangeStartIso: string,
  rangeEndExclusiveIso: string,
  excludeTest: boolean,
  pseudonymSecret: string | undefined,
  now: Date,
): Promise<Ocel2PayloadV1> {
  const eventsRes = await client.query(
    `SELECT
       e.id,
       e.type,
       e.time,
       e.case_id,
       e.actor_user_id,
       e.actor_role,
       e.objects,
       e.attributes,
       c.service_no AS case_service_no,
       c.data AS case_data
     FROM v_ocel2_events e
     LEFT JOIN cases c ON c.id = e.case_id
     WHERE e.type <> 'worker.dailyEffort' AND e.time >= $1::timestamptz
       AND e.time < $2::timestamptz
     ORDER BY e.time ASC, e.id ASC`,
    [rangeStartIso, rangeEndExclusiveIso],
  );

  const aliasCache = new Map<string, string>();
  async function aliasFor(objectType: Ocel2ObjectTypeV1, rawId: string): Promise<string> {
    const cacheKey = `${objectType}:${rawId}`;
    const cached = aliasCache.get(cacheKey);
    if (cached) return cached;
    const computed = await pseudonymizeIdV1(objectTypeToPrefix(objectType), rawId, pseudonymSecret);
    aliasCache.set(cacheKey, computed);
    return computed;
  }

  const referencedObjects = new Map<string, { objectType: Ocel2ObjectTypeV1; rawId: string }>();
  const eventTypesSet = new Set<string>();
  const ocelEvents: Ocel2EventV1[] = [];

  for (const row of eventsRes.rows) {
    const caseData =
      row.case_data && typeof row.case_data === "object"
        ? (row.case_data as Record<string, unknown>)
        : null;
    if (excludeTest && row.case_id && isTestCaseData(row.case_service_no, caseData)) {
      continue;
    }

    const eventType = String(row.type);
    eventTypesSet.add(eventType);

    const rawObjects = Array.isArray(row.objects) ? row.objects : [];
    const relationships: Ocel2EventRelationshipV1[] = [];
    const seenRel = new Set<string>();

    for (const ref of rawObjects) {
      if (!ref || typeof ref !== "object") continue;
      const rec = ref as Record<string, unknown>;
      const rawObjId = asNullableString(rec.objectId);
      const rawObjType = asNullableString(rec.objectType) as Ocel2ObjectTypeV1 | null;
      const qualifier = asNullableString(rec.qualifier) ?? "related";
      if (!rawObjId || !rawObjType || !OCEL2_OBJECT_TYPES.includes(rawObjType)) continue;
      const alias = await aliasFor(rawObjType, rawObjId);
      const relKey = `${alias}:${qualifier}`;
      if (!seenRel.has(relKey)) {
        seenRel.add(relKey);
        relationships.push({ objectId: alias, qualifier });
      }
      referencedObjects.set(`${rawObjType}:${rawObjId}`, {
        objectType: rawObjType,
        rawId: rawObjId,
      });
    }

    if (row.case_id) {
      const rawCaseId = String(row.case_id);
      const alias = await aliasFor("case", rawCaseId);
      const relKey = `${alias}:subject`;
      if (!seenRel.has(relKey)) {
        seenRel.add(relKey);
        relationships.push({ objectId: alias, qualifier: "subject" });
      }
      referencedObjects.set(`case:${rawCaseId}`, { objectType: "case", rawId: rawCaseId });
    }

    if (row.actor_user_id) {
      const rawStaffId = String(row.actor_user_id);
      const alias = await aliasFor("staff", rawStaffId);
      const relKey = `${alias}:actor`;
      if (!seenRel.has(relKey)) {
        seenRel.add(relKey);
        relationships.push({ objectId: alias, qualifier: "actor" });
      }
      referencedObjects.set(`staff:${rawStaffId}`, { objectType: "staff", rawId: rawStaffId });
    }

    const attrs =
      row.attributes && typeof row.attributes === "object"
        ? (row.attributes as Record<string, unknown>)
        : {};

    ocelEvents.push({
      id: String(row.id),
      type: eventType,
      time: toIsoUtc(row.time, now),
      relationships,
      attributes: {
        fieldKey: asNullableString(attrs.fieldKey),
        reasonCode: asNullableString(attrs.reasonCode),
      },
    });
  }

  const objectsMeta = new Map<
    string,
    { role: string | null; source: string | null; customerType: string | null; coverage: string | null }
  >();

  if (referencedObjects.size > 0) {
    const viewObjectsRes = await client.query(
      `SELECT object_id, object_type, attributes FROM v_ocel2_objects`,
    );
    for (const objRow of viewObjectsRes.rows) {
      const key = `${String(objRow.object_type)}:${String(objRow.object_id)}`;
      const attrs =
        objRow.attributes && typeof objRow.attributes === "object"
          ? (objRow.attributes as Record<string, unknown>)
          : {};
      objectsMeta.set(key, {
        role: asNullableString(attrs.role),
        source: asNullableString(attrs.source),
        customerType: asNullableString(attrs.customerType),
        coverage: asNullableString(attrs.coverage),
      });
    }
  }

  const ocelObjects: Ocel2ObjectV1[] = [];
  for (const [key, ref] of referencedObjects.entries()) {
    const alias = await aliasFor(ref.objectType, ref.rawId);
    const meta = objectsMeta.get(key) ?? {
      role: null,
      source: null,
      customerType: null,
      coverage: null,
    };
    ocelObjects.push({
      id: alias,
      type: ref.objectType,
      attributes: {
        role: meta.role,
        source: meta.source,
        customerType: meta.customerType,
        coverage: meta.coverage,
      },
    });
  }

  ocelObjects.sort((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id));

  return {
    objectTypes: [...OCEL2_OBJECT_TYPES],
    eventTypes: [...eventTypesSet].sort(),
    objects: ocelObjects,
    events: ocelEvents,
  };
}

async function buildCorrectionTriplesPayloadV1(
  client: Queryable,
  rangeStartIso: string,
  rangeEndExclusiveIso: string,
  excludeTest: boolean,
  pseudonymSecret: string | undefined,
  now: Date,
): Promise<CorrectionTripleExportRowV1[]> {
  const res = await client.query(
    `SELECT
       t.id,
       t.case_id,
       t.field_key,
       t.item_id,
       t.worker_original_value,
       t.office_final_value,
       t.reason_code,
       t.case_context,
       t.photo_asset_keys,
       t.worker_user_id,
       t.office_user_id,
       t.corrected_at,
       c.service_no AS case_service_no,
       c.data AS case_data,
       rdc.human_theme
     FROM case_correction_triples t
     INNER JOIN cases c ON c.id = t.case_id
     LEFT JOIN research_double_codings rdc
       ON rdc.target_id = t.id AND rdc.target_kind = 'correctionTriple'
     WHERE c.deleted_at IS NULL
       AND t.corrected_at >= $1::timestamptz
       AND t.corrected_at < $2::timestamptz
     ORDER BY t.corrected_at ASC, t.id ASC`,
    [rangeStartIso, rangeEndExclusiveIso],
  );

  const output: CorrectionTripleExportRowV1[] = [];

  for (const row of res.rows) {
    const caseData =
      row.case_data && typeof row.case_data === "object"
        ? (row.case_data as Record<string, unknown>)
        : null;
    if (excludeTest && isTestCaseData(row.case_service_no, caseData)) {
      continue;
    }

    const ctx =
      row.case_context && typeof row.case_context === "object"
        ? (row.case_context as Record<string, unknown>)
        : {};
    const fieldKey = String(row.field_key) as FieldKeyV1;
    const itemId = asNullableString(row.item_id);

    let preset: number | null = null;
    if (itemId && Array.isArray(ctx.itemsSummary)) {
      const matched = (ctx.itemsSummary as Record<string, unknown>[]).find(
        (entry) => entry && String(entry.id) === itemId,
      );
      if (matched && typeof matched.preset === "number" && Number.isInteger(matched.preset)) {
        preset = matched.preset;
      }
    }

    const rawCustomerType = asNullableString(ctx.customerType ?? caseData?.customerType) ?? "property";
    const customerType: "property" | "owner" = VALID_CUSTOMER_TYPES.has(rawCustomerType)
      ? (rawCustomerType as "property" | "owner")
      : "property";

    const rawCoverage = asNullableString(ctx.coverage ?? caseData?.coverage) ?? "unknown";
    const coverage: "unknown" | "contract" | "expired" | "none" = VALID_COVERAGE_MODES.has(
      rawCoverage,
    )
      ? (rawCoverage as "unknown" | "contract" | "expired" | "none")
      : "unknown";

    const photoCount = Array.isArray(row.photo_asset_keys) ? row.photo_asset_keys.length : 0;

    const caseAlias = await pseudonymizeIdV1("CASE", String(row.case_id), pseudonymSecret);
    const workerAlias = await pseudonymizeIdV1("STAFF", String(row.worker_user_id), pseudonymSecret);
    const officeAlias = await pseudonymizeIdV1("STAFF", String(row.office_user_id), pseudonymSecret);

    output.push({
      tripleId: String(row.id),
      caseAlias,
      workerAlias,
      officeAlias,
      fieldKey,
      preset,
      customerType,
      coverage,
      photoCount,
      workerOriginalRedacted: redactFreeTextV1(row.worker_original_value, fieldKey),
      officeFinalRedacted: redactFreeTextV1(row.office_final_value, fieldKey),
      reasonCode: String(row.reason_code) as CorrectionReasonCodeV1,
      humanVerifiedTheme: asNullableString(row.human_theme),
      correctedAt: toIsoUtc(row.corrected_at, now),
    });
  }

  return output;
}

async function buildEpisodesPayloadV1(
  client: Queryable,
  rangeStartIso: string,
  rangeEndExclusiveIso: string,
  excludeTest: boolean,
  pseudonymSecret: string | undefined,
  now: Date,
  phaseStartIso: string | null,
  phaseEndIso: string | null,
): Promise<EpisodeExportRowV1[]> {
  const versionsRes = await client.query(
    `SELECT
       cv.id,
       cv.case_id,
       cv.revision,
       (SELECT max(p.created_at) FROM case_versions p WHERE p.case_id=cv.case_id
         AND p.kind='service' AND p.revision<cv.revision) AS previous_submission,
       (SELECT min(p.created_at) FROM case_versions p WHERE p.case_id=cv.case_id
         AND p.kind='service' AND p.revision>cv.revision) AS next_submission,
       cv.created_by,
       cv.created_at,
       c.owner_user_id,
       c.service_no AS case_service_no,
       c.data AS case_data
     FROM case_versions cv
     INNER JOIN cases c ON c.id = cv.case_id
     WHERE cv.kind = 'service'
       AND c.deleted_at IS NULL
       AND cv.created_at >= $1::timestamptz
       AND cv.created_at < $2::timestamptz
     ORDER BY cv.created_at ASC, cv.id ASC`,
    [rangeStartIso, rangeEndExclusiveIso],
  );

  const filteredVersions = versionsRes.rows.filter((row) => {
    const caseData =
      row.case_data && typeof row.case_data === "object"
        ? (row.case_data as Record<string, unknown>)
        : null;
    return !(excludeTest && isTestCaseData(row.case_service_no, caseData));
  });

  if (filteredVersions.length === 0) return [];

  const caseIds = [...new Set(filteredVersions.map((r) => String(r.case_id)))];

  // Strictly sequential queries (Hyperdrive max:1 safe)
  const feedbackRes = await client.query(
    `SELECT case_id, submission_round, count(*)::int AS n
     FROM case_feedback_items
     WHERE case_id = ANY($1::text[])
       AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
     GROUP BY case_id, submission_round`,
    [caseIds, phaseEndIso],
  );
  const returnedRounds = new Set<string>();
  for (const row of feedbackRes.rows) {
    if (Number(row.n ?? 0) > 0) {
      returnedRounds.add(`${String(row.case_id)}:${Number(row.submission_round)}`);
    }
  }

  const triplesRes = await client.query(
    `SELECT case_id, service_revision, count(*)::int AS n
     FROM case_correction_triples
     WHERE case_id = ANY($1::text[])
       AND ($2::timestamptz IS NULL OR corrected_at < $2::timestamptz)
     GROUP BY case_id, service_revision`,
    [caseIds, phaseEndIso],
  );
  const correctionCounts = new Map<string, number>();
  for (const row of triplesRes.rows) {
    correctionCounts.set(
      `${String(row.case_id)}:${Number(row.service_revision)}`,
      Number(row.n ?? 0),
    );
  }

  const telemetryRes = await client.query(
    `SELECT case_id, event_type, attributes, occurred_at
     FROM domain_events_outbox
     WHERE case_id = ANY($1::text[])
       AND event_type LIKE 'telemetry.%' AND actor_role='worker'
       AND ($2::timestamptz IS NULL OR occurred_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR occurred_at < $3::timestamptz)
     ORDER BY occurred_at ASC, id ASC`,
    [caseIds, phaseStartIso, phaseEndIso],
  );
  const telemetryByCase = new Map<
    string,
    Array<{ eventType: string; attributes: Record<string, unknown>; occurredAtMs: number }>
  >();
  for (const row of telemetryRes.rows) {
    const cid = String(row.case_id);
    const list = telemetryByCase.get(cid) ?? [];
    list.push({
      eventType: String(row.event_type),
      attributes:
        row.attributes && typeof row.attributes === "object"
          ? (row.attributes as Record<string, unknown>)
          : {},
      occurredAtMs: new Date(toIsoUtc(row.occurred_at, now)).getTime(),
    });
    telemetryByCase.set(cid, list);
  }

  const auditRes = await client.query(
    `SELECT case_id, action, created_at
     FROM audit_events
     WHERE case_id = ANY($1::text[])
       AND action IN ('return', 'confirm', 'withdraw')
       AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
     ORDER BY created_at ASC, id ASC`,
    [caseIds, phaseEndIso],
  );
  const outcomesByCase = new Map<string, Array<{ms:number; action:"confirm"|"return"|"withdraw"}>>();
  for (const row of auditRes.rows) {
    const cid = String(row.case_id);
    const list = outcomesByCase.get(cid) ?? [];
    list.push({ms:new Date(toIsoUtc(row.created_at, now)).getTime(), action:row.action});
    outcomesByCase.set(cid, list);
  }

  const dailyCounters = new Map<string, number>();
  const rawEpisodes: Array<{
    episodeId: string;
    caseId: string;
    workerUserId: string;
    submissionRound: number;
    submittedAt: string;
    dailySequence: number;
    isLateShift: boolean;
    mrtArm: "control" | "check" | null;
    checkShown: boolean;
    frictionRaw: number;
    fillActiveMinutes: number | null;
    idleMinutes: number | null;
    hiddenMinutes: number | null;
    timingMethod: EpisodeExportRowV1["timingMethod"];
    reviewOutcome: EpisodeExportRowV1["reviewOutcome"];
    effortRating: number | null;
    fatigueRating: number | null;
    returned: boolean;
    inPlaceCorrectionCount: number;
    reviewCycleMinutes: number | null;
  }> = [];

  for (const row of filteredVersions) {
    const caseId = String(row.case_id);
    const revision = Number(row.revision);
    const submissionRound = revision + 1;
    const workerUserId = asNullableString(row.created_by) ?? String(row.owner_user_id);
    const submittedAtIso = toIsoUtc(row.created_at, now);
    const submittedDate = new Date(submittedAtIso);
    const submittedMs = submittedDate.getTime();

    const dayKey = `${workerUserId}:${hkDateString(submittedDate)}`;
    const dailySequence = (dailyCounters.get(dayKey) ?? 0) + 1;
    dailyCounters.set(dayKey, dailySequence);
    const isLateShift = hkHour(submittedDate) >= 16;

    const previous = row.previous_submission ? new Date(row.previous_submission).getTime() : -Infinity;
    const next = row.next_submission ? new Date(row.next_submission).getTime() : Infinity;
    const events = telemetryByCase.get(caseId) ?? [];
    let idleMs = 0, hiddenMs = 0, split = false, legacy = false;
    let mrtArm: "control" | "check" | null = null;
    let checkShown = false;
    let frictionRaw = 0;
    let activeDurationTotalMs = 0;
    let hasActiveDuration = false;
    let effortRating: number | null = null;
    let fatigueRating: number | null = null;

    for (const evt of events) {
      // Form inputs belong only to the next submission. Survey responses may follow it.
      const survey = evt.eventType.startsWith("telemetry.survey.");
      if (evt.occurredAtMs <= previous || evt.occurredAtMs > submittedMs && !survey) continue;
      if (survey && (evt.occurredAtMs >= next || evt.occurredAtMs > submittedMs + 300000 ||
          (evt.occurredAtMs <= previous + 300000 && evt.occurredAtMs < submittedMs))) continue;
      if (evt.eventType === "telemetry.check.assigned") {
        const arm = evt.attributes.stepKey;
        if (arm === "control" || arm === "check") mrtArm = arm;
      } else if (evt.eventType === "telemetry.check.shown") {
        checkShown = true;
      } else if (
        evt.eventType === "telemetry.form.validationBlock" ||
        evt.eventType === "telemetry.form.fieldRefill" ||
        evt.eventType === "telemetry.net.offline" ||
        evt.eventType === "telemetry.net.slowRequest" ||
        evt.eventType === "telemetry.net.apiError"
      ) {
        frictionRaw += 1;
      } else if (evt.eventType === "telemetry.form.stepLeave") {
        const dur = Number(evt.attributes.activeDurationMs);
        if (typeof evt.attributes.idleDurationMs === "number" && typeof evt.attributes.hiddenDurationMs === "number") {
          split = true;
          idleMs += evt.attributes.idleDurationMs;
          hiddenMs += evt.attributes.hiddenDurationMs;
          activeDurationTotalMs += dur;
          hasActiveDuration = true;
        } else legacy = true;
      } else if (evt.eventType === "telemetry.survey.effort") {
        const rating = Number(evt.attributes.ratingValue);
        if (Number.isInteger(rating) && rating >= 1 && rating <= 9) {
          effortRating = rating;
        }
      } else if (evt.eventType === "telemetry.survey.fatigue") {
        const rating = Number(evt.attributes.ratingValue);
        if (Number.isInteger(rating) && rating >= 1 && rating <= 7) {
          fatigueRating = rating;
        }
      }
    }

    const fillActiveMinutes = hasActiveDuration
      ? round2(activeDurationTotalMs / 60000)
      : null;

    const outcomes = outcomesByCase.get(caseId) ?? [];
    const outcome = outcomes.find(({ms}) => ms >= submittedMs && ms < next);
    const nextOutcomeMs = outcome?.ms;
    const reviewCycleMinutes =
      nextOutcomeMs !== undefined
        ? Math.max(0, Math.round((nextOutcomeMs - submittedMs) / 60000))
        : null;

    rawEpisodes.push({
      episodeId: String(row.id),
      caseId,
      workerUserId,
      submissionRound,
      submittedAt: submittedAtIso,
      dailySequence,
      isLateShift,
      mrtArm,
      checkShown,
      frictionRaw,
      fillActiveMinutes,
      idleMinutes: split ? round2(idleMs / 60000) : null,
      hiddenMinutes: split ? round2(hiddenMs / 60000) : null,
      timingMethod: split ? (legacy ? "mixed" : "split30s") : (legacy ? "legacy" : "missing"),
      reviewOutcome: outcome?.action ?? null,
      effortRating,
      fatigueRating,
      returned: outcome?.action==="return" || returnedRounds.has(`${caseId}:${submissionRound}`),
      inPlaceCorrectionCount: correctionCounts.get(`${caseId}:${revision}`) ?? 0,
      reviewCycleMinutes,
    });
  }

  const meanFriction =
    rawEpisodes.reduce((acc, ep) => acc + ep.frictionRaw, 0) / rawEpisodes.length;
  const varianceFriction =
    rawEpisodes.reduce((acc, ep) => acc + (ep.frictionRaw - meanFriction) ** 2, 0) /
    rawEpisodes.length;
  const stdFriction = Math.sqrt(varianceFriction);

  const output: EpisodeExportRowV1[] = [];
  for (const ep of rawEpisodes) {
    const caseAlias = await pseudonymizeIdV1("CASE", ep.caseId, pseudonymSecret);
    const workerAlias = await pseudonymizeIdV1("STAFF", ep.workerUserId, pseudonymSecret);
    const frictionZScore =
      stdFriction > 1e-9 ? round4((ep.frictionRaw - meanFriction) / stdFriction) : 0;

    output.push({
      episodeId: ep.episodeId,
      caseAlias,
      workerAlias,
      submissionRound: ep.submissionRound,
      submittedAt: ep.submittedAt,
      dailySequence: ep.dailySequence,
      isLateShift: ep.isLateShift,
      mrtArm: ep.mrtArm,
      checkShown: ep.checkShown,
      frictionZScore,
      fillActiveMinutes: ep.fillActiveMinutes,
      idleMinutes: ep.idleMinutes,
      hiddenMinutes: ep.hiddenMinutes,
      timingMethod: ep.timingMethod,
      reviewOutcome: ep.reviewOutcome,
      effortRating: ep.effortRating,
      fatigueRating: ep.fatigueRating,
      returned: ep.returned,
      inPlaceCorrectionCount: ep.inPlaceCorrectionCount,
      reviewCycleMinutes: ep.reviewCycleMinutes,
    });
  }

  return output;
}

/**
 * Interface 7.3: GET /api/v1/research/datasets/export
 */
export async function exportResearchDatasetV1(
  client: Queryable,
  staff: Staff,
  query: DatasetExportQueryV1,
  options: ResearchAdminOptionsV1 = {},
): Promise<DatasetExportResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);
  const now = options.now ?? new Date();
  const window = await resolveResearchWindow(client, query);
  const rangeStartIso = window.startIso;
  const rangeEndExclusiveIso = window.endIso;

  const agreementStats = await computeAgreementStatsV1(client);

  let ocel2Payload: Ocel2PayloadV1 | null = null;
  let correctionTriplesPayload: CorrectionTripleExportRowV1[] | null = null;
  let episodesPayload: EpisodeExportRowV1[] | null = null;
  let recordCount = 0;

  if (query.datasetKind === "ocel2") {
    ocel2Payload = await buildOcel2PayloadV1(
      client,
      rangeStartIso,
      rangeEndExclusiveIso,
      query.excludeTest,
      options.pseudonymSecret,
      now,
    );
    recordCount = ocel2Payload.events.length;
  } else if (query.datasetKind === "correctionTriples") {
    correctionTriplesPayload = await buildCorrectionTriplesPayloadV1(
      client,
      rangeStartIso,
      rangeEndExclusiveIso,
      query.excludeTest,
      options.pseudonymSecret,
      now,
    );
    recordCount = correctionTriplesPayload.length;
  } else {
    episodesPayload = await buildEpisodesPayloadV1(
      client,
      rangeStartIso,
      rangeEndExclusiveIso,
      query.excludeTest,
      options.pseudonymSecret,
      now,
      window.phaseStartIso,
      window.phaseEndIso,
    );
    recordCount = episodesPayload.length;
  }

  const datasheet: DatasetDatasheetV1 = {
    datasetKind: query.datasetKind,
    schemaVersion: "2.0.0",
    generatedAt: now.toISOString(),
    rangeFrom: query.from,
    rangeTo: query.to,
    excludeTest: query.excludeTest,
    recordCount,
    pseudonymizationMethod: "HMAC-SHA256 study-scoped alias",
    excludedPersonalFields: [...EXCLUDED_PERSONAL_FIELDS],
    doubleCodedCount: agreementStats.doubleCodedCount,
    cohensKappa: agreementStats.cohensKappa,
    knownLimitations: [
      ...(query.periodId ? [
        `研究階段「${window.periodTitle}」。記錄時間由 ${window.startIso} 起，至 ${window.endIso} 前（UTC）。`,
        "一致性統計涵蓋全期已核對的樣本。",
      ] : []),
      ...(query.datasetKind==="episodes" ? [
        "按師傅每次提交分段。fillActiveMinutes 只計前台操作後 30 秒內的時間，idleMinutes 為前台靜置，hiddenMinutes 為背景時間。無法識別休息或實際工時。",
        "timingMethod 為 legacy 或 missing 時沒有分段計時，mixed 只計新版部分。reviewOutcome 為空或 withdraw 的回合不可當作通過。",
      ] : []),
      "僅涵蓋選定日期區間內已寫入標準事件底座與結構化記錄之樣本。",
      "化名代碼在單一研究鹽值內穩定，仍須按內部保密規範保管。",
    ],
  };

  return {
    datasheet,
    ocel2Payload,
    correctionTriplesPayload,
    episodesPayload,
  };
}
