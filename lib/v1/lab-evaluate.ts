import { calculate, robustness, sensitivity } from "./mcda";
export function evaluate(m: (string | number)[][], concentration = 50) {
  return describe(
    m,
    robustness(m, { iterations: 5000, seed: 311, concentration }),
  );
}
export function describe(
  m: (string | number)[][],
  simulation: ReturnType<typeof robustness>,
) {
  const result = calculate(m);
  // Observed groups are never eligible for a policy ranking.
  const scores = (methods: typeof result.methods) =>
    Object.fromEntries(Object.entries(methods).map(([k, v]) => [k, v.scores]));

  return {
    ...result,
    methods: scores(result.methods),
    mode: "observational",
    sensitivity: sensitivity(m).map((s) => ({
      criterion: s.criterion,
      crossings: s.crossings,
      points: s.points.map((p) => ({
        weight: p.weight,
        methods: scores(p.methods),
      })),
    })),
    robustness: {
      ...simulation,
      methods: Object.fromEntries(
        Object.entries(simulation.methods).map(([name, rows]) => [
          name,
          rows.map(({ p05, p50, p95, meanScore, histogram }) => ({
            p05,
            p50,
            p95,
            meanScore,
            histogram,
          })),
        ]),
      ),
    },
  };
}
