import { z } from "zod";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { digest, type Sample } from "./lab-data";
import { reject } from "./lab-service";

export const dictionary = {
  caseKey: "工單化名",
  workerCluster: "維修人員群組",
  reviewerCluster: "覆核群組",
  day: "香港提交日期",
  late: "17時起",
  returned: "首次退回 1 或通過 0",
  reviewMinutes: "首次覆核等待分鐘",
  effort: "心智努力 1–9",
  fatigue: "疲勞 1–7",
  activeMs: "活躍毫秒",
  idleMs: "前台靜置毫秒",
  hiddenMs: "背景毫秒",
  eligible: "可核對",
  triggered: "策略觸發",
  promptShown: "介面已顯示或確定未觸發",
  flagCount: "核對項",
  promptResponse: "首次回應類型",
  promptLatencyMs: "首次回應毫秒",
  postPromptEdits: "提示後欄位變動",
  validationBlocks: "校驗攔截",
  refillCount: "清空重填",
  taskSeqToday: "當日第幾張",
  itemCount: "項目數",
  fieldsCorrected: "首次確認修正欄位",
  surveyStatus: "問卷狀態",
};
export function csv(rows: unknown[][]) {
  return (
    rows
      .map((r) =>
        r
          .map((v) =>
            v == null
              ? ""
              : typeof v === "boolean"
                ? Number(v)
                : '"' + String(v).replaceAll('"', '""') + '"',
          )
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}
const option = z.strictObject({
  name: z.enum(["ReturnRate", "MentalEffort", "ActiveTime", "Fatigue"]),
  direction: z.enum(["cost", "benefit"]),
  weight: z.number().nonnegative().max(100),
});
export function matrix(sample: Sample, options: unknown) {
  const opts = z.array(option).min(1).max(4).parse(options);
  if (
    !opts.some((o) => o.weight > 0) ||
    new Set(opts.map((o) => o.name)).size !== opts.length
  )
    reject("請核對指標與權重");
  const result: (string | number)[][] = [
    ["Criterion", ...opts.map((o) => o.name)],
    ["Direction", ...opts.map((o) => o.direction)],
    ["Weight", ...opts.map((o) => o.weight)],
  ];
  for (const i of [1, 2]) {
    const g = sample.summary.groups[i];
    const vals = opts.map(
      (o) =>
        ({
          ReturnRate: g.returned.mean,
          MentalEffort: g.effort.median,
          ActiveTime: g.activeMs.median,
          Fatigue: g.fatigue.median,
        })[o.name],
    );
    if (vals.some((x) => x == null))
      reject("兩個符合資格的觀察組均須具備所選指標");
    result.push([
      i === 1 ? "Observed_NotShown" : "Observed_Shown",
      ...(vals as number[]),
    ]);
  }
  return result;
}
export async function excel(data: unknown[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Decision").addRows(data);
  return new Uint8Array(await book.xlsx.writeBuffer());
}
export async function bundle(
  sample: Sample,
  payload: string,
  hash: string,
  source: string,
) {
  const zip = new JSZip(),
    checks: string[] = [];
  async function put(name: string, data: string | Uint8Array) {
    zip.file("Research_Export/" + name, data);
    checks.push((await digest(data)) + "  " + name);
  }
  const { rows, flow, summary, protocol, ...meta } = sample;
  const keys = Object.keys(dictionary) as (keyof typeof dictionary)[];
  await put(
    "README.md",
    "First-review observational study. No causal claim. Empty = missing. Time is relative to submission. Observed groups are not randomized strategies. Run python -m analysis.run --input research-export.zip --output results",
  );
  await put(
    "manifest.json",
    JSON.stringify({
      ...meta,
      source,
      hash,
      protocolId: protocol.id,
      version: protocol.version,
      scope: protocol.stage,
    }),
  );
  await put("snapshot.json", payload);
  await put("protocol.json", JSON.stringify(protocol));
  await put(
    "data_dictionary.csv",
    csv([["field", "definition"], ...Object.entries(dictionary)]),
  );
  await put(
    "sample_flow.csv",
    csv([["status", "count"], ...Object.entries(flow)]),
  );
  await put(
    "observations.csv",
    csv([keys, ...rows.map((r) => keys.map((k) => r[k]))]),
  );
  await put(
    "interaction_events.csv",
    csv([
      ["caseKey", "name", "step", "field", "offsetMs", "node"],
      ...rows.flatMap((r) =>
        r.trace.map((e) => [
          r.caseKey,
          e.name,
          e.step,
          e.field,
          e.offsetMs,
          e.node,
        ]),
      ),
    ]),
  );
  await put("quality_report.json", JSON.stringify({ flow, summary }));
  await put(
    "missingness.csv",
    csv([["variable", "missing"], ...Object.entries(summary.missing)]),
  );
  await put(
    "descriptive_statistics.csv",
    csv([
      [
        "group",
        "variable",
        "n",
        "missing",
        "mean",
        "sd",
        "min",
        "q1",
        "median",
        "q3",
        "max",
      ],
      ...summary.groups.flatMap((g, i) =>
        Object.entries(g).map(([k, v]) => [i, k, ...Object.values(v)]),
      ),
    ]),
  );
  const weights = ["ReturnRate", "MentalEffort", "ActiveTime"].map(
    (name, i) => ({ name, direction: "cost", weight: [0.4, 0.3, 0.3][i] }),
  );
  if (
    summary.groups
      .slice(1)
      .every((g) => g.returned.n && g.effort.n && g.activeMs.n)
  ) {
    await put("mcda/decision.xlsx", await excel(matrix(sample, weights)));
    await put("mcda/weights.json", JSON.stringify(weights));
  }
  await put(
    "figures/sample.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="86"><text x="8" y="24">Submitted ${flow.submitted} → Eligible ${flow.pending + flow.reviewed} → Reviewed ${flow.reviewed} · Pending ${flow.pending}</text><rect x="8" y="40" height="12" width="620" fill="#e6edf5"/><rect x="8" y="40" height="12" width="${(620 * flow.reviewed) / (flow.submitted || 1)}" fill="#1565bd"/></svg>`,
  );
  zip.file("Research_Export/checksums.sha256", checks.join("\n"));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
