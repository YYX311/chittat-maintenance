import test from "node:test";
import assert from "node:assert/strict";
import { clusterSummary } from "../app/research/lab/Statistics.tsx";
test("rate sensitivity removes each worker's full cluster, preserving the order denominator", () => {
  const summary = clusterSummary([
    { workerCluster: 1, returned: 1 },
    { workerCluster: 1, returned: 1 },
    { workerCluster: 2, returned: 0 },
  ]);
  assert.deepEqual(summary, {
    rate: 2 / 3,
    n: 3,
    workers: 2,
    total: 2,
    low: 0,
    high: 1,
    se: 0.5,
  });
  assert.equal(clusterSummary([]).rate, null);
  assert.equal(clusterSummary([{ workerCluster: 1, returned: 0 }]).se, null);
});
