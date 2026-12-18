import { getStaffAdmin } from "../../../../lib/access";
import { db } from "../../../../lib/db";
import { apiError, jsonBody, sameOrigin } from "../../../../lib/http";
import { changeEmployee, createEmployee } from "../../../../lib/staff-admin";

export const runtime = "nodejs";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const admin = await getStaffAdmin(request);
    if (!admin) return Response.json({error:"forbidden"}, {status:403,headers:privateHeaders});
    const {rows} = await db().query(
      `SELECT e.staff_code AS "staffCode", e.role, e.active, u.name, u."phoneNumber" AS phone
       FROM employees e JOIN "user" u ON u.id=e.user_id
       WHERE e.role IN ('worker','office') ORDER BY e.staff_code`,
    );
    return Response.json({employees:rows}, {headers:privateHeaders});
  } catch (error) {
    return apiError(error);
  }
}

async function mutate(request: Request, run: (body:unknown) => Promise<void>, status: number) {
  try {
    if (!sameOrigin(request) || !(await getStaffAdmin(request))) throw new Error("forbidden");
    await run(await jsonBody(request));
    return Response.json({ok:true}, {status,headers:privateHeaders});
  } catch (error) {
    if ((error as {code?:string})?.code === "23505") return apiError(new Error("conflict"));
    return apiError(error);
  }
}

export function POST(request: Request) { return mutate(request, createEmployee, 201); }
export function PATCH(request: Request) { return mutate(request, changeEmployee, 200); }
