import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  calculate,
  sensitivity,
  robustness,
  robustnessBatches,
} from "../lib/v1/mcda.ts";

function decision(rows, weights, directions = weights.map(() => "cost")) {
  return [
    ["Criterion", ...weights.map((_, j) => "C" + j)],
    ["Direction", ...directions],
    ["Weight", ...weights],
    ...rows.map((row, i) => ["Option" + i, ...row]),
  ];
}

const example = decision(
  [
    [1, 0],
    [2, 1],
  ],
  [25, 75],
  ["cost", "benefit"],
);
const identical = decision(
  [
    [0, 2],
    [0, 2],
    [0, 2],
  ],
  [3, 2],
);
const close = (v, expected) =>
  assert.ok(Math.abs(v - expected) <= 1e-9, v + " vs " + expected);

test("MCDA matches independent Python reference on mixed, constant, benefit and cost matrices", () => {
  const matrices = [
    example,
    identical,
    decision(
      [
        [1, 4],
        [4, 2],
        [2, 2],
      ],
      [1, 1],
      ["benefit", "benefit"],
    ),
    decision(
      [
        [2, 1, 1],
        [3, 2, 2],
        [4, 6, 7],
        [7, 2, 4],
      ],
      [999, 1, 1],
    ),
    decision(
      [
        [0, 1.3, 1e15],
        [1, 1.5, 1e15],
        [0.2, 2, 1e15],
      ],
      [0.2, 0.5, 0.3],
    ),
    decision(
      [
        [1, 0, 9, 3],
        [2, 0, 0, 7],
      ],
      [20, 10, 0, 70],
      ["cost", "benefit", "benefit", "benefit"],
    ),
  ];
  const python = spawnSync(
    process.platform === "win32" ? "python" : "python3",
    ["-m", "analysis.mcda"],
    {
      encoding: "utf8",
      input: JSON.stringify(matrices),
    },
  );
  assert.equal(python.status, 0, python.stderr);
  const reference = JSON.parse(python.stdout);
  matrices.forEach((matrix, i) => {
    const { methods, contributions } = calculate(matrix);
    for (const [name, expected] of Object.entries(reference[i])) {
      expected.forEach((value, k) => close(methods[name].scores[k], value));
    }
    assert.deepEqual(methods.cp1.ranks, methods.wsm.ranks);
    contributions.forEach((row, k) =>
      close(
        row.reduce((a, b) => a + b),
        methods.wsm.scores[k],
      ),
    );
  });
});

test("MCDA rejects incomplete or duplicate inputs and removes zero-weight axes before scoring", () => {
  const rejected = [
    example.slice(0, -1),
    [],
    decision(
      [
        [0, 0],
        [1, 1],
      ],
      [0, 1],
    ),
    decision(
      [
        [0, 0],
        [1, 1],
      ],
      [0, 0],
    ),
  ];
  for (const [i, j, x] of [
    [0, 2, "c0"],
    [1, 1, "other"],
    [2, 1, Infinity],
    [2, 1, -1],
    [2, 1, NaN],
    [3, 1, null],
    [3, 1, "1"],
    [4, 0, "Option0"],
  ]) {
    const copy = structuredClone(example);
    copy[i][j] = x;
    rejected.push(copy);
  }
  rejected.push([["Criterion", "ReturnRate", "PassRate"], ...example.slice(1)]);
  for (const matrix of rejected) assert.throws(() => calculate(matrix));
  const result = calculate(
    decision(
      [
        [2, 2, null],
        [1, 3, null],
      ],
      [3, 2, 0],
    ),
  );
  assert.deepEqual(result.criteria, ["C0", "C1"]);
  close(result.weights[0], 0.6);
  close(result.weights[1], 0.4);
});

test("MCDA tied scores use competition ranking; constant columns and all-zero vectors are neutral", () => {
  const { methods, constants, normalized } = calculate(identical);
  assert.deepEqual(constants, ["C0", "C1"]);
  assert.deepEqual(normalized, [
    [1, 1],
    [1, 1],
    [1, 1],
  ]);
  assert.deepEqual(methods.topsis.scores, [0.5, 0.5, 0.5]);
  for (const m of Object.values(methods)) assert.deepEqual(m.ranks, [1, 1, 1]);
  const near = calculate(
    decision(
      [
        [1, 0],
        [1 + 1e-10, 0],
        [2, 1],
      ],
      [1, 1],
    ),
  );
  for (const m of Object.values(near.methods))
    assert.deepEqual(m.ranks, [1, 1, 3]);
});

test("MCDA scans all weights, proportional residuals, exact WSM crossing and reversal", () => {
  const [first, second] = sensitivity(example);
  assert.equal(first.points.length, 101);
  assert.deepEqual(first.crossings, [0.5]);
  assert.deepEqual(second.crossings, [0.5]);
  assert.deepEqual(first.points[0].methods.wsm.ranks, [2, 1]);
  assert.deepEqual(first.points[50].methods.wsm.ranks, [1, 1]);
  assert.deepEqual(first.points[100].methods.wsm.ranks, [1, 2]);
  const [criterion] = sensitivity(
    decision(
      [
        [1, 0, 1],
        [0, 1, 0],
      ],
      [1, 2, 6],
    ),
  );
  assert.deepEqual(criterion.crossings, []);
  close(criterion.points[50].methods.wsm.scores[0], 0.125);
  assert.deepEqual(sensitivity(identical)[0].crossings, []);
});

test("MCDA deterministic batches reproduce all draws, split ties and record score distributions", () => {
  const options = { seed: 0, iterations: 501, concentration: 10 };
  const it = robustnessBatches(example, options);
  assert.deepEqual(it.next(), { done: false, value: 250 });
  assert.deepEqual(it.next(), { done: false, value: 500 });
  const result = it.next();
  assert.ok(result.done);
  assert.deepEqual(result.value, robustness(example, options));
  const ties = robustness(identical, { iterations: 100 });
  for (const summaries of Object.values(ties.methods)) {
    for (const row of summaries) {
      close(row.firstShare, 1 / 3);
      assert.equal(row.meanRank, 1);
      assert.deepEqual(row.rankShares, [1, 0, 0]);
      assert.equal(
        row.histogram.reduce((a, b) => a + b),
        100,
      );
      assert.ok(row.p05 <= row.p50 && row.p50 <= row.p95);
    }
  }
  for (const options of [
    { seed: NaN },
    { iterations: 0 },
    { iterations: 5001 },
    { iterations: 1.5 },
    { concentration: 1 },
  ]) {
    assert.throws(() => robustness(example, options));
  }
});

test("MCDA default Dirichlet draws concentrate around baseline weights and respect shape below one", () => {
  const result = robustness(example);
  assert.equal(result.iterations, 5000);
  assert.equal(result.concentration, 50);
  assert.ok(Math.abs(result.methods.wsm[0].meanScore - 0.25) < 0.01);
  const skew = decision(
    [
      [0, 1],
      [1, 0],
    ],
    [1, 999],
  );
  const { methods } = robustness(skew, { concentration: 100 });
  assert.ok(Math.abs(methods.wsm[0].meanScore - 0.001) < 0.0006);
  assert.ok(methods.wsm[1].firstShare > 0.99);
});
