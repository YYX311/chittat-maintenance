import {
  member,
  collectionLock,
  collectionReady,
  noticeVersion,
  submissionCount,
  surveyRate,
} from "./lab-membership";
import { z } from "zod";
import type { Staff } from "../access";
import type { Queryable } from "../case-service";
import { activeResearchPhase } from "../research-probe";
import { defaultResearchConfig } from "../research-events";
import { ApiV1HttpError } from "./http";
import { digest, measureLab, type Sample } from "./lab-data";

export function reject(message: string, status = 409): never {
  throw new ApiV1HttpError({ status, errorCode: "LAB_INVALID", message });
}
const note = z.string().trim().min(1).max(600);
const protocol = z.strictObject({
  title: note,
  hypothesis: note,
  stop: note,
  ethics: note,
  reason: note,
});
export const phases = [
  "draft",
  "simulation",
  "pilot",
  "formal",
  "locked",
  "archive",
];
export async function current(db: Queryable) {
  return (
    await db.query(
      "SELECT * FROM research_lab_protocols ORDER BY version DESC LIMIT 1",
    )
  ).rows[0];
}
function ready(stage = process.env.LAB_STAGE || "") {
  return (
    collectionReady(stage) &&
    activeResearchPhase() === "adaptive" &&
    defaultResearchConfig.lateTaskThreshold === 4
  );
}
export async function changeLab(
  db: Queryable,
  path: string,
  body: unknown,
  staff: Staff,
) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('research-lab'))");
  const p = await current(db);
  if (path === "protocols" || path === "protocols/version") {
    const { reason, ...config } = protocol.parse(body);
    if (
      Boolean(p) !== (path === "protocols/version") ||
      (p && ["pilot", "formal"].includes(p.stage))
    )
      reject("請先鎖定目前觀察資料");
    return (
      await db.query(
        `INSERT INTO research_lab_protocols(id,version,config,reason) VALUES($1,$2,$3,$4) RETURNING *`,
        [
          crypto.randomUUID(),
          (p?.version ?? 0) + 1,
          JSON.stringify({
            ...config,
            design: "prospective observation",
            unit: "first submission and first decision",
            primary: "returned",
            secondary: ["effort", "fatigue", "promptResponse"],
            rule: "adaptive-v1",
            threshold: 4,
            notice: noticeVersion,
            contact: process.env.LAB_CONTACT?.trim(),
            retention: process.env.LAB_RETENTION?.trim(),
            primaryMcda: {
              criteria: ["ReturnRate", "MentalEffort", "ActiveTime", "Fatigue"],
              weights: [40, 30, 30, 0],
            },
            surveyRate: surveyRate(),
            survey:
              "first successful submission, FNV-1a(caseId:caseVersion) % 4 = 0 then bounded streak sampling triggered no later than ceil(1/rate), 0 disables",
            withdrawal:
              "exclude from future snapshots; retain locked aggregates and records",
          }),
          reason,
        ],
      )
    ).rows[0];
  }
  if (!p) reject("請先建立方案");
  if (path === "participation") {
    const b = z
      .strictObject({
        id: z.uuid(),
        stage: z.string(),
        enabled: z.boolean(),
        notice: z.literal(noticeVersion).optional(),
      })
      .parse(body);
    if (
      b.id !== p.id ||
      p.stage !== b.stage ||
      !["pilot", "formal"].includes(p.stage)
    )
      reject("研究階段已變更");
    const prior = await member(db, staff.userId);
    if (b.enabled) {
      if (!prior?.available || b.notice !== noticeVersion)
        reject("請先閱讀目前的研究說明，並確認研究已開放");
      await db.query(
        "INSERT INTO research_lab_participation(protocol,actor,scope,notice,joined_at) VALUES($1,$2,$3,$4,clock_timestamp()) ON CONFLICT DO NOTHING",
        [p.id, staff.userId, p.stage, noticeVersion],
      );
    } else if (prior?.joined_at) {
      await db.query(
        "UPDATE research_lab_participation SET left_at=clock_timestamp() WHERE protocol=$1 AND actor=$2 AND scope=$3 AND left_at IS NULL",
        [p.id, staff.userId, p.stage],
      );
    } else if (prior?.available && !prior.left_at) {
      await db.query(
        "INSERT INTO research_lab_participation(protocol,actor,scope,notice,joined_at,left_at,declined) VALUES($1,$2,$3,$4,clock_timestamp(),clock_timestamp(),true)",
        [p.id, staff.userId, p.stage, noticeVersion],
      );
    }
    return member(db, staff.userId);
  }
  const b = z
    .strictObject({
      id: z.uuid(),
      stage: z.string(),
      next: z.string().optional(),
      approved: z.boolean().optional(),
      modelLock: z
        .strictObject({
          minWorkers: z.int().min(2),
          minOrders: z.int().min(2),
          minCell: z.int().min(1),
          replicates: z.int().min(100).max(10000),
        })
        .optional(),
    })
    .parse(body);
  if (p.id !== b.id || p.stage !== b.stage) reject("階段已改變，請重新整理");
  const observing = ["pilot", "formal"].includes(p.stage);
  const next = path === "snapshots" ? null : b.next;
  if (next === null && !observing) reject("只可在觀察期間建立快照");
  if (
    next !== null &&
    (!next ||
      !(
        phases[phases.indexOf(p.stage) + 1] === next ||
        (p.stage === "pilot" && next === "locked")
      ))
  )
    reject("階段順序不符");
  if (next === "formal" || next === "pilot") {
    if (next === "formal" && !b.modelLock) reject("請先鎖定正式研究的樣本門檻");
    if (
      p.config.notice !== noticeVersion ||
      p.config.contact !== process.env.LAB_CONTACT?.trim() ||
      p.config.retention !== process.env.LAB_RETENTION?.trim() ||
      p.config.surveyRate !== surveyRate()
    )
      reject("研究說明或問卷配置已變更，請建立新版本");
    if (!ready(next) || !b.approved)
      reject("須核對審批或豁免及 adaptive 第 4 張觸發配置");
  }
  const now = new Date(
    (await db.query("SELECT clock_timestamp() AS t")).rows[0].t,
  ).toISOString();
  if (observing) {
    const payload = JSON.stringify(await measureLab(db, p, now));
    await db.query(
      `INSERT INTO research_lab_snapshots(id,protocol,scope,payload,digest,source_id)
    VALUES($1,$2,$3,$4,$5,(SELECT id FROM research_lab_snapshots WHERE protocol=$2 AND scope=$3 ORDER BY created_at DESC LIMIT 1))`,
      [crypto.randomUUID(), p.id, p.stage, payload, await digest(payload)],
    );
  }
  if (next) {
    if (next === "formal" && b.modelLock)
      await db.query(
        "UPDATE research_lab_protocols SET config=config || $2::jsonb WHERE id=$1",
        [p.id, JSON.stringify({ modelLock: b.modelLock })],
      );
    await db.query(
      `UPDATE research_lab_protocols SET stage=$2,history=history||$3::jsonb,
    started_at=CASE WHEN $2 IN ('pilot','formal') THEN $4::timestamptz ELSE started_at END WHERE id=$1`,
      [
        p.id,
        next,
        JSON.stringify([
          { stage: next, at: now, approved: b.approved === true },
        ]),
        now,
      ],
    );
  }
  return { ok: true };
}
const decision = z.strictObject({
  id: z.uuid(),
  caseId: z.string().min(1).max(100),
  point: z.string().regex(/^[0-9-]{1,40}$/),
  at: z.int().positive(),
  offline: z.boolean().optional(),
  seq: z.int().min(1).max(100000),
  flags: z.int().min(0).max(3),
  items: z.int().min(0).max(10000),
  protocol: z.uuid(),
  scope: z.enum(["pilot", "formal"]),
});
export async function recordNode(db: Queryable, staff: Staff, body: unknown) {
  if (staff.role !== "worker" || !ready()) reject("未啟用", 403);
  const d = decision.parse(body);
  await collectionLock(db);
  const lab = await member(db, staff.userId);
  if (!lab?.collecting || d.protocol !== lab.id || d.scope !== lab.stage)
    reject("未參與本階段研究", 403);
  if (d.at < Date.now() - 7 * 86400000 || d.at > Date.now() + 60000)
    reject("核對時間超出範圍", 400);
  const expected =
    (await submissionCount(db, staff.userId, new Date(d.at))) + 1;
  const result = await db.query(
    `INSERT INTO research_lab_decisions(id,protocol,scope,case_id,actor,at,seq,flags,items,triggered,threshold,rule,point,offline,expected_seq)
  SELECT $1,p.id,p.stage,c.id,m.actor,$6,$7,$8,$9,$10,4,'adaptive-v1',$11,$12,$13
  FROM research_lab_protocols p JOIN research_lab_participation m ON m.protocol=p.id AND m.scope=p.stage
  JOIN cases c ON c.owner_user_id=m.actor WHERE p.id=$2 AND p.stage=$3 AND m.actor=$4 AND c.id=$5
   AND c.source='worker' AND c.deleted_at IS NULL AND m.left_at IS NULL AND m.notice='voluntary-v1' AND m.joined_at<=c.created_at AND $6::timestamptz>=greatest(m.joined_at,c.created_at)
   AND $6<=clock_timestamp()+interval '1 minute' ON CONFLICT DO NOTHING RETURNING id`,
    [
      d.id,
      d.protocol,
      d.scope,
      staff.userId,
      d.caseId,
      new Date(d.at).toISOString(),
      d.seq,
      d.flags,
      d.items,
      d.flags > 0 && d.seq >= 4,
      d.point,
      d.offline ?? null,
      expected,
    ],
  );
  if (
    !result.rows.length &&
    !(
      await db.query(
        "SELECT id FROM research_lab_decisions WHERE id=$1 AND actor=$2 AND case_id=$3",
        [d.id, staff.userId, d.caseId],
      )
    ).rows.length
  )
    reject("不可記錄此工單", 403);
  return { id: d.id };
}
export async function snapshot(db: Queryable, id: string) {
  const s = (
    await db.query(
      "SELECT payload,digest FROM research_lab_snapshots WHERE id=$1",
      [z.uuid().parse(id)],
    )
  ).rows[0];
  if (!s || (await digest(s.payload)) !== s.digest)
    reject("快照不存在或校驗失敗", 404);
  return {
    sample: JSON.parse(s.payload) as Sample,
    payload: s.payload as string,
    hash: s.digest as string,
  };
}
export async function catalog(db: Queryable) {
  const versions = (
    await db.query("SELECT * FROM research_lab_protocols ORDER BY version DESC")
  ).rows;
  const snapshots = (
    await db.query(
      "SELECT id,protocol,scope,created_at,digest,source_id FROM research_lab_snapshots ORDER BY created_at DESC",
    )
  ).rows;
  return { versions, snapshots, ready: ready(), mcdaEnabled: process.env.LAB_MCDA_ENABLED !== "false" };
}
