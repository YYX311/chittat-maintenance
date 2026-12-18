import { getStaff } from "../../../lib/access";
import { getCase } from "../../../lib/case-service";
import { db, transaction } from "../../../lib/db";
import { apiError, jsonBody, sameOrigin } from "../../../lib/http";
import { assignOfficeCase, listOfficeAssignments, requireIntakeMember } from "../../../lib/office-assignments";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const staff = await getStaff(request);
    if (staff?.role !== "office" && staff?.role !== "manager") return Response.json({ error: "forbidden" }, { status: 403 });
    return Response.json(await listOfficeAssignments(db()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  try {
    const staff = await getStaff(request);
    if (staff?.role !== "office" && staff?.role !== "manager") return Response.json({ error: "forbidden" }, { status: 403 });
    const body = await jsonBody(request);
    if (body.action === "claim-next") {
      const record = await transaction(async client => {
        await requireIntakeMember(client, staff);
        const { rows } = await client.query(`SELECT c.id,c.row_version FROM cases c
          WHERE c.status='submitted' AND c.source='worker' AND c.deleted_at IS NULL AND c.owner_user_id<>$1
            AND NOT EXISTS (SELECT 1 FROM employees e WHERE e.user_id=c.assigned_office_id AND e.office_intake_member
              AND e.active AND e.role IN ('office','manager'))
          ORDER BY c.stage_entered_at NULLS LAST,c.created_at,c.id LIMIT 1 FOR UPDATE OF c SKIP LOCKED`, [staff.userId]);
        if (!rows.length) return null;
        await assignOfficeCase(client, staff, rows[0].id, rows[0].row_version, "");
        return getCase(client, staff, rows[0].id);
      });
      return Response.json({record});
    }
    const staffCode = String(body.staffCode ?? "");
    if (body.action !== "assign" || !Number.isSafeInteger(body.serverVersion)) throw new Error("invalid-assignment");
    const id = String(body.caseId);
    const record = await transaction(async client => {
      await assignOfficeCase(client, staff, id, body.serverVersion, staffCode);
      return await getCase(client, staff, id);
    });
    return Response.json(record);
  } catch (error) { return apiError(error); }
}
