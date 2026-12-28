import type { Queryable } from "./case-service";

export interface OfficeIntakeMetrics {
  claims: number;
  transfers: number;
  pendingFirstClaim: number;
  timedClaims: number;
  medianClaimMinutes: number | null;
  resubmissions: number;
  reviewedReplies: number;
  repliesPassed: number;
  medianReplyMinutes: number | null;
}

export async function officeIntakeMetrics(client: Queryable, from: string, to: string, excludeTest: boolean, window?: { startIso: string; endIso: string; phaseEndIso: string | null }): Promise<OfficeIntakeMetrics> {
  // Cohort by Hong Kong submission date. Delayed outcomes can arrive after the selected range.
  // The audit trail is shared by the legacy, structured and offline business flows.
  const {rows} = await client.query(`WITH bounds AS (
    SELECT COALESCE($4::timestamptz, ($1::date::timestamp AT TIME ZONE 'Asia/Hong_Kong')) AS lo,
      COALESCE($5::timestamptz, (($2::date+1)::timestamp AT TIME ZONE 'Asia/Hong_Kong')) AS hi
  ), events AS (
    SELECT a.id,a.case_id,a.created_at,a.action,a.detail,c.status,c.assigned_office_id FROM audit_events a
    JOIN cases c ON c.id=a.case_id CROSS JOIN bounds b
    WHERE a.created_at>=b.lo AND a.created_at<b.hi AND c.source='worker' AND c.deleted_at IS NULL
      AND a.action IN ('submit','office-assignment')
      AND (NOT $3::boolean OR NOT (coalesce(c.data->>'isTest','')='true' OR coalesce(c.service_no,'') ILIKE 'TEST%'
        OR concat_ws(' ', c.data->>'customer', c.data->>'notes', c.data->>'address')
          ~* '(\\[TEST\\]|灰度測試|灰度测试|灰度實測|灰度实测)'))
  ), rounds AS (
    SELECT e.*, prior.action AS previous, decision.action AS outcome, decision.created_at AS outcome_at,
      claim.created_at AS claimed_at
    FROM events e
    LEFT JOIN LATERAL (SELECT action FROM audit_events a WHERE a.case_id=e.case_id
      AND a.id<e.id AND action IN ('return','submit','withdraw','confirm') ORDER BY a.id DESC LIMIT 1) prior ON true
    LEFT JOIN LATERAL (SELECT action,created_at FROM audit_events a WHERE a.case_id=e.case_id
      AND a.id>e.id AND action IN ('submit','return','confirm','withdraw')
      AND ($6::timestamptz IS NULL OR a.created_at < $6::timestamptz) ORDER BY a.id LIMIT 1) decision ON true
    LEFT JOIN LATERAL (SELECT created_at FROM audit_events a WHERE a.case_id=e.case_id
      AND a.id>e.id AND action='office-assignment' AND detail->>'method'='claim'
      AND ($6::timestamptz IS NULL OR a.created_at < $6::timestamptz)
      AND (decision.created_at IS NULL OR a.created_at<=decision.created_at) ORDER BY a.id LIMIT 1) claim ON true
    WHERE e.action='submit'
  ) SELECT
    (SELECT count(*)::int FROM events WHERE detail->>'method'='claim') AS claims,
    (SELECT count(*)::int FROM events WHERE detail->>'method'='transfer') AS transfers,
    count(*) FILTER(WHERE previous IS NULL AND claimed_at IS NULL AND outcome IS NULL AND status='submitted'
      AND assigned_office_id IS NULL AND $6::timestamptz IS NULL)::int AS "pendingFirstClaim",
    count(*) FILTER(WHERE previous IS NULL AND claimed_at IS NOT NULL)::int AS "timedClaims",
    percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch from (claimed_at-created_at))/60)
      FILTER(WHERE previous IS NULL AND claimed_at IS NOT NULL) AS "medianClaimMinutes",
    count(*) FILTER(WHERE previous='return')::int AS resubmissions,
    count(*) FILTER(WHERE previous='return' AND outcome IN ('return','confirm'))::int AS "reviewedReplies",
    count(*) FILTER(WHERE previous='return' AND outcome='confirm')::int AS "repliesPassed",
    percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch from (outcome_at-created_at))/60)
      FILTER(WHERE previous='return' AND outcome IN ('return','confirm')) AS "medianReplyMinutes"
  FROM rounds`, [from, to, excludeTest, window?.startIso ?? null, window?.endIso ?? null, window?.phaseEndIso ?? null]);
  return rows[0] as OfficeIntakeMetrics;
}
