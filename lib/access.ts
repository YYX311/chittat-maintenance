import { auth } from "./auth";
import { db } from "./db";
import { researchOnlyRoute, rosterFilter } from "./roster-access";

export type StaffRole = "worker" | "office" | "manager";
export type Staff = {
  userId: string;
  staffCode: string;
  phone: string;
  email: string;
  name: string;
  role: StaffRole;
  canWork?: boolean;
};

async function activeEmployee(request: Request) {
  const headers = new Headers(request.headers);
  if (headers.has("authorization")) headers.delete("cookie");
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const { rows } = await db().query<{
    user_id: string; staff_code: string; phone_number: string; email: string; name: string; role: StaffRole | "staff_admin"; can_work: boolean; roster_scope: string | null;
  }>(`SELECT e.user_id, e.staff_code, u."phoneNumber" AS phone_number, u.email, u.name, e.role, e.can_work,
      ${process.env.ROSTER_ONLY === "1" ? "e.roster_scope" : "NULL"} AS roster_scope
      FROM employees e JOIN "user" u ON u.id = e.user_id
      WHERE e.user_id = $1 AND e.active = TRUE${rosterFilter()}`, [session.user.id]);
  if (rows[0]?.roster_scope === "research" && !researchOnlyRoute(new URL(request.url).pathname)) return null;
  return rows[0] ?? null;
}

export async function getStaffAdmin(request: Request) {
  const employee = await activeEmployee(request);
  return employee?.role === "staff_admin" ? employee : null;
}

export async function getStaff(request: Request): Promise<Staff | null> {
  const found = await activeEmployee(request);
  if (!found || found.role === "staff_admin") return null;
  return {
    userId: found.user_id,
    staffCode: found.staff_code,
    phone: found.phone_number,
    email: found.email,
    name: found.name,
    role: found.can_work && request.headers.get("x-workspace-role") === "worker" ? "worker" : found.role,
    canWork: found.can_work,
  };
}

export function office(staff: Staff): boolean {
  return staff.role === "office" || staff.role === "manager";
}

export async function listStaff(client: Pick<ReturnType<typeof db>, "query">, staff: Staff) {
  if (staff.role !== "manager") throw new Error("forbidden");
  const { rows } = await client.query(`SELECT e.staff_code, e.role, e.active, u.name, u."phoneNumber" AS phone
    FROM employees e JOIN "user" u ON u.id=e.user_id WHERE e.role <> 'staff_admin' ORDER BY e.staff_code`);
  return rows;
}
