// Local preflight only. Never deploys, connects to a database or writes secret values.
import { readFile, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { environmentIssues } from "../lib/env-check.ts";

export function releaseConfig(stage, env, built, sha) {
  if (!["staging", "production"].includes(stage))
    throw Error("Expected staging or production");
  if (
    !/^[a-f0-9]{40}$/.test(sha) ||
    !built.no_bundle ||
    built.main !== "index.js" ||
    built.assets?.directory !== "../client" ||
    !built.compatibility_flags?.includes("nodejs_compat")
  )
    throw Error("Build the Vinext Worker before release");
  const prefix = stage.toUpperCase() + "_";
  function binding(name, pattern) {
    const value = env[prefix + name];
    const other =
      env[(stage === "staging" ? "PRODUCTION_" : "STAGING_") + name];
    if (
      [value, other].some((v) => !v || !pattern.test(v) || /^0+$/.test(v)) ||
      value === other
    )
      throw Error("Missing, invalid or shared binding: " + prefix + name);
    return value;
  }
  const id = binding("HYPERDRIVE_ID", /^[0-9a-f]{32}$/);
  const bucket_name = binding(
    "PRIVATE_BUCKET",
    /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
  );
  const domain = binding(
    "DOMAIN",
    /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/,
  );
  if (env.BETTER_AUTH_URL !== "https://" + domain)
    throw Error("BETTER_AUTH_URL must match the selected HTTPS origin");
  const issues = environmentIssues(
    { ...env, NODE_ENV: "production", OBJECT_STORAGE_MODE: "r2" },
    { hyperdrive: { connectionString: "postgres://binding" }, r2: {} },
  );
  if (issues.length)
    throw Error("Missing or invalid server values: " + issues.join(", "));
  if (env.BETTER_AUTH_SECRET === env.RESEARCH_PSEUDONYM_SECRET)
    throw Error("Use independent auth and pseudonym secrets");
  const collection = env.LAB_COLLECTION_ENABLED === "true";
  if (
    collection &&
    (!env.LAB_CONTACT?.trim() ||
      !env.LAB_RETENTION?.trim() ||
      env.LAB_RELEASE_APPROVED !== sha)
  )
    throw Error(
      "Collection needs notice details and approval for this exact build",
    );
  const rate = env.LAB_SURVEY_RATE || "0.4",
    scope = env.LAB_STAGE || "pilot";
  if (
    !["pilot", "formal"].includes(scope) ||
    !rate.trim() ||
    !(Number(rate) >= 0 && Number(rate) <= 1)
  )
    throw Error("Invalid lab scope or survey rate");
  const name = "chittat-maintenance-" + stage;
  return {
    ...built,
    name,
    topLevelName: name,
    definedEnvironments: [],
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: domain, custom_domain: true }],
    hyperdrive: [{ binding: "HYPERDRIVE", id }],
    r2_buckets: [{ binding: "PRIVATE_ASSETS", bucket_name }],
    triggers: stage === "production" ? built.triggers : { crons: [] },
    vars: {
      CLOUDFLARE_WORKER: "1",
      DATABASE_POOL_MAX: "1",
      ROSTER_ONLY: "1",
      OBJECT_STORAGE_MODE: "r2",
      BETTER_AUTH_URL: env.BETTER_AUTH_URL,
      APP_GIT_SHA: sha,
      LAB_BUILD_ID: sha,
      RESEARCH_PHASE: "adaptive",
      LAB_ENABLED: String(env.LAB_ENABLED !== "false"),
      LAB_MCDA_ENABLED: String(env.LAB_MCDA_ENABLED !== "false"),
      LAB_COLLECTION_ENABLED: String(collection),
      LAB_SURVEY_RATE: rate,
      LAB_STAGE: scope,
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const stage = process.argv[2];
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const base = "dist/server/";
  await Promise.all([access(base + "index.js"), access("dist/client")]);
  const built = JSON.parse(await readFile(base + "wrangler.json", "utf8"));
  const config = releaseConfig(stage, process.env, built, sha);
  const target = base + "wrangler." + stage + ".json";
  await writeFile(target, JSON.stringify(config, null, 2) + "\n", {
    mode: 0o600,
  });
  console.log(
    "Generated",
    target,
    sha,
    "collection",
    config.vars.LAB_COLLECTION_ENABLED,
    "(offline checks only)",
  );
}
