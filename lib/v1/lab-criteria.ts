import type { Sample } from "./lab-data";
export const criteria = [
  ["ReturnRate", "returned", "首次退回率"],
  ["MentalEffort", "effort", "心智努力"],
  ["ActiveTime", "activeMs", "操作時間 ms"],
  ["Fatigue", "fatigue", "疲勞程度"],
  ["Corrections", "fieldsCorrected", "覆核修正欄位"],
  ["ReviewMinutes", "reviewMinutes", "覆核等待 min"],
  ["ValidationBlocks", "validationBlocks", "校驗攔截"],
  ["PassRate", "returned", "首次通過率"],
] as const;
export type Option = {
  name: string;
  direction: "cost" | "benefit";
  weight: number;
};
export const preset = (weights: number[]): Option[] =>
  criteria
    .map(
      ([name], i): Option => ({
        name,
        direction: name === "PassRate" ? "benefit" : "cost",
        weight: weights[i] ?? 0,
      }),
    )
    .filter((o) => o.weight > 0);
export const balanced = preset([40, 30, 30]);
export function observedMatrix(summary: Sample["summary"], options: Option[]) {
  const rows: (string | number)[][] = [
    ["Criterion", ...options.map((o) => o.name)],
    ["Direction", ...options.map((o) => o.direction)],
    ["Weight", ...options.map((o) => o.weight)],
  ];
  for (const [i, g] of summary.groups.slice(1).entries()) {
    const values = options.map(({ name }) => {
      const key = criteria.find((c) => c[0] === name)![1];
      const stat = g[key];
      const x = key === "returned" ? stat.mean : stat.median;
      if (x == null || !Number.isFinite(x)) throw Error("missing " + name);
      return name === "PassRate" ? 1 - x : x;
    });
    rows.push([i ? "Observed_Shown" : "Observed_NotShown", ...values]);
  }
  return rows;
}
