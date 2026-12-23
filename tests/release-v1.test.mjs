import test from "node:test";
import assert from "node:assert/strict";
import { releaseConfig } from "../scripts/release-v1.mjs";
const sha = "a".repeat(40);
const env = {
  BETTER_AUTH_URL: "https://stage.internal.hk",
  STAGING_DOMAIN: "stage.internal.hk",
  PRODUCTION_DOMAIN: "prod.internal.hk",
  PRODUCTION_HYPERDRIVE_ID: "d".repeat(32),
  PRODUCTION_PRIVATE_BUCKET: "lab-production",
  STAGING_HYPERDRIVE_ID: "b".repeat(32),
  STAGING_PRIVATE_BUCKET: "lab-staging",
  BETTER_AUTH_SECRET: "z".repeat(35),
  RESEARCH_PSEUDONYM_SECRET: "b".repeat(35),
  RESEARCH_ADMIN_PHONE: "+85291234567",
  VAPID_SUBJECT: "mailto:dev@staff.invalid",
  VAPID_PRIVATE_KEY: "c".repeat(43),
  VAPID_PUBLIC_KEY: "B" + "d".repeat(86),
  COMPANY_NAME_HK: "x",
  COMPANY_NAME_EN: "x",
  COMPANY_ADDRESS: "x",
  COMPANY_PHONE: "x",
  COMPANY_PAYMENT_DETAILS: "x",
};
const built = {
  no_bundle: true,
  assets: { directory: "../client" },
  main: "index.js",
  compatibility_flags: ["nodejs_compat"],
  triggers: { crons: ["0 0 * * *"] },
};
test("release preflight defaults to private assets and no collection, no secrets emitted", () => {
  const config = releaseConfig("staging", env, built, sha);
  assert.deepEqual(config.triggers.crons, []);
  assert.equal(config.vars.LAB_COLLECTION_ENABLED, "false");
  assert.equal(config.r2_buckets[0].binding, "PRIVATE_ASSETS");
  assert.ok(!JSON.stringify(config).includes(env.BETTER_AUTH_SECRET));
  const production = releaseConfig(
    "production",
    {
      ...env,
      BETTER_AUTH_URL: "https://prod.internal.hk",
      LAB_CONTACT: "team",
      LAB_RETENTION: "90 days",
      LAB_COLLECTION_ENABLED: "true",
      LAB_RELEASE_APPROVED: sha,
    },
    built,
    sha,
  );
  assert.equal(production.vars.LAB_COLLECTION_ENABLED, "true");
  assert.deepEqual(production.triggers, built.triggers);
});
test("release blocks placeholders, shared bindings, bad secrets and unapproved collection", () => {
  for (const patch of [
    { STAGING_HYPERDRIVE_ID: "0".repeat(32) },
    { PRODUCTION_PRIVATE_BUCKET: env.STAGING_PRIVATE_BUCKET },
    { LAB_COLLECTION_ENABLED: "true" },
    { RESEARCH_ADMIN_PHONE: "" },
    { LAB_SURVEY_RATE: "-1" },
    { BETTER_AUTH_URL: "http://stage.internal.hk" },
  ])
    assert.throws(() =>
      releaseConfig("staging", { ...env, ...patch }, built, sha),
    );
});
