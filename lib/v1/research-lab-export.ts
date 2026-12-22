import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { SamplingReport } from "./research-sampling";
import { summarize } from "./research-lab";

const digest = (data: string) =>
  createHash("sha256").update(data).digest("hex");

export async function researchArchive(report: SamplingReport) {
  const summary = summarize(report);
  if (!summary.balanced) throw Error("Inconsistent sample counts");
  const csv =
    [
      "workerCluster,returned,assignment,effort,fatigue,activeMs,idleMs,hiddenMs,reviewMinutes",
      ...report.rows.map((r) =>
        [
          r.workerCluster,
          Number(r.result === "return"),
          r.group,
          r.effort,
          r.fatigue,
          r.activeMs,
          r.idleMs,
          r.hiddenMs,
          r.reviewMinutes,
        ].join(","),
      ),
    ].join("\n") + "\n";
  const hash = digest(csv);
  const files: Record<string, string> = {
    "observations.csv": csv,
    "quality_report.json": JSON.stringify(summary, null, 2),
    "manifest.json": JSON.stringify(
      {
        schema: "lab-descriptive-v1",
        rule: report.rule,
        startedAt: report.startedAt,
        cutoff: report.cutoff,
        observationsSha256: hash,
      },
      null,
      2,
    ),
    "README.md": `# 首次覆核 · 描述統計
每行代表一宗已覆核首單。workerCluster 只在此快照內有效。returned 為首次退回 (1) 或通過 (0)。
assignment 是分配組別 (check / control)，不能證明實際展示或因果關係。
effort 為心智努力 (1–9)，fatigue 為疲勞 (1–7)。空欄代表缺失。
activeMs、idleMs、hiddenMs 為操作、靜置及背景毫秒數。reviewMinutes 為覆核等待分鐘數。
樣本排除與待覆核數見 quality_report.json。舊版取樣未驗證新研究參與資格，僅供內部核查。
在解壓目錄執行 python3 describe.py 可核對首次退回率及各項中位數。
`,
    "describe.py": `import csv, statistics
with open("observations.csv", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
n = len(rows)
returned = sum(int(r["returned"]) for r in rows)
print("reviewed", n, "returned", returned, "rate", returned / n if n else None)
for key in ("effort", "fatigue", "activeMs", "idleMs", "hiddenMs", "reviewMinutes"):
    values = [float(r[key]) for r in rows if r[key]]
    print(key, "n", len(values), "median", statistics.median(values) if values else None)
`,
  };
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name, data);
  zip.file(
    "checksums.sha256",
    Object.entries(files)
      .map(([name, data]) => digest(data) + "  " + name + "\n")
      .join(""),
  );
  return { hash, bytes: await zip.generateAsync({ type: "arraybuffer" }) };
}
