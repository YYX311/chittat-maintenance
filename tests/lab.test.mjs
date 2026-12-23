import test from "node:test";
import assert from "node:assert/strict";
import { observe, stats, summarize, digest } from "../lib/v1/lab-data.ts";
import { matrix, bundle } from "../lib/v1/lab-export.ts";
import JSZip from "jszip";
const sent = "2026-01-01T03:00:00.000Z";
const row = {
  consent: true,
  reviewed_consent: true,
  sent,
  review_minutes: 5,
  result: "confirm",
  actor_user_id: "private-1",
  reviewer: "private-2",
};
const node = { id: "A", seq: 4, items: 1, flags: 1, triggered: true, at: sent };
const log = (name) => ({ name, node: "A", at: sent, step: null, field: null });
test("first eligible node and first response only, distinguish missing from no exposure", () => {
  const { rows } = observe([
    {
      ...row,
      nodes: [{ ...node, id: "B", flags: 0 }, node],
      logs: [log("check.shown"), log("check.go_field"), log("check.confirmed")],
    },
    { ...row, nodes: [node] },
    { ...row, nodes: [{ ...node, flags: 0, triggered: false }] },
    row,
  ]);
  assert.deepEqual(
    rows.map((r) => r.promptShown),
    [true, null, false, null],
  );
  assert.equal(rows[0].promptResponse, "go_field");
  assert.equal(rows[0].promptLatencyMs, 0);
  assert.equal(rows[1].promptLatencyMs, null);
  assert.equal(rows[3].itemCount, null);
  assert.equal(JSON.stringify(rows).includes("private"), false);
});
test("sample conservation, exclusions, no artificial zero, all return and all pass", () => {
  const { flow, rows } = observe(
    ["repeat", "withdrawn", "pending", "carryover", "test", "return"].map(
      (result) => ({ ...row, result }),
    ),
  );
  assert.equal(flow.submitted, 6);
  assert.equal(flow.reviewed, 1);
  assert.equal(summarize(rows).groups[0].returned.mean, 1);
  assert.equal(summarize(observe([row]).rows).groups[0].returned.mean, 0);
  assert.equal(stats([null]).mean, null);
  assert.equal(stats([0, null, 4]).median, 2);
  assert.equal(stats([1, 2, 3, 4]).q1, 1.75);
});
test("single strategy, incomplete or invalid matrix and failed overlap", () => {
  const rows = observe([
    { ...row, nodes: [node], logs: [log("check.shown")] },
    { ...row, nodes: [{ ...node, seq: 2, triggered: false }] },
  ]).rows;
  const sample = { summary: summarize(rows) },
    opt = { name: "ReturnRate", weight: 1, direction: "cost" };
  assert.deepEqual(sample.summary.overlap, [0, 0]);
  assert.throws(() => matrix(sample, [opt]));
  assert.equal(
    matrix(sample, [opt, { ...opt, name: "ReviewMinutes" }]).length,
    5,
  );
  for (const opts of [
    [opt, opt],
    [{ ...opt, weight: -1 }],
    [{ ...opt, weight: 0 }],
    [{ ...opt, name: "MentalEffort" }],
  ])
    assert.throws(() => matrix(sample, opts));
  assert.throws(() => matrix({ summary: summarize(rows.slice(1)) }, [opt]));
});
test("archive checksums and row privacy", async () => {
  const info = observe([row]);
  const sample = {
    ...info,
    summary: summarize(info.rows),
    protocol: { version: 1 },
  };
  const raw = JSON.stringify(sample);
  const zip = await JSZip.loadAsync(
    await bundle(sample, raw, await digest(raw), "id"),
  );
  const get = (name) => zip.file("Research_Export/" + name).async("string");
  for (const line of (await get("checksums.sha256")).split("\n")) {
    const [sha, name] = line.split("  ");
    assert.equal(await digest(await get(name)), sha);
  }
  assert.ok(!(await get("observations.csv")).includes("private"));
});
