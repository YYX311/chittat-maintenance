import type { Queryable } from "../case-service";
import type { Sample } from "./lab-data";
export function checks(sample: Sample) {
  const { flow: f, summary: s, rows } = sample;
  const unknown = rows.filter(
    (r) => r.triggered && r.promptShown == null,
  ).length;
  const duplicate = rows.length - new Set(rows.map((r) => r.caseKey)).size;
  const mismatched = rows.filter(
    (r) => r.expectedSeq != null && r.expectedSeq !== r.taskSeqToday,
  ).length;
  return {
    balanced:
      f.submitted ===
        f.test +
          f.repeat +
          f.withdrawn +
          f.carryover +
          f.excluded +
          f.pending +
          f.reviewed && f.reviewed === rows.length,
    duplicate,
    unknown,
    mismatched,
    offline: rows.filter((r) => r.offline).length,
    alerts: [
      s.triggered >= 20 && unknown / s.triggered > 0.05 ? "display" : null,
      s.invited >= 20 && s.answered / s.invited < 0.5 ? "response" : null,
      rows.length >= 20 && s.groups[0].activeMs.missing / rows.length > 0.2
        ? "time"
        : null,
      !s.overlap.every(Boolean) ? "overlap" : null,
      mismatched ? "sequence" : null,
    ].filter(Boolean),
  };
}
export async function health(db: Queryable) {
  const {
    rows: [status],
  } =
    await db.query(`WITH p AS (SELECT * FROM research_lab_protocols ORDER BY version DESC LIMIT 1),
 roster AS (SELECT user_id,role FROM employees WHERE active AND role IN ('worker','manager','office')),
 latest AS (SELECT DISTINCT ON (actor) actor,joined_at,left_at,declined FROM research_lab_participation m JOIN p ON m.protocol=p.id AND m.scope=p.stage WHERE notice='voluntary-v1' ORDER BY actor,joined_at DESC)
 SELECT count(*)::int roster,count(*) FILTER(WHERE joined_at IS NOT NULL AND left_at IS NULL)::int joined,
 count(*) FILTER(WHERE declined)::int declined,count(*) FILTER(WHERE left_at IS NOT NULL AND NOT declined)::int withdrawn,
 (SELECT count(*)::int FROM research_probe_events e JOIN p ON e.lab_id=p.id AND e.lab_scope=p.stage WHERE received_at-at>interval '24 hours') delayed,
 (SELECT count(*)::int FROM research_probe_events e JOIN p ON e.lab_id=p.id AND e.lab_scope=p.stage WHERE NOT EXISTS (SELECT 1 FROM research_lab_participation m WHERE m.actor=e.actor_user_id AND m.protocol=p.id AND m.scope=p.stage AND m.notice='voluntary-v1' AND m.joined_at<=e.at AND (m.left_at IS NULL OR e.at<m.left_at))) unauthorized
 FROM roster LEFT JOIN latest ON actor=user_id`);
  return {
    ...status,
    stage: process.env.LAB_STAGE ?? "pilot",
    collection: process.env.LAB_COLLECTION_ENABLED === "true",
    build: process.env.LAB_BUILD_ID || process.env.APP_GIT_SHA || "local",
  };
}
