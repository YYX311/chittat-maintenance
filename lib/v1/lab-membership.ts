import type { Queryable } from "../case-service";

export const noticeVersion = "voluntary-v1";
export function surveyRate() {
  const raw = process.env.LAB_SURVEY_RATE?.trim();
  return raw ? Number(raw) : 0.4;
}

export function collectionReady(stage: string) {
  return (
    ["pilot", "formal"].includes(stage) &&
    process.env.LAB_STAGE === stage &&
    process.env.LAB_ENABLED === "true" &&
    process.env.LAB_COLLECTION_ENABLED === "true" &&
    process.env.RESEARCH_PHASE?.trim().toLowerCase() === "adaptive" &&
    Boolean(process.env.LAB_BUILD_ID?.trim()) &&
    Boolean(process.env.LAB_CONTACT?.trim()) &&
    Boolean(process.env.LAB_RETENTION?.trim()) &&
    surveyRate() >= 0 &&
    surveyRate() <= 1
  );
}

// Only the historical isolated browser fixtures exercise pre-lab collection.
export function legacyFixture() {
  return (
    process.env.E2E_ISOLATED === "1" &&
    process.env.LAB_LEGACY_FIXTURE === "true" &&
    process.env.NODE_ENV !== "production"
  );
}

// Collection and opt-out are linearized with the same lock as snapshot creation.
// Concurrent event writers can still proceed together.
export async function collectionLock(db: Queryable) {
  await db.query(
    "SELECT pg_advisory_xact_lock_shared(hashtext('research-lab'))",
  );
}

export async function member(db: Queryable, actor: string) {
  const result = await db.query(
    `SELECT p.id,p.stage,p.version,p.started_at,
        p.config->>'notice' AS notice,p.config->>'contact' AS contact,
        p.config->>'retention' AS retention,p.config->>'surveyRate' AS rate,
        CASE WHEN m.left_at IS NULL THEN m.joined_at END AS joined_at,
        m.left_at, m.declined
      FROM (SELECT * FROM research_lab_protocols ORDER BY version DESC LIMIT 1) p
      LEFT JOIN LATERAL (
        SELECT joined_at,left_at,declined FROM research_lab_participation
        WHERE protocol=p.id AND actor=$1 AND scope=p.stage AND notice=$2
        ORDER BY joined_at DESC LIMIT 1
      ) m ON true`,
    [actor, noticeVersion],
  );
  const row = result.rows[0];
  if (!row) return null;
  const available =
    collectionReady(row.stage) &&
    row.notice === noticeVersion &&
    row.contact === process.env.LAB_CONTACT?.trim() &&
    row.retention === process.env.LAB_RETENTION?.trim() &&
    row.rate !== null &&
    Number(row.rate) === surveyRate();
  return { ...row, available, collecting: Boolean(available && row.joined_at) };
}

// Business prompts count first successful submissions, including earlier
// submissions today before consent. No study records are required for hints.
export async function submissionCount(db: Queryable, actor: string, at: Date) {
  const { rows } = await db.query(
    `SELECT count(DISTINCT a.case_id)::int AS n
       FROM audit_events a JOIN cases c ON c.id=a.case_id
      WHERE a.actor_user_id=$1 AND a.action='submit' AND c.source='worker'
        AND a.created_at >= date_trunc('day',$2::timestamptz,'Asia/Hong_Kong')
        AND a.created_at < $2::timestamptz
        AND NOT EXISTS (SELECT 1 FROM audit_events prev
          WHERE prev.case_id=a.case_id AND prev.action='submit' AND prev.id<a.id)`,
    [actor, at.toISOString()],
  );
  return rows[0].n as number;
}
