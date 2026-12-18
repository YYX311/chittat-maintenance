import { platformBindings, type PlatformBindings } from "./platform-bindings";

type RuntimeEnvironment = Record<string, string | undefined>;
const companyKeys = ["COMPANY_NAME_HK", "COMPANY_NAME_EN", "COMPANY_ADDRESS", "COMPANY_PHONE", "COMPANY_PAYMENT_DETAILS"];
const warnedConfigurations = new Set<string>();

function validUrl(value: string | undefined, protocols: string[]): boolean {
  try { return Boolean(value && protocols.includes(new URL(value).protocol)); }
  catch { return false; }
}

function strongSecret(value: string | undefined): boolean {
  return Boolean(value && value.trim().length >= 32 && !/replace|change-me|^dev-/i.test(value));
}

export function s3Configuration(env: RuntimeEnvironment) {
  return {
    endpoint: env.S3_ENDPOINT,
    accessKeyId: env.S3_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY,
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
  };
}

export function vapidConfigured(env: RuntimeEnvironment): boolean {
  return /^B[A-Za-z0-9_-]{86}$/.test(env.VAPID_PUBLIC_KEY?.trim() || "") &&
    /^[A-Za-z0-9_-]{43}$/.test(env.VAPID_PRIVATE_KEY?.trim() || "") &&
    validUrl(env.VAPID_SUBJECT, ["mailto:", "https:"]);
}

export function environmentIssues(env: RuntimeEnvironment, bindings: PlatformBindings): string[] {
  const missing: string[] = [];
  if (!validUrl(bindings.hyperdrive?.connectionString || env.DATABASE_URL, ["postgres:", "postgresql:"])) missing.push("DATABASE_URL/HYPERDRIVE");
  if (!validUrl(env.BETTER_AUTH_URL, env.NODE_ENV === "production" ? ["https:"] : ["http:", "https:"])) missing.push("BETTER_AUTH_URL");
  if (!strongSecret(env.BETTER_AUTH_SECRET)) missing.push("BETTER_AUTH_SECRET");
  if (!/^\+852\d{8}$/.test(env.RESEARCH_ADMIN_PHONE?.trim() || "")) missing.push("RESEARCH_ADMIN_PHONE");
  if (!strongSecret(env.RESEARCH_PSEUDONYM_SECRET)) missing.push("RESEARCH_PSEUDONYM_SECRET");
  if (!vapidConfigured(env)) {
    if (!/^B[A-Za-z0-9_-]{86}$/.test(env.VAPID_PUBLIC_KEY?.trim() || "")) missing.push("VAPID_PUBLIC_KEY");
    if (!/^[A-Za-z0-9_-]{43}$/.test(env.VAPID_PRIVATE_KEY?.trim() || "")) missing.push("VAPID_PRIVATE_KEY");
    if (!validUrl(env.VAPID_SUBJECT, ["mailto:", "https:"])) missing.push("VAPID_SUBJECT");
  }

  const mode = env.OBJECT_STORAGE_MODE || (env.NODE_ENV === "production" ? "s3" : "local");
  if (mode === "r2") {
    if (!bindings.r2) missing.push("PRIVATE_ASSETS");
  } else if (mode === "s3") {
    const s3 = s3Configuration(env);
    if (!validUrl(s3.endpoint, ["https:"])) missing.push("S3_ENDPOINT");
    if (!s3.accessKeyId) missing.push("S3_ACCESS_KEY_ID/AWS_ACCESS_KEY_ID");
    if (!s3.secretAccessKey) missing.push("S3_SECRET_ACCESS_KEY/AWS_SECRET_ACCESS_KEY");
    if (!s3.bucket) missing.push("S3_BUCKET");
    if (!s3.region) missing.push("S3_REGION");
  } else if (mode !== "local" || env.NODE_ENV === "production") {
    missing.push("OBJECT_STORAGE_MODE");
  }
  for (const key of companyKeys) if (!env[key]?.trim()) missing.push(key);
  return missing;
}

export function checkRuntimeEnvironment(env: RuntimeEnvironment = process.env, bindings = platformBindings()): boolean {
  const issues = environmentIssues(env, bindings);
  const key = issues.join(", ");
  if (key && !warnedConfigurations.has(key)) {
    warnedConfigurations.add(key);
    console.warn("[maintenance] Runtime configuration missing or invalid: " + key);
  }
  return env.NODE_ENV !== "production" || issues.length === 0;
}
