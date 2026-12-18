import type { Queryable } from "../case-service";
import { ApiV1HttpError } from "./http";

export interface SampleRow {
  workerCluster: number;
  reviewMinutes: number;
  result: "return" | "confirm";
  group: "control" | "check" | null;
  effort: number | null;
  fatigue: number | null;
  activeMs: number | null;
  idleMs: number | null;
  hiddenMs: number | null;
}

export interface SamplingReport {
  rule: "first-review-v1";
  startedAt: string;
  cutoff: string;
  submitted: number;
  test: number;
  repeat: number;
  carryover: number;
  withdrawn: number;
  pending: number;
  rows: SampleRow[];
}

// One audit submission per candidate. Classify in priority order. Only the
// first decision can label an original submission, never a later correction.
async function measure(client: Queryable, startedAt: string, cutoff: string) {
  const {rows} = await client.query(`
    WITH submissions AS (
      SELECT a.case_id, a.id, a.created_at AS sent, c.created_at AS opened,
        a.actor_user_id,
        (coalesce(c.data->>'isTest','')='true' OR coalesce(c.service_no,'') ILIKE 'TEST%'
          OR concat_ws(' ', c.data->>'customer', c.data->>'notes', c.data->>'address')
            ~* '(\\[TEST\\]|灰度測試|灰度测试|灰度實測|灰度实测)') AS test,
        EXISTS (SELECT 1 FROM audit_events prior WHERE prior.case_id=a.case_id
          AND prior.action='submit' AND prior.id<a.id) AS repeat_submit
      FROM audit_events a JOIN cases c ON c.id=a.case_id
      WHERE a.action='submit' AND c.source='worker' AND c.deleted_at IS NULL
        AND a.created_at >= $1::timestamptz AND a.created_at < $2::timestamptz
    )
    SELECT CASE WHEN s.test THEN 'test' WHEN s.repeat_submit THEN 'repeat'
        WHEN s.opened < $1::timestamptz THEN 'carryover'
        WHEN decision.action IN ('withdraw','submit') THEN 'withdrawn'
        ELSE coalesce(decision.action,'pending') END AS result,
      s.actor_user_id, round(extract(epoch FROM (decision.created_at - s.sent))/60, 2) AS review_minutes,
      probe.arm, probe.effort, probe.fatigue, times.active, times.idle, times.hidden
    FROM submissions s
    LEFT JOIN LATERAL (
      SELECT a.action, a.created_at FROM audit_events a
      WHERE a.case_id=s.case_id AND a.id>s.id AND a.created_at >= s.sent
        AND a.created_at < $2::timestamptz AND a.action IN ('return','confirm','withdraw','submit')
      ORDER BY a.id LIMIT 1
    ) decision ON true
    LEFT JOIN LATERAL (
      SELECT CASE WHEN count(DISTINCT step) FILTER (WHERE name='check.assigned' AND at<=s.sent)=1
        THEN min(step) FILTER (WHERE name='check.assigned' AND at<=s.sent) END AS arm,
        (array_agg(rating ORDER BY at,id) FILTER (WHERE name='survey.effort' AND at>=s.sent))[1] AS effort,
        (array_agg(rating ORDER BY at,id) FILTER (WHERE name='survey.fatigue' AND at>=s.sent))[1] AS fatigue
      FROM research_probe_events p
      WHERE p.case_id=s.case_id AND p.actor_user_id=s.actor_user_id AND p.role='worker'
        AND p.at>=s.opened AND p.at<decision.created_at
    ) probe ON true
    LEFT JOIN LATERAL (
      SELECT sum((attributes->>'activeDurationMs')::bigint) AS active,
             sum((attributes->>'idleDurationMs')::bigint) AS idle,
             sum((attributes->>'hiddenDurationMs')::bigint) AS hidden
      FROM domain_events_outbox e
      WHERE e.case_id=s.case_id AND e.actor_role='worker' AND e.actor_user_id=s.actor_user_id
        AND e.event_type='telemetry.form.stepLeave'
        AND e.attributes->>'idleDurationMs' IS NOT NULL AND e.attributes->>'hiddenDurationMs' IS NOT NULL
        AND e.occurred_at >= s.opened AND e.occurred_at<=s.sent
        AND e.occurred_at - ((attributes->>'activeDurationMs')::bigint +
          (attributes->>'idleDurationMs')::bigint + (attributes->>'hiddenDurationMs')::bigint)
          * interval '1 millisecond' >= $1::timestamptz
    ) times ON true
    ORDER BY s.id`, [startedAt, cutoff]);
  const report: SamplingReport = {
    rule:"first-review-v1", startedAt, cutoff, submitted:rows.length,
    test:0, repeat:0, carryover:0, withdrawn:0, pending:0, rows:[],
  };
  const numeric = (n: unknown) => n == null ? null : Number(n);
  // Ephemeral labels support repeated-measures analysis within this sample only.
  const workers = new Map<string,number>();
  for (const row of rows) {
    const result = row.result as SampleRow["result"] | "test" | "repeat" | "carryover" | "withdrawn" | "pending";
    if (result !== "confirm" && result !== "return") {
      report[result]++;
      continue;
    }
    const worker = String(row.actor_user_id);
    if (!workers.has(worker)) workers.set(worker,workers.size+1);
    report.rows.push({
      workerCluster:workers.get(worker)!, reviewMinutes:Number(row.review_minutes),
      result, group:row.arm === "control" || row.arm === "check" ? row.arm : null,
      effort:numeric(row.effort), fatigue:numeric(row.fatigue),
      activeMs:numeric(row.active), idleMs:numeric(row.idle), hiddenMs:numeric(row.hidden),
    });
  }
  return report;
}

export async function readSample(client: Queryable, id: string, finish = false): Promise<SamplingReport> {
  if (finish) await client.query("SELECT pg_advisory_xact_lock(hashtext('research-periods'))");
  const {rows:[sample]} = await client.query(`
    SELECT started_at, frozen_sample, date_trunc('milliseconds',clock_timestamp()) AS cutoff
    FROM research_periods WHERE id=$1 AND sample_rule='first-review-v1'`,[id]);
  if (!sample) throw new ApiV1HttpError({status:404, errorCode:"SAMPLE_NOT_FOUND", message:"找不到這次取樣。"});
  if (sample.frozen_sample) return sample.frozen_sample as SamplingReport;
  const report = await measure(client, new Date(sample.started_at).toISOString(), new Date(sample.cutoff).toISOString());
  if (finish) {
    await client.query("UPDATE research_periods SET ended_at=$2, frozen_sample=$3 WHERE id=$1 AND ended_at IS NULL",
      [id, report.cutoff, JSON.stringify(report)]);
  }
  return report;
}
