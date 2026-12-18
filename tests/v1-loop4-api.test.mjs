import { grantFixtureOffice } from './office-intake-fixture.mjs';
import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { completeFields, completeItem } from "./complete-fixture.mjs";
import { saveCase } from "../lib/case-service.ts";
import { submitCaseV1 } from "../lib/v1/return-submit-service.ts";
import {
  parseCreateCaseBodyV1,
  parseSubmitCaseBodyV1,
  parseWorkspaceQueryV1,
} from "../lib/v1/schemas.ts";
import {
  createCaseV1,
  getCaseDetailV1,
  getWorkspaceV1,
} from "../lib/v1/workspace-service.ts";

const FORBIDDEN_SLA_PATTERNS = [
  /^sla/i,
  /overdue$/i,
  /businessWaitingMinutes/i,
  /slaLimitMinutes/i,
  /slaStatus/i,
  /slaOnly/i,
];

function assertNoSnakeCaseOrSlaKeys(value, path = "$") {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoSnakeCaseOrSlaKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (!value || typeof value !== "object") return;

  for (const [key, child] of Object.entries(value)) {
    assert.ok(!key.includes("_"), `Forbidden snake_case key "${key}" at ${path}.${key}`);
    for (const pattern of FORBIDDEN_SLA_PATTERNS) {
      assert.ok(!pattern.test(key), `Forbidden SLA key "${key}" at ${path}.${key}`);
    }
    assertNoSnakeCaseOrSlaKeys(child, `${path}.${key}`);
  }
}

async function makeDb({ maxMigration = null } = {}) {
  const db = new PGlite();
  const migrationDir = new URL("../migrations/", import.meta.url);
  const files = (await readdir(migrationDir))
    .filter((name) => name.endsWith(".sql") && (!maxMigration || name.slice(0, 3) <= maxMigration))
    .sort();
  for (const name of files) {
    await db.exec(await readFile(new URL(name, migrationDir), "utf8"));
  }
  return db;
}

async function seedStaff(db, id, name, email, staffCode, role) {
  await db.query(
    `INSERT INTO "user"(id, name, email, "emailVerified") VALUES ($1, $2, $3, true)`,
    [id, name, email],
  );
  await db.query(
    `INSERT INTO employees(user_id, staff_code, role, active) VALUES ($1, $2, $3, true)`,
    [id, staffCode, role],
  );
  await grantFixtureOffice(db, id, role);
  return { userId: id, name, email, staffCode, role, canWork: true };
}

test("Loop 4 migration 025 creates price_catalog (15 rows), case_signatures, case_quote_approvals, assets.asset_kind, and NO Loop 5-8 or SLA tables", async () => {
  const db = await makeDb({ maxMigration: "025" });
  const office = await seedStaff(db, "u-o1", "陳美玲", "o1@chittat.hk", "O01", "office");

  const tablesRes = await db.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  const tableNames = new Set(tablesRes.rows.map((r) => r.table_name));

  assert.ok(tableNames.has("price_catalog"));
  assert.ok(tableNames.has("case_signatures"));
  assert.ok(tableNames.has("case_quote_approvals"));

  // Forbidden Loop 5-8 and SLA tables must NOT exist
  for (const forbidden of [
    "sla_policies",
    "idempotency_records",
    "push_subscriptions",
    "staff_notifications",
    "domain_events_outbox",
    "analytics_snapshots",
    "shadow_risk_predictions",
  ]) {
    assert.ok(!tableNames.has(forbidden), `Forbidden table "${forbidden}" must not exist`);
  }

  const assetColRes = await db.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'assets' AND column_name = 'asset_kind'`,
  );
  assert.equal(assetColRes.rows.length, 1);

  const catalogRes = await db.query(`SELECT preset FROM price_catalog ORDER BY preset ASC`);
  assert.equal(catalogRes.rows.length, 15);
  assert.deepEqual(
    catalogRes.rows.map((r) => Number(r.preset)),
    Array.from({ length: 15 }, (_, i) => i),
  );

  // Verify GET /api/v1/workspace loads priceCatalog from DB
  const ws = await getWorkspaceV1(db, office, parseWorkspaceQueryV1(new URLSearchParams()));
  assert.equal(ws.priceCatalog.length, 15);
  assert.equal(ws.priceCatalog[0].defaultUnitPrice, "500.00");
  assert.equal(ws.priceCatalog[14].allowWorkerCustomPrice, true);
  assertNoSnakeCaseOrSlaKeys(ws);
  await db.close();
});


test("Legacy signature returns are archived and do not block service-order resubmission", async () => {
  const db = await makeDb();
  try {
    const worker = await seedStaff(db, "u-w1", "陳師傅", "w1@chittat.hk", "W01", "worker");
    const office = await seedStaff(db, "u-o1", "陳美玲", "o1@chittat.hk", "O01", "office");
    const caseId = "3fa85f64-5717-4562-b3fc-2c963f66a4aa";
    const created = await createCaseV1(db, worker, parseCreateCaseBodyV1({ clientId: caseId, date: completeFields.date, customerType: "property" }));
    const saved = await saveCase(db, worker, caseId, {
      serverVersion: created.serverVersion,
      ...completeFields,
      customer: "測試客戶",
      address: "自訂屋苑",
      items: [{ ...completeItem, id: "custom-work", preset: 14, description: "自訂工作", qty: 1, customReferenceUnitPrice: "9000.00", price: 9000 }],
    });
    assert.equal(saved.items[0].price, "");
    assert.equal(saved.items[0].customReferenceUnitPrice, undefined);
    const first = await submitCaseV1(db, worker, caseId, parseSubmitCaseBodyV1({ serverVersion: saved.serverVersion, resolutions: [] }, caseId));
    const oldFeedback = { id: "9fa85f64-5717-4562-b3fc-2c963f66a4aa", field: "customerSignature", resolved: false };
    await db.query(
      "INSERT INTO case_feedback_items (id, case_id, submission_round, field_key, reason_code, instruction, created_by) VALUES ($1, $2, 1, 'customerSignature', 'other', '舊簽名要求', $3)",
      [oldFeedback.id, caseId, office.userId],
    );
    await db.query(
      "UPDATE cases SET status = 'needsInfo', data = data || $2::jsonb WHERE id = $1",
      [caseId, JSON.stringify({ status: "needsInfo", feedback: [oldFeedback], fieldQuote: { signatureStatus: "voidedByEdit", quoteApprovalStatus: "pending" } })],
    );
    const before = await getCaseDetailV1(db, worker, caseId);
    assert.deepEqual(before.feedbackItems, []);
    assert.equal(before.fieldQuote, undefined);
    const second = await submitCaseV1(db, worker, caseId, parseSubmitCaseBodyV1({ serverVersion: first.serverVersion, resolutions: [] }, caseId));
    assert.equal(second.status, "submitted");
    assert.equal(second.submissionRound, 2);
    const archived = await db.query("SELECT field_key FROM case_feedback_items WHERE id = $1", [oldFeedback.id]);
    assert.equal(archived.rows[0].field_key, "customerSignature");
  } finally {
    await db.close();
  }
});
