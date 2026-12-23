import { matrix, evaluate } from "./lab-mcda";
import { balanced } from "./lab-criteria";
import sources from "./analysis-sources.json";
export { matrix };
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
  expectedSeq: "伺服器預期次序",
  offline: "離線判斷",
  invitationProbability: "問卷抽中機率（條件式）",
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
  options: unknown = balanced,
  concentration = 50,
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
  for (const [name, text] of Object.entries(sources))
    await put("analysis/" + name, text);
  if (process.env.LAB_MCDA_ENABLED !== "false") {
    let data;
    try {
      data = matrix(sample, options);
    } catch (error) {
      if (options !== balanced) throw error;
      await put(
        "mcda/status.json",
        JSON.stringify({ status: "insufficient data", required: balanced }),
      );
    }
    if (data) {
      const r = evaluate(data, concentration);
      await put("mcda/decision_matrix.xlsx", await excel(data));
      await put("mcda/weights.json", JSON.stringify(options));
      await put(
        "mcda/calculation_manifest.json",
        JSON.stringify({
          hash,
          mode: r.mode,
          version: r.version,
          concentration,
          seed: r.robustness.seed,
          iterations: r.robustness.iterations,
          constants: r.constants,
          input: data,
          normalizedWeights: r.weights,
          contributions: r.contributions,
        }),
      );
      await put(
        "mcda/normalized_matrix.csv",
        csv([
          ["group", ...r.criteria],
          ...r.normalized.map((v, i) => [r.alternatives[i], ...v]),
        ]),
      );
      for (const [name, methods] of Object.entries({
        wsm: ["wsm"],
        topsis: ["topsis"],
        cp: ["cp1", "cp2", "cpInf"],
      }))
        await put(
          "mcda/" + name + "_results.csv",
          csv([
            ["observed group", ...methods],
            ...r.alternatives.map((a, i) => [
              a,
              ...methods.map((m) => r.methods[m][i]),
            ]),
          ]),
        );
      await put(
        "mcda/sensitivity.csv",
        csv([
          ["criterion", "weight", "method", ...r.alternatives],
          ...r.sensitivity.flatMap((s) =>
            s.points.flatMap((p) =>
              Object.entries(p.methods).map(([m, v]) => [
                s.criterion,
                p.weight,
                m,
                ...v,
              ]),
            ),
          ),
        ]),
      );
      await put(
        "mcda/robustness.csv",
        csv([
          ["method", "group", "mean", "p05", "p50", "p95"],
          ...Object.entries(r.robustness.methods).flatMap(([m, v]) =>
            v.map((d, i) => [
              m,
              r.alternatives[i],
              d.meanScore,
              d.p05,
              d.p50,
              d.p95,
            ]),
          ),
        ]),
      );
    }
  }
  await put(
    "figures/sample.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="86"><text x="8" y="24">Submitted ${flow.submitted} → Eligible ${flow.pending + flow.reviewed} → Reviewed ${flow.reviewed} · Pending ${flow.pending}</text><rect x="8" y="40" height="12" width="620" fill="#e6edf5"/><rect x="8" y="40" height="12" width="${(620 * flow.reviewed) / (flow.submitted || 1)}" fill="#1565bd"/></svg>`,
  );
  zip.file("Research_Export/checksums.sha256", checks.join("\n"));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
