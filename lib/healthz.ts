import type { Queryable } from "./case-service";
import { environmentIssues, vapidConfigured } from "./env-check";
import { platformBindings, type PlatformBindings } from "./platform-bindings";

export async function healthzResponse(
  client: Queryable,
  env = process.env,
  bindings: PlatformBindings = platformBindings(),
): Promise<Response> {
  let db = false;
  if (env.DATABASE_URL || bindings.hyperdrive) {
    try {
      await client.query("SELECT 1");
      db = true;
    } catch { /* Return only a status, never connection details. */ }
  }
  const r2 = Boolean(bindings.r2);
  const vapid = vapidConfigured(env);
  const ai = typeof bindings.ai?.run === "function";
  const version = /^[a-f0-9]{7,40}$/i.test(env.APP_GIT_SHA || "") ? env.APP_GIT_SHA : "unknown";
  const ok = db && environmentIssues(env, bindings).length === 0;
  return Response.json({ ok, db, r2, vapid, ai, version }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
