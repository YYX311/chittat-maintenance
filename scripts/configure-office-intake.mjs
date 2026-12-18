import ExcelJS from "exceljs";
import pg from "pg";
import {normalizeLoginPhone} from "../src/phone.js";

// Apply migration 034 first. Without --apply this only compares the XLSX to active accounts.
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(process.argv[2]);
const members = new Map();
let inOffice = false;
workbook.worksheets[0].eachRow(row => {
  const name = row.getCell(1).text.trim();
  if (name === "編輯報價" || name === "師傅名單") { inOffice = name === "編輯報價"; return; }
  if (!name || !inOffice) return;
  const phone = normalizeLoginPhone(row.getCell(2).text.trim());
  if (!/^\+852\d{8}$/.test(phone) || members.has(phone)) throw Error("Invalid or duplicate quotation staff account");
  members.set(phone, name);
});
if (members.size !== 4) throw Error("Expected four quotation editors");
const apply = process.argv.includes("--apply");
const client = new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try {
  await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
  if (apply) await client.query("LOCK TABLE employees IN SHARE ROW EXCLUSIVE MODE");
  const result = await client.query(`SELECT e.user_id, u.name, u."phoneNumber" AS phone FROM employees e
    JOIN "user" u ON u.id=e.user_id WHERE u."phoneNumber"=ANY($1::text[]) AND e.active AND e.role IN ('office','manager')`, [[...members.keys()]]);
  if (result.rows.length !== members.size || result.rows.some(r=>r.name!==members.get(r.phone))) throw Error("Employee names or active office permissions differ from the workbook");
  const ids = result.rows.map(r=>r.user_id);
  if (apply) await client.query(`UPDATE employees SET office_intake_member=(user_id=ANY($1::text[]))
      WHERE office_intake_member IS DISTINCT FROM (user_id=ANY($1::text[]))`, [ids]);
  await client.query("COMMIT");
  console.log(apply ? "Configured four intake members." : "Verified four matching intake members.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally { await client.end(); }
