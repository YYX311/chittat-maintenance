import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { checkRuntimeEnvironment, environmentIssues } from "../lib/env-check.ts";
import { healthzResponse } from "../lib/healthz.ts";
import { r2ObjectStore } from "../lib/object-storage.ts";

const pushKeys = JSON.parse(execFileSync(process.execPath, ["scripts/gen-vapid.mjs", "mailto:push@example.test"], { encoding: "utf8" }));
const production = {
  NODE_ENV: "production", DATABASE_URL: "postgresql://example@db.example.test/database",
  BETTER_AUTH_URL: "https://app.example.test", BETTER_AUTH_SECRET: "a".repeat(32),
  RESEARCH_PSEUDONYM_SECRET: "b".repeat(32), RESEARCH_ADMIN_PHONE: "+85290000000",
  OBJECT_STORAGE_MODE: "s3", S3_ENDPOINT: "https://storage.example.test",
  S3_BUCKET: "fixture-assets", S3_REGION: "auto", AWS_ACCESS_KEY_ID: "fixture-id", AWS_SECRET_ACCESS_KEY: "fixture-key",
  COMPANY_NAME_HK: "驗收", COMPANY_NAME_EN: "Acceptance", COMPANY_ADDRESS: "Fixture site",
  COMPANY_PHONE: "90000000", COMPANY_PAYMENT_DETAILS: "Fixture payment",
  APP_GIT_SHA: "1234abcdef", ...pushKeys,
};

test("runtime checks support production S3, Cloudflare Hyperdrive and R2, and warn only in development", (t) => {
  assert.deepEqual(environmentIssues(production, {}), []);
  const bucket = {};
  const bindings = { hyperdrive: { connectionString: production.DATABASE_URL }, r2: bucket };
  const cloud = { ...production, DATABASE_URL: undefined, OBJECT_STORAGE_MODE: "r2", S3_BUCKET: undefined };
  assert.deepEqual(environmentIssues(cloud, bindings), []);
  assert.deepEqual(environmentIssues(cloud, { hyperdrive: bindings.hyperdrive }), ["PRIVATE_ASSETS"]);
  const warnings = t.mock.method(console, "warn", () => {});
  const broken = { ...production, RESEARCH_ADMIN_PHONE: "secret-invalid-value", VAPID_SUBJECT: "invalid" };
  assert.equal(checkRuntimeEnvironment(broken, {}), false);
  assert.equal(checkRuntimeEnvironment({ ...broken, NODE_ENV: "development" }, {}), true);
  assert.equal(warnings.mock.callCount(), 1);
  assert.match(warnings.mock.calls[0].arguments[0], /RESEARCH_ADMIN_PHONE, VAPID_SUBJECT/);
  assert.doesNotMatch(warnings.mock.calls[0].arguments[0], /secret-invalid-value/);
});

test("healthz reports binding and database status without returning any configuration values", async () => {
  const db = { query: async sql => { assert.equal(sql, "SELECT 1"); return { rows: [] }; } };
  const result = await healthzResponse(db, production, {});
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await result.json(), { ok: true, db: true, r2: false, vapid: true, ai: false, version: "1234abcdef" });
  const broken = await healthzResponse({ query: async () => { throw new Error(production.DATABASE_URL); } },
    { ...production, APP_GIT_SHA: production.BETTER_AUTH_SECRET + "sensitive", VAPID_PRIVATE_KEY: "" }, { r2: {}, ai: { run() {} } });
  assert.equal(broken.status, 503);
  assert.deepEqual(await broken.json(), { ok: false, db: false, r2: true, vapid: false, ai: true, version: "unknown" });
});

test("native R2 keeps case objects private, rejects unsafe keys, and does not overwrite an object", async () => {
  const stored = new Map();
  const bucket = {
    async put(key, value, options) {
      assert.equal(options.onlyIf.etagDoesNotMatch, "*");
      assert.equal(options.httpMetadata.contentType, "image/png");
      if (stored.has(key)) return null;
      stored.set(key, value);
      return {};
    },
    async get(key) { return stored.has(key) ? { arrayBuffer: async () => stored.get(key) } : null; },
    async delete(key) { stored.delete(key); },
  };
  const key = `cases/${crypto.randomUUID()}/${crypto.randomUUID()}`;
  const store = r2ObjectStore(bucket);
  await assert.rejects(store.put("../fixture", new Uint8Array(), "image/png"), /invalid-object-key/);
  await store.put(key, new Uint8Array([1, 2]), "image/png");
  await assert.rejects(store.put(key, new Uint8Array([3]), "image/png"), /asset-already-exists/);
  assert.deepEqual(await store.get(key), new Uint8Array([1, 2]));
  await store.remove(key);
  await assert.rejects(store.get(key), /asset-missing/);
});
