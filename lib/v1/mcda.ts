// Browser/Worker-safe, independent decision engine. A ranking here describes
// the supplied matrix only. Publication and comparability checks belong to the caller.
export const MCDA_VERSION = "mcda-v1";
export type DecisionMatrix = readonly (readonly (number | string)[])[];
type Direction = "cost" | "benefit";
const TOLERANCE = 1e-9;
const sum = (values: number[]) => values.reduce((total, x) => total + x, 0);

function labels(values: (string | number)[]) {
  const result = values.map((v) => {
    if (typeof v !== "string" || !v.trim())
      throw Error("Missing criterion or alternative name");
    return v.trim();
  });
  if (new Set(result.map((x) => x.toLowerCase())).size !== result.length)
    throw Error("Duplicate criterion or alternative");
  return result;
}

function prepare(matrix: DecisionMatrix) {
  if (
    !Array.isArray(matrix) ||
    matrix.length < 5 ||
    !Array.isArray(matrix[0]) ||
    matrix.some(
      (row) => !Array.isArray(row) || row.length !== matrix[0].length,
    ) ||
    matrix[0][0] !== "Criterion" ||
    matrix[1][0] !== "Direction" ||
    matrix[2][0] !== "Weight"
  )
    throw Error("Expected Decision matrix with at least two alternatives");
  const names = labels(matrix[0].slice(1));
  const alternatives = labels(matrix.slice(3).map((row) => row[0]));
  const columns = names
    .map((name, j) => {
      const direction = matrix[1][j + 1];
      const weight = matrix[2][j + 1];
      if (direction !== "cost" && direction !== "benefit")
        throw Error("Invalid criterion direction");
      if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0)
        throw Error("Invalid criterion weight");
      return { name, direction: direction as Direction, weight, index: j + 1 };
    })
    .filter((c) => c.weight > 0);
  if (columns.length < 2)
    throw Error("Select at least two positive-weight criteria");
  const criteria = columns.map((c) => c.name);
  const keys = criteria.map((x) => x.toLowerCase());
  if (keys.includes("returnrate") && keys.includes("passrate"))
    throw Error("ReturnRate and PassRate are complements");
  const directions = columns.map((c) => c.direction);
  const maxWeight = Math.max(...columns.map((c) => c.weight));
  const relative = columns.map((c) => c.weight / maxWeight);
  const total = sum(relative);
  const weights = relative.map((w) => w / total);
  if (weights.some((w) => w === 0))
    throw Error("Weights differ beyond numerical precision");
  const raw = matrix.slice(3).map((row) =>
    columns.map((c) => {
      const v = row[c.index];
      if (typeof v !== "number" || !Number.isFinite(v))
        throw Error("Missing or invalid value for " + c.name);
      return v;
    }),
  );
  const constants: string[] = [];
  const normalized = raw.map((row) => row.slice());
  // Distances on each vector-normalized axis can be precomputed without weights.
  // Nonnegative weights preserve both extrema even when an axis is disabled.
  const idealGap = raw.map((row) => row.slice());
  const worstGap = raw.map((row) => row.slice());
  for (const [j, criterion] of criteria.entries()) {
    const column = raw.map((row) => row[j]);
    const low = Math.min(...column),
      high = Math.max(...column);
    if (high === low) constants.push(criterion);
    const scale = Math.max(Math.abs(high), Math.abs(low)) || 1;
    const scaled = column.map((v) => v / scale);
    const norm = Math.hypot(...scaled) || 1;
    const cost = directions[j] === "cost";
    const best = cost ? low : high,
      worst = cost ? high : low;
    for (const [i, x] of column.entries()) {
      const span = high - low;
      normalized[i][j] =
        span === 0
          ? 1
          : Number.isFinite(span)
            ? Math.abs(worst - x) / span
            : Math.abs(worst / scale - scaled[i]) /
              (high / scale - low / scale);
      idealGap[i][j] = Math.abs(best / scale - scaled[i]) / norm;
      worstGap[i][j] = Math.abs(worst / scale - scaled[i]) / norm;
    }
  }
  return {
    version: MCDA_VERSION,
    alternatives,
    criteria,
    weights,
    directions,
    raw,
    normalized,
    constants,
    idealGap,
    worstGap,
  };
}
type Problem = ReturnType<typeof prepare>;
function rank(scores: number[], higher = true) {
  const order = scores
    .map((_, i) => i)
    .sort((a, b) => (higher ? scores[b] - scores[a] : scores[a] - scores[b]));
  const ranks: number[] = [];
  let group = 0;
  order.forEach((i, k) => {
    const anchor = scores[order[group]];
    if (
      Math.abs(anchor - scores[i]) >
      TOLERANCE * Math.max(1, Math.abs(anchor), Math.abs(scores[i]))
    )
      group = k;
    ranks[i] = group + 1;
  });
  return { scores, ranks };
}

function score(p: Problem, weights: number[]) {
  const wsm: number[] = [],
    topsis: number[] = [],
    cp1: number[] = [],
    cp2: number[] = [],
    cpInf: number[] = [];
  for (const [i, row] of p.normalized.entries()) {
    let value = 0,
      linear = 0,
      squared = 0,
      largest = 0,
      ideal = 0,
      worst = 0;
    for (let j = 0; j < row.length; j++) {
      const weight = weights[j],
        regret = weight * (1 - row[j]);
      value += weight * row[j];
      linear += regret;
      squared += regret * regret;
      largest = Math.max(largest, regret);
      ideal += (p.idealGap[i][j] * weight) ** 2;
      worst += (p.worstGap[i][j] * weight) ** 2;
    }
    const positive = Math.sqrt(ideal),
      negative = Math.sqrt(worst);
    wsm.push(value);
    cp1.push(linear);
    cp2.push(Math.sqrt(squared));
    cpInf.push(largest);
    topsis.push(
      positive + negative === 0 ? 0.5 : negative / (positive + negative),
    );
  }
  return {
    wsm: rank(wsm),
    topsis: rank(topsis),
    cp1: rank(cp1, false),
    cp2: rank(cp2, false),
    cpInf: rank(cpInf, false),
  };
}

export function calculate(matrix: DecisionMatrix) {
  const p = prepare(matrix);
  const { idealGap, worstGap, ...publicData } = p;
  return {
    ...publicData,
    contributions: p.normalized.map((row) =>
      row.map((v, j) => v * p.weights[j]),
    ),
    methods: score(p, p.weights),
  };
}

export function sensitivity(matrix: DecisionMatrix) {
  const p = prepare(matrix);
  return p.criteria.map((criterion, j) => {
    const rest = sum(p.weights.map((w, k) => (k === j ? 0 : w)));
    const at = (t: number) =>
      p.weights.map((w, k) => (k === j ? t : (w / rest) * (1 - t)));
    const points = Array.from({ length: 101 }, (_, step) => {
      const weight = step / 100;
      return { weight, methods: score(p, at(weight)) };
    });
    const endpoints = [points[0], points[100]].map(
      (point) => point.methods.wsm.scores,
    );
    const crossings = new Set<number>();
    for (let a = 0; a < p.alternatives.length; a++) {
      for (let b = 0; b < a; b++) {
        // Difference is affine: d(t)=(1-t)*d0+t*d1.
        const [d0, d1] = endpoints.map((scores) => scores[a] - scores[b]);
        if (d0 === d1) continue;
        const t = d0 / (d0 - d1);
        if (t >= 0 && t <= 1) crossings.add(t);
      }
    }
    return {
      criterion,
      crossings: [...crossings].sort((a, b) => a - b),
      points,
    };
  });
}

export interface RobustnessOptions {
  iterations?: number;
  seed?: number;
  concentration?: number;
}

// Mulberry32 gives a reproducible uniform sequence in the open interval (0,1).
function randomStream(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return (((v ^ (v >>> 14)) >>> 0) + 0.5) / 4294967296;
  };
}

// Marsaglia-Tsang gamma sampler. The shape boost for shape < 1 is applied
// in log space to avoid all-zero Dirichlet draws for highly skewed profiles.
function logGamma(shape: number, uniform: () => number): number {
  if (shape < 1)
    return logGamma(1 + shape, uniform) + Math.log(uniform()) / shape;
  const d = shape - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x =
      Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    if (1 + c * x <= 0) continue;
    const v = (1 + c * x) ** 3;
    if (Math.log(uniform()) < 0.5 * x * x + d * (1 - v + Math.log(v)))
      return Math.log(d * v);
  }
}
function accumulator(size: number) {
  return Array.from({ length: size }, () => ({
    first: 0,
    rank: 0,
    scores: [] as number[],
    ranks: Array<number>(size).fill(0),
    bins: Array<number>(20).fill(0),
  }));
}
function finalize(data: ReturnType<typeof accumulator>) {
  return data.map(({ first, rank, scores, ranks, bins }) => {
    scores.sort((a, b) => a - b);
    const n = scores.length;
    const q = (p: number) => {
      const index = (n - 1) * p;
      const lo = Math.floor(index);
      return (
        scores[lo] + (index - lo) * (scores[Math.ceil(index)] - scores[lo])
      );
    };
    return {
      firstShare: first / n,
      meanRank: rank / n,
      rankShares: ranks.map((v) => v / n),
      meanScore: sum(scores) / n,
      histogram: bins,
      p05: q(0.05),
      p50: q(0.5),
      p95: q(0.95),
    };
  });
}
export function* robustnessBatches(
  matrix: DecisionMatrix,
  options: RobustnessOptions = {},
) {
  const { iterations = 5000, seed = 20260101, concentration = 50 } = options;
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 5000 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    ![10, 50, 100].includes(concentration)
  )
    throw Error("Invalid Monte Carlo parameters");
  const p = prepare(matrix),
    random = randomStream(seed);
  const shape = p.weights.map((w) => w * concentration);
  const make = () => accumulator(p.alternatives.length);
  const results = {
    wsm: make(),
    topsis: make(),
    cp1: make(),
    cp2: make(),
    cpInf: make(),
  };
  const methods = Object.keys(results) as (keyof typeof results)[];
  for (let n = 1; n <= iterations; n++) {
    const logs = shape.map((a) => logGamma(a, random));
    const max = Math.max(...logs);
    const draws = logs.map((x) => Math.exp(x - max)),
      total = sum(draws);
    const run = score(
      p,
      draws.map((x) => x / total),
    );
    for (const key of methods) {
      const { ranks, scores } = run[key];
      const ties = ranks.filter((r) => r === 1).length;
      results[key].forEach((a, i) => {
        if (ranks[i] === 1) a.first += 1 / ties;
        a.rank += ranks[i];
        a.ranks[ranks[i] - 1]++;
        a.scores.push(scores[i]);
        a.bins[Math.min(19, Math.floor(scores[i] * 20))]++;
      });
    }
    if (n % 250 === 0) yield n;
  }
  return {
    iterations,
    seed,
    concentration,
    methods: {
      wsm: finalize(results.wsm),
      topsis: finalize(results.topsis),
      cp1: finalize(results.cp1),
      cp2: finalize(results.cp2),
      cpInf: finalize(results.cpInf),
    },
  };
}

export function robustness(
  matrix: DecisionMatrix,
  options: RobustnessOptions = {},
) {
  const batches = robustnessBatches(matrix, options);
  let progress = batches.next();
  while (!progress.done) progress = batches.next();
  return progress.value;
}
