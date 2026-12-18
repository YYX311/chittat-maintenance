import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { transaction } from "./db";
import { normalizeLoginPhone } from "../src/phone.js";

const code = z.string().trim().min(1).max(40);
const role = z.enum(["worker", "office"]);
const password = z.string().min(12).max(128);

const newEmployee = z.strictObject({
  staffCode: code, name: z.string().trim().min(1).max(100),
  phone: z.string().max(40), role, password,
});

const employeeChange = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("set-active"), staffCode:code, active:z.boolean()}),
  z.strictObject({action:z.literal("set-role"), staffCode:code, role}),
  z.strictObject({action:z.literal("reset-password"), staffCode:code, password}),
]);

export async function createEmployee(input: unknown) {
  const parsed = newEmployee.safeParse(input);
  if (!parsed.success) throw new Error("invalid-staff");
  const employee = parsed.data;
  const phone = normalizeLoginPhone(employee.phone);
  const id = randomUUID();
  const hash = await hashPassword(employee.password);
  await transaction(async client => {
    await client.query(
      `INSERT INTO "user" (id,name,email,"phoneNumber") VALUES ($1,$2,$3,$4)`,
      [id,employee.name,id+"@staff.invalid",phone],
    );
    await client.query(
      `INSERT INTO account (id,"accountId","providerId","userId",password,"updatedAt")
       VALUES ($1,$2,'credential',$2,$3,now())`,
      [randomUUID(),id,hash],
    );
    await client.query(
      "INSERT INTO employees (user_id,staff_code,role) VALUES ($1,$2,$3)",
      [id,employee.staffCode,employee.role],
    );
  });
}

export async function changeEmployee(input: unknown) {
  const parsed = employeeChange.safeParse(input);
  if (!parsed.success) throw new Error("invalid-staff");
  const change = parsed.data;
  const hash = change.action === "reset-password" ? await hashPassword(change.password) : null;
  await transaction(async client => {
    const result = await client.query<{user_id:string}>(
      "SELECT user_id FROM employees WHERE staff_code=$1 AND role IN ('worker','office') FOR UPDATE",
      [change.staffCode],
    );
    const employee = result.rows[0];
    if (!employee) throw new Error("not-found");
    if (change.action === "set-active") {
      await client.query("UPDATE employees SET active=$2 WHERE user_id=$1", [employee.user_id,change.active]);
    } else if (change.action === "set-role") {
      await client.query("UPDATE employees SET role=$2, can_work=FALSE WHERE user_id=$1", [employee.user_id,change.role]);
    } else {
      const updated = await client.query(
        `UPDATE account SET password=$2, "updatedAt"=now() WHERE "userId"=$1 AND "providerId"='credential'`,
        [employee.user_id,hash],
      );
      if (!updated.rowCount) throw new Error("not-found");
    }
    await client.query('DELETE FROM "session" WHERE "userId"=$1', [employee.user_id]);
  });
}
