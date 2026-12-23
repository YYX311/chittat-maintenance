// Only writes to an isolated directory. Never calls a business API.
import { performance } from "node:perf_hooks";
import { writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { observe, summarize, digest, schema } from "../lib/v1/lab-data.ts";
import { bundle, matrix, excel, csv } from "../lib/v1/lab-export.ts";
const dir = "tmp/lab-simulation/";
await mkdir(dir, { recursive: true });
for (const n of [30, 300, 3000, 30000]) {
  const start = performance.now();
  const input = Array.from({ length: n }, (_, i) => {
    const seq = (i % 7) + 1,
      triggered = seq >= 4,
      shown = triggered && i % 17 !== 0;
    const sent = new Date(Date.UTC(2026, 0, 1, i % 20)).toISOString();
    const logs = [];
    const add = (name, rating) =>
      logs.push({ name, rating, at: sent, node: "n", field: null, step: null });
    if (shown) {
      add("check.shown");
      add("check.confirmed");
    }
    if (i % 3) {
      add("survey.shown");
      add("survey.effort", (i % 8) + 1);
      add("survey.fatigue", (i % 7) + 1);
    }
    return {
      actor_user_id: i % 23,
      reviewer: i % 4,
      consent: true,
      reviewed_consent: true,
      result: i % 5 === 0 ? "return" : "confirm",
      sent,
      nodes: [
        { id: "n", seq, flags: 1, items: (i % 4) + 1, at: sent, triggered },
      ],
      logs,
      active: i % 11 === 0 ? null : 15000 + (i % 914),
    };
  });
  const data = observe(input);
  const sample = {
    schema,
    protocol: { id: "synthetic", stage: "simulation", version: 1 },
    ...data,
    summary: summarize(data.rows),
  };
  assert.equal(sample.summary.groups[0].returned.mean, 0.2);
  assert.equal(data.rows.filter((r) => r.returned).length, n / 5);
  assert.equal(sample.summary.groups[0].effort.missing, n / 3);
  assert.equal(sample.summary.groups[0].activeMs.missing, Math.ceil(n / 11));
  assert.deepEqual(sample.summary.overlap, [0, 0]);
  const calculated = performance.now(),
    payload = JSON.stringify(sample);
  const zip = await bundle(
    sample,
    payload,
    await digest(payload),
    "simulation",
  );
  await writeFile(dir + n + ".zip", zip);
  console.log(
    JSON.stringify({
      n,
      returned: n / 5,
      analysisMs: Math.round(calculated - start),
      archiveMs: Math.round(performance.now() - calculated),
      bytes: zip.length,
    }),
  );
  if (n === 300) {
    const m = matrix(
      sample,
      ["ReturnRate", "MentalEffort", "ActiveTime"].map((name, i) => ({
        name,
        direction: "cost",
        weight: [0.4, 0.3, 0.3][i],
      })),
    );
    await writeFile(dir + "decision.xlsx", await excel(m));
    await writeFile(dir + "decision.csv", csv(m));
  }
}
