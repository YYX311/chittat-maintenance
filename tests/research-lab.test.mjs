import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { simulation, summarize } from "../lib/v1/research-lab.ts";
import { researchArchive } from "../lib/v1/research-lab-export.ts";

test("lab counts only reviewed first submissions, preserves missing and zero values", () => {
  const report = simulation();
  const stats = summarize(report);
  assert.equal(stats.balanced, true);
  assert.deepEqual(stats.overall, { n: 22, returned: 5, rate: 5 / 22 });
  assert.equal(stats.flow.excluded, 6);
  assert.equal(stats.flow.pending, 2);
  assert.equal(stats.groups[2].n, 3);
  assert.deepEqual(stats.measures.hiddenMs, { missing: 4, n: 18, median: 0 });
  report.rows = [];
  assert.equal(summarize(report).overall.rate, null);
  assert.equal(summarize(report).measures.effort.median, null);
  assert.equal(summarize(report).balanced, false);
});

test("archive restricts columns and checksums all analytical files", async () => {
  const report = simulation();
  report.rows[0].customer = "sensitive";
  const { hash, bytes } = await researchArchive(report);
  const zip = await JSZip.loadAsync(bytes);
  const csv = await zip.file("observations.csv").async("text");
  assert.equal(csv.trim().split("\n").length, 23);
  assert.equal(csv.split("\n")[1], "1,0,,,,,,,8");
  assert.equal(hash, createHash("sha256").update(csv).digest("hex"));
  const sums = await zip.file("checksums.sha256").async("text");
  for (const [name, file] of Object.entries(zip.files)) {
    const data = await file.async("text");
    assert.ok(!data.includes("sensitive"));
    if (name !== "checksums.sha256")
      assert.ok(
        sums.includes(
          createHash("sha256").update(data).digest("hex") + "  " + name,
        ),
      );
  }
  report.pending++;
  await assert.rejects(researchArchive(report), /Inconsistent/);
});
