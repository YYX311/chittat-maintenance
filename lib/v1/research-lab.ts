import type { SamplingReport, SampleRow } from "./research-sampling";

export function simulation(): SamplingReport {
  // Fixed fixture, never persisted or submitted to the sampling API.
  const rows = Array.from(
    { length: 22 },
    (_, i): SampleRow => ({
      workerCluster: (i % 6) + 1,
      result: [1, 5, 6, 12, 19].includes(i) ? "return" : "confirm",
      reviewMinutes: 8 + ((i * 13) % 70),
      group: i % 8 === 0 ? null : i % 2 ? "check" : "control",
      effort: i % 5 === 0 ? null : 2 + ((i * 5) % 7),
      fatigue: i % 4 === 0 ? null : 1 + ((i * 3) % 7),
      activeMs: i % 6 === 0 ? null : 60000 + i * 12000,
      idleMs: i % 6 === 0 ? null : i * 1200,
      hiddenMs: i % 6 === 0 ? null : 0,
    }),
  );
  return {
    rule: "first-review-v1",
    startedAt: "2026-01-01T00:00:00Z",
    cutoff: "2026-01-08T00:00:00Z",
    submitted: 30,
    test: 2,
    repeat: 2,
    carryover: 1,
    withdrawn: 1,
    pending: 2,
    rows,
  };
}

function describe(values: (number | null)[]) {
  const valid = values.filter((v) => v !== null).sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);
  return {
    missing: values.length - valid.length,
    n: valid.length,
    median: !valid.length
      ? null
      : valid.length % 2
        ? valid[mid]
        : (valid[mid - 1] + valid[mid]) / 2,
  };
}

function outcome(rows: SampleRow[]) {
  const returned = rows.filter((r) => r.result === "return").length;
  return {
    n: rows.length,
    returned,
    rate: rows.length ? returned / rows.length : null,
  };
}

export function summarize(report: SamplingReport) {
  const { submitted, test, repeat, carryover, withdrawn, pending, rows } =
    report;
  const excluded = test + repeat + carryover + withdrawn;
  const metrics = [
    "effort",
    "fatigue",
    "activeMs",
    "idleMs",
    "hiddenMs",
    "reviewMinutes",
  ] as const;
  const measures = Object.fromEntries(
    metrics.map((key) => [key, describe(rows.map((r) => r[key]))]),
  );
  return {
    flow: {
      submitted,
      test,
      repeat,
      carryover,
      withdrawn,
      excluded,
      pending,
      reviewed: rows.length,
    },
    balanced: submitted === excluded + pending + rows.length,
    workers: new Set(rows.map((r) => r.workerCluster)).size,
    overall: outcome(rows),
    measures,
    groups: (["check", "control", null] as const).map((group) => ({
      group,
      ...outcome(rows.filter((r) => r.group === group)),
    })),
  };
}
