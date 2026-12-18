import type { Staff } from "./access";
import type { Queryable } from "./case-service";
import { ApiV1HttpError } from "./v1/http";
import { createStaffNotificationV1 } from "./v1/notifications-service";
import { recordDomainOutboxEventV1 } from "./v1/research-events-service";

export const caseAssigneeJoin = `
  LEFT JOIN employees assignee ON assignee.user_id = c.assigned_office_id
    AND assignee.active AND assignee.office_intake_member AND assignee.role IN ('office', 'manager')
  LEFT JOIN "user" assignee_user ON assignee_user.id = assignee.user_id
`;

export async function listOfficeAssignments(client: Queryable) {
  const { rows: staff } = await client.query(`SELECT e.staff_code AS code, u.name, e.user_id AS "userId",
    (SELECT count(*)::int FROM cases c WHERE c.assigned_office_id=e.user_id AND
      c.deleted_at IS NULL AND c.status='submitted') AS pending
    FROM employees e JOIN "user" u ON u.id=e.user_id
    WHERE e.active AND e.office_intake_member AND e.role IN ('office','manager')
    ORDER BY u.name, e.staff_code`);
  return { staff };
}

export async function currentOfficeAssignee(client: Queryable, id: string) {
  const { rows } = await client.query(`SELECT e.user_id FROM cases c
    JOIN employees e ON e.user_id = c.assigned_office_id
    WHERE c.id = $1 AND e.active AND e.office_intake_member AND e.role IN ('office', 'manager')`, [id]);
  return rows[0]?.user_id as string | undefined;
}

export async function requireIntakeMember(client: Queryable, staff: Staff, v1 = false) {
  const { rows } = await client.query(`SELECT 1 FROM employees WHERE user_id=$1 AND active
    AND office_intake_member AND role IN ('office','manager')`, [staff.userId]);
  if (staff.role === "worker" || !rows.length) {
    if (v1) throw new ApiV1HttpError({status:403, errorCode:"FORBIDDEN_ROLE_OR_STATUS", message:"此帳戶沒有領單權限。"});
    throw new Error("forbidden");
  }
}

async function checkReviewer(client: Queryable, caseId: string, reviewer: string, v1 = false) {
  const own = await client.query("SELECT 1 FROM cases WHERE id=$1 AND source='worker' AND owner_user_id=$2", [caseId, reviewer]);
  if (own.rows.length) {
    if (v1) throw new ApiV1HttpError({status:403, errorCode:"FORBIDDEN_ROLE_OR_STATUS", caseId,
      message:"你提交的工單須由其他維修部同事覆核。"});
    throw new Error("forbidden");
  }
}

// The caller holds the case row lock and writes its new version in the same transaction.
export async function ensureOfficeHandler(client: Queryable, staff: Staff, id: string, v1 = false, claim = true) {
  if (staff.role === "worker") return;
  await requireIntakeMember(client, staff, v1);
  await checkReviewer(client, id, staff.userId, v1);
  const current = await currentOfficeAssignee(client, id);
  if (current && current !== staff.userId) {
    if (v1) throw new ApiV1HttpError({
      status: 403, errorCode: "FORBIDDEN_ROLE_OR_STATUS", caseId: id,
      message: "由目前負責人轉交後才可修改此任務。",
    });
    throw new Error("forbidden");
  }
  if (!current && claim) {
    await client.query("UPDATE cases SET assigned_office_id = $2 WHERE id = $1", [id, staff.userId]);
    await logAssignment(client, staff, id, null, staff.userId, "claim");
  }
}

async function logAssignment(client: Queryable, actor: Staff, id: string, from: string | null, to: string, method: string) {
  await client.query(`INSERT INTO audit_events (case_id, actor_user_id, action, detail)
    VALUES ($1, $2, 'office-assignment', jsonb_build_object('from', $3::text, 'to', $4::text, 'method', $5::text))`,
  [id, actor.userId, from, to, method]);
  await recordDomainOutboxEventV1(client, {
    eventType: method === "claim" ? "case.officeClaimed" : "case.officeTransferred",
    caseId: id, actorUserId: actor.userId, actorRole: actor.role,
    objects: [{objectType:"case", objectId:id, qualifier:"subject"},
      {objectType:"staff", objectId:to, qualifier:"assignee"},
      ...(from ? [{objectType:"staff" as const, objectId:from, qualifier:"previousAssignee"}] : [])],
    attributes: {},
  });
}

export async function assignOfficeCase(client: Queryable, staff: Staff, id: string, version: number, targetCode: string) {
  if (staff.role === "worker") throw new Error("forbidden");
  const {rows:[locked]} = await client.query(`WITH reviewers AS (
      SELECT user_id,staff_code FROM employees
      WHERE active AND office_intake_member AND role IN ('office','manager')
    ) SELECT c.row_version,c.status,c.owner_user_id,c.source,c.service_no,
        EXISTS(SELECT 1 FROM reviewers WHERE user_id=$2) AS eligible,
        (SELECT user_id FROM reviewers WHERE staff_code=$3) AS target,
        (SELECT user_id FROM reviewers WHERE user_id=c.assigned_office_id) AS current_handler
      FROM cases c WHERE c.id=$1 AND c.deleted_at IS NULL FOR UPDATE OF c`,[id,staff.userId,targetCode]);
  if (!locked) throw new Error("not-found");
  if (!locked.eligible || locked.status === "editing") throw new Error("forbidden");
  if (locked.row_version !== version) throw new Error("conflict");
  const current = locked.current_handler;
  if (current && current !== staff.userId && staff.role !== "manager") throw new Error("forbidden");
  const target = targetCode ? locked.target : staff.userId;
  if (!target) throw new Error("invalid-assignee");
  if (targetCode && !current) throw new Error("conflict");
  if (locked.source === "worker" && locked.owner_user_id === target) throw new Error("forbidden");
  if (current === target) return;
  await client.query(`UPDATE cases SET assigned_office_id = $2, row_version = row_version + 1,
    updated_at = now() WHERE id = $1`, [id, target]);
  await logAssignment(client, staff, id, current ?? null, target, current ? "transfer" : "claim");
  if (target !== staff.userId && locked.status === "submitted") {
    await notifyOfficeSubmission(client, id, locked.service_no, target, "有工單轉交給你覆核。", new Date());
  }
}

export async function notifyOfficeSubmission(client: Queryable, caseId: string, serviceNo: string | null,
  recipientUserId: string | undefined, body: string, createdAt: Date) {
  if (!recipientUserId) {
    await client.query(`INSERT INTO staff_notifications (
      id, recipient_user_id, kind, action_required, case_id, service_no, title, body, created_at)
      SELECT gen_random_uuid()::text, e.user_id, 'caseSubmitted', true, c.id, $2, $3, $4, $5
      FROM cases c
      JOIN employees e ON e.active AND e.office_intake_member AND e.role IN ('office','manager')
      WHERE c.id=$1 AND c.source='worker' AND e.user_id<>c.owner_user_id`, [
        caseId, serviceNo, [serviceNo, "新工單待領取"].filter(Boolean).join(" "),
        "維修人員已提交服務單，可到待領單領取。", createdAt.toISOString(),
      ]);
    return;
  }
  await createStaffNotificationV1(client, {
    recipientUserId,
    kind: "caseSubmitted",
    actionRequired: true,
    caseId,
    serviceNo,
    title: [serviceNo, "待你覆核"].filter(Boolean).join(" "),
    body,
    createdAt,
  });
}
