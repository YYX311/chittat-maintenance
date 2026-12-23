// Exercise actual Request handlers against a new in-memory database only.
// No URL argument, migrations against external databases, or cloud requests.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { hashPassword } from "better-auth/crypto";
import { completeFields, completeItem } from "../tests/complete-fixture.mjs";

const mode = process.argv.slice(2).join(" ");
if (!["", "--full"].includes(mode))
  throw Error("Use --full for a 30 minute run, or omit for smoke");
const db = new PGlite(),
  port = 5589;
const base = "http://localhost:3000",
  admin = "+85293456789";
const socket = new PGLiteSocketServer({
  db,
  host: "127.0.0.1",
  port,
  maxConnections: 1,
});
const password = randomUUID(),
  hash = await hashPassword(password);
await db.waitReady;
for (const name of (await readdir("migrations"))
  .filter((n) => n.endsWith(".sql"))
  .sort())
  await db.exec(await readFile("migrations/" + name, "utf8"));
const users = [];
for (let i = 0; i < 26; i++) {
  const id = randomUUID(),
    role = i < 20 ? "worker" : i < 25 ? "office" : "manager",
    phone = i === 25 ? admin : "+852911100" + String(i).padStart(2, "0");
  users.push({ id, role, phone });
  await db.query(
    'INSERT INTO "user" (id,name,email,"phoneNumber") VALUES ($1,$2,$3,$4)',
    [id, "Load" + i, id + "@staff.invalid", phone],
  );
  await db.query(
    'INSERT INTO account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,\'credential\',$2,$3,now())',
    [randomUUID(), id, hash],
  );
  await db.query(
    "INSERT INTO employees (user_id,staff_code,role,office_intake_member) VALUES ($1,$2,$3,$4)",
    [id, "LOAD" + i, role, role === "office"],
  );
}
users.push(users.at(-1)); // A separate session for the same sole authorized administrator.
await socket.start();
Object.assign(process.env, {
  DATABASE_URL:
    "postgresql://postgres:postgres@127.0.0.1:" + port + "/postgres",
  DATABASE_POOL_MAX: "1",
  PGSSLMODE: "disable",
  LAB_ENABLED: "true",
  LAB_COLLECTION_ENABLED: "false",
  RESEARCH_ADMIN_PHONE: admin,
  ROSTER_ONLY: "0",
  BETTER_AUTH_URL: base,
  BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
  OBJECT_STORAGE_MODE: "local",
  RESEARCH_PSEUDONYM_SECRET: randomUUID(),
  RESEARCH_AI_ENABLED: "0",
  CLOUDFLARE_WORKER: "0",
});
const times = { read: [], submit: [], lab: [], create: [] },
  created = new Map();
try {
  const { auth } = await import("../lib/auth.ts");
  const { POST: create } = await import("../app/api/cases/route.ts");
  const { POST: action } = await import(
    "../app/api/cases/[id]/actions/route.ts"
  );
  const { GET: workspace } = await import("../app/api/v1/workspace/route.ts");
  const { GET: research } = await import(
    "../app/api/v1/research/lab/[...path]/route.ts"
  );
  const sessions = [];
  for (const user of users) {
    const response = await auth.handler(
      new Request(base + "/api/auth/sign-in/phone-number", {
        method: "POST",
        headers: { Origin: base, "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: user.phone, password }),
      }),
    );
    const token = response.headers.get("set-auth-token");
    assert.ok(token, "Isolated login failed, HTTP " + response.status);
    sessions.push({ ...user, token });
  }
  const stop = Date.now() + (mode ? 30 * 60000 : 0);
  async function exercise({ id, role, token }) {
    async function run(key, fn, path, body, caseId) {
      const req = new Request(base + path, {
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        headers: {
          Authorization: "Bearer " + token,
          Origin: base,
          "Content-Type": "application/json",
        },
      });
      const start = performance.now();
      const response = await fn(req, {
        params: Promise.resolve({ id: caseId }),
      });
      assert.ok(response.ok, key + " failed, HTTP " + response.status);
      const data = await response.json();
      times[key].push(performance.now() - start);
      return data;
    }
    do {
      if (role === "manager")
        await run("lab", research, "/api/v1/research/lab/health");
      else {
        const data = await run("read", workspace, "/api/v1/workspace");
        if (role === "worker") {
          for (const row of data.cases)
            assert.equal(created.get(row.id), id, "Cross-account visibility");
          const item = await run("create", create, "/api/cases", {
            ...completeFields,
            customer: "[TEST] load",
            address: "Test",
            items: [{ ...completeItem, id: "load", preset: 0, qty: 1 }],
          });
          assert.ok(item.id && !created.has(item.id));
          created.set(item.id, id);
          await run(
            "submit",
            action,
            "/api/cases/" + item.id + "/actions",
            { action: "submit", serverVersion: item.serverVersion },
            item.id,
          );
        }
      }
      if (mode)
        await delay(
          Math.max(
            0,
            Math.min(role === "worker" ? 30000 : 10000, stop - Date.now()),
          ),
        );
    } while (Date.now() < stop);
  }
  const results = await Promise.allSettled(sessions.map(exercise));
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
  const submitted = await db.query(
    "SELECT case_id,actor_user_id FROM audit_events WHERE action='submit'",
  );
  assert.equal(submitted.rows.length, created.size);
  for (const row of submitted.rows) {
    assert.equal(created.get(row.case_id), row.actor_user_id);
    created.delete(row.case_id);
  }
  const latency = Object.fromEntries(
    Object.entries(times).map(([name, values]) => {
      values.sort((a, b) => a - b);
      return [
        name,
        {
          samples: values.length,
          p95ms: Math.ceil(values[Math.ceil(values.length * 0.95) - 1]),
        },
      ];
    }),
  );
  console.log(
    JSON.stringify(
      {
        environment: "isolated PGlite, direct handlers",
        mode: mode || "smoke",
        workers: 20,
        office: 5,
        adminSessions: 2,
        latency,
      },
      null,
      2,
    ),
  );
  if (mode)
    assert.ok(
      latency.read.p95ms < 1500 &&
        latency.submit.p95ms < 3000 &&
        latency.lab.p95ms < 3000,
      "Exceeded isolated latency target",
    );
} finally {
  await globalThis.maintenancePool?.end();
  await socket.stop();
  await db.close();
}
