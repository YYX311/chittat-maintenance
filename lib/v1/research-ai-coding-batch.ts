import type { Queryable } from "../case-service";
import { inferBaselineAiCodingV1 } from "./research-events-service";
import { CORRECTION_REASON_CODES, FIELD_KEYS, HANDOVER_HUMAN_THEMES, RETURN_REASON_CODES } from "./schemas";

type TargetKind = "returnItem" | "correctionTriple";
type Coding = { aiTheme: string; aiReasonCode: string; aiEvidenceQuote: string };
type Candidate = Record<string, unknown> & { id: string; target_kind: TargetKind };
type InferCoding = (evidence: string, allowedReasonCodes: readonly string[]) => Promise<string>;

const maxBatch = 20;
const fields: ReadonlySet<string> = new Set(FIELD_KEYS);
const themes: ReadonlySet<string> = new Set(HANDOVER_HUMAN_THEMES);

function reasonsFor(kind: TargetKind): readonly string[] {
  return kind === "returnItem" ? RETURN_REASON_CODES : CORRECTION_REASON_CODES;
}

export function validateResearchAiCoding(raw: string, evidence: string, kind: TargetKind): Coding | null {
  if (typeof raw !== "string" || raw.length > 4000) return null;
  try {
    const json = raw.trim().replace(/^```(?:json)?\s*/u, "").replace(/\s*```$/u, "");
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const { theme, reasonCode, quote } = parsed as Record<string, unknown>;
    if (typeof theme !== "string" || !themes.has(theme) || typeof reasonCode !== "string" ||
        !reasonsFor(kind).includes(reasonCode) || typeof quote !== "string" ||
        !quote.trim() || quote.length > 140 || !evidence.includes(quote)) return null;
    return { aiTheme: theme, aiReasonCode: reasonCode, aiEvidenceQuote: quote };
  } catch { return null; }
}

function evidenceFor(candidate: Candidate): string {
  // Send only allowlisted values already present verbatim in the recorded sample.
  // Instructions and original/final values can contain client names or addresses.
  const reason = String(candidate.reason_code ?? "");
  const field = String(candidate.field_key ?? "");
  return [fields.has(field) ? field : "", reasonsFor(candidate.target_kind).includes(reason) ? reason : ""]
    .filter(Boolean).join("\n");
}

async function callWithTimeout(invoke: InferCoding, evidence: string, reasons: readonly string[]): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      invoke(evidence, reasons),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("research-coding-timeout")), 8000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function runResearchAiCodingBatchV1(client: Queryable, invoke?: InferCoding) {
  const { rows } = await client.query(
    `WITH candidates AS (
       SELECT f.id, 'returnItem' AS target_kind, f.case_id, f.field_key, f.reason_code, f.instruction,
         NULL::jsonb AS worker_original_value, NULL::jsonb AS office_final_value, f.created_at AS recorded_at
       FROM case_feedback_items f
       UNION ALL
       SELECT t.id, 'correctionTriple', t.case_id, t.field_key, t.reason_code, NULL::text,
         t.worker_original_value, t.office_final_value, t.corrected_at
       FROM case_correction_triples t
     )
     SELECT sample.* FROM candidates sample
     JOIN cases c ON c.id = sample.case_id AND c.deleted_at IS NULL
     WHERE NOT EXISTS (SELECT 1 FROM research_ai_coding_results a WHERE a.target_id = sample.id)
       AND COALESCE(c.service_no, '') !~* '^TEST'
       AND COALESCE(c.data->>'isTest', '') <> 'true'
       AND COALESCE(c.data->>'customer', '') NOT ILIKE '%[TEST]%'
       AND COALESCE(c.data->>'notes', '') NOT ILIKE '%[TEST]%'
     ORDER BY sample.recorded_at, sample.id LIMIT $1`, [maxBatch],
  );
  let saved = 0;
  let workersAi = 0;
  for (const candidate of rows as Candidate[]) {
    const evidence = evidenceFor(candidate);
    let coding: Coding | null = null;
    if (invoke && evidence) {
      try {
        const raw = await callWithTimeout(invoke, evidence, reasonsFor(candidate.target_kind));
        coding = validateResearchAiCoding(raw, evidence, candidate.target_kind);
      } catch { /* Provider outages and invalid output share the baseline fallback. */ }
    }
    const provenance = coding ? "workers-ai" : "baseline";
    coding ??= inferBaselineAiCodingV1(candidate.target_kind, candidate);
    // Store the independent prediction first. If an operator already coded this record,
    // synchronize the paired row atomically without overwriting their decision.
    const result = await client.query(
      `WITH inserted AS (
         INSERT INTO research_ai_coding_results
           (target_id, target_kind, ai_theme, ai_reason_code, ai_evidence_quote, ai_provenance)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (target_id) DO NOTHING
         RETURNING *
       ), paired AS (
         UPDATE research_double_codings p SET
           ai_theme = a.ai_theme, ai_reason_code = a.ai_reason_code,
           ai_evidence_quote = a.ai_evidence_quote, ai_provenance = a.ai_provenance,
           ai_quote_verified = CASE WHEN p.ai_evidence_quote = a.ai_evidence_quote THEN p.ai_quote_verified END
         FROM inserted a WHERE p.target_id = a.target_id AND p.target_kind = a.target_kind
       ) SELECT target_id FROM inserted`,
      [candidate.id, candidate.target_kind, coding.aiTheme, coding.aiReasonCode, coding.aiEvidenceQuote, provenance],
    );
    if (result.rows.length) {
      saved++;
      if (provenance === "workers-ai") workersAi++;
    }
  }
  return { selected: rows.length, saved, workersAi, baseline: saved - workersAi };
}
