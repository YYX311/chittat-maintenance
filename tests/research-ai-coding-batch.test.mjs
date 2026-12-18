import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { runResearchAiCodingBatchV1, validateResearchAiCoding } from "../lib/v1/research-ai-coding-batch.ts";
import { listHandoverCodingSamplesV1, submitHandoverCodingV1 } from "../lib/v1/research-events-service.ts";

const evidence = "photos\nmissingPhoto";
const response = { theme: "missing", reasonCode: "missingPhoto", quote: "photos" };

test("research coding output requires an allowed theme, reason for its kind, and a verbatim nonempty quote", () => {
  assert.deepEqual(validateResearchAiCoding(JSON.stringify(response), evidence, "returnItem"), {
    aiTheme: "missing", aiReasonCode: "missingPhoto", aiEvidenceQuote: "photos",
  });
  for (const invalid of [
    { theme: "fault" }, { reasonCode: "typoCleanup" }, { quote: "Photos" }, { quote: " " }, { quote: "invented" },
  ]) assert.equal(validateResearchAiCoding(JSON.stringify({ ...response, ...invalid }), evidence, "returnItem"), null);
  assert.equal(validateResearchAiCoding("not JSON", evidence, "returnItem"), null);
});

test("scheduled batch is bounded, sequential, private and idempotent, and preserves the independent human side", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const migrations = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"));
  }
  await db.exec(`
    INSERT INTO "user" (id,name,email) VALUES ('human','Fixture','fixture@example.test');
    INSERT INTO employees (user_id,staff_code,role) VALUES ('human','fixture','manager');
    INSERT INTO cases (id,owner_user_id,source,status,data) VALUES
      ('case-1','human','worker','needsInfo','{}'),
      ('test-case','human','worker','needsInfo','{"isTest":true}');
    INSERT INTO case_feedback_items (id,case_id,submission_round,field_key,reason_code,instruction,created_by,created_at)
      SELECT 'item-' || lpad(n::text,2,'0'), 'case-1', 1, 'photos', 'missingPhoto',
        'Fixture confidential address and name', 'human', '2026-12-01T00:00Z'::timestamptz + n * interval '1 second'
      FROM generate_series(1, 22) n;
    INSERT INTO case_feedback_items (id,case_id,submission_round,field_key,reason_code,instruction,created_by)
      VALUES ('skip','test-case',1,'photos','missingPhoto','Do not analyze fixture','human');
    INSERT INTO research_double_codings (target_id,target_kind,human_theme,human_reason_code,ai_theme,ai_reason_code,ai_evidence_quote,ai_quote_verified,coded_by)
      VALUES ('item-01','returnItem','coordination','other','unknown','other','old citation',true,'human');
  `);
  let requests = 0;
  let active = 0;
  let maxActive = 0;
  const result = await runResearchAiCodingBatchV1(db, async (source, reasons) => {
    ++active;
    maxActive = Math.max(active, maxActive);
    ++requests;
    assert.equal(source, evidence);
    assert.ok(reasons.includes("missingPhoto"));
    await Promise.resolve();
    --active;
    if (requests === 2) throw new Error("fixture provider down");
    if (requests === 3) return JSON.stringify({ ...response, quote: "unstored citation" });
    return JSON.stringify(response);
  });
  assert.deepEqual(result, { selected: 20, saved: 20, workersAi: 18, baseline: 2 });
  assert.equal(maxActive, 1);
  const paired = (await db.query("SELECT * FROM research_double_codings WHERE target_id = 'item-01'")).rows[0];
  assert.equal(paired.human_theme, "coordination");
  assert.equal(paired.ai_provenance, "workers-ai");
  assert.equal(paired.ai_quote_verified, null);
  assert.deepEqual(await runResearchAiCodingBatchV1(db), { selected: 2, saved: 2, workersAi: 0, baseline: 2 });
  assert.deepEqual(await runResearchAiCodingBatchV1(db), { selected: 0, saved: 0, workersAi: 0, baseline: 0 });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM research_ai_coding_results")).rows[0].n, 22);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM research_double_codings")).rows[0].n, 1);

  const phone = "+85290000000";
  const staff = { userId: "human", role: "manager", phone };
  const options = { researchAdminPhone: phone };
  const { samples } = await listHandoverCodingSamplesV1(db, staff, options);
  const independent = samples.find(item => item.targetId === "item-04");
  assert.equal(independent.sourceKind,"workers-ai");
  assert.equal(independent.humanTheme, null);
  assert.equal(independent.aiEvidenceQuote, "photos");
  await submitHandoverCodingV1(db, staff, {
    targetId: "item-04", targetKind: "returnItem", humanTheme: "other", humanReasonCode: "other", aiQuoteVerified: false,
  }, options);
  const combined = (await db.query("SELECT * FROM research_double_codings WHERE target_id = 'item-04'")).rows[0];
  assert.equal(combined.human_theme, "other");
  assert.equal(combined.ai_provenance, "workers-ai");
  assert.equal(combined.ai_evidence_quote, "photos");
});
