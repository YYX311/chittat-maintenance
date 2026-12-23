"use client";
import { useMemo, useState } from "react";
import type { Sample, Row } from "../../../lib/v1/lab-data";

// Each deletion removes all orders from one worker. This measures sensitivity
// of the observed rate, without treating repeated orders as independent trials.
export function clusterSummary(
  rows: Pick<Row, "workerCluster" | "returned">[],
) {
  const clusters = new Map<number, { n: number; returns: number }>();
  let total = 0;
  for (const row of rows) {
    const c = clusters.get(row.workerCluster) ?? { n: 0, returns: 0 };
    c.n++;
    c.returns += row.returned;
    total += row.returned;
    clusters.set(row.workerCluster, c);
  }
  const k = clusters.size;
  const base = {
    n: rows.length,
    workers: k,
    total,
    rate: rows.length ? total / rows.length : null,
  };
  if (k < 2) return { ...base, low: null, high: null, se: null };
  const deleted = Array.from(
    clusters.values(),
    (c) => (total - c.returns) / (rows.length - c.n),
  );
  const avg = deleted.reduce((a, b) => a + b) / k;
  const spread = deleted.reduce((s, x) => s + (x - avg) ** 2, 0);
  return {
    ...base,
    low: Math.min(...deleted),
    high: Math.max(...deleted),
    se: Math.sqrt(((k - 1) / k) * spread),
  };
}

const labels = {
  effort: ["心智努力", "Mental effort"],
  fatigue: ["疲勞程度", "Fatigue"],
  activeMs: ["有效操作 (ms)", "Active (ms)"],
  idleMs: ["靜置 (ms)", "Idle (ms)"],
  hiddenMs: ["背景 (ms)", "Background (ms)"],
  reviewMinutes: ["覆核等待 (min)", "Review wait (min)"],
  itemCount: ["維修項目", "Items"],
  flagCount: ["核對項目", "Flags"],
  taskSeqToday: ["當日順序", "Daily order"],
  fieldsCorrected: ["覆核修正", "Corrections"],
  validationBlocks: ["校驗攔截", "Validation blocks"],
  refillCount: ["清空重填", "Refills"],
  postPromptEdits: ["提示後修改", "Edits after display"],
  promptLatencyMs: ["首次回應 (ms)", "First response (ms)"],
};
const num = (x: number | null) => (x === null ? "—" : String(+x.toFixed(2)));
const percent = (x: number | null) =>
  x === null ? "—" : (x * 100).toFixed(1) + "%";

export default function Statistics({
  sample,
  en,
}: {
  sample: Sample;
  en: boolean;
}) {
  const [index, select] = useState(0);
  const t = (zh: string, english: string) => (en ? english : zh);
  const { rows, flow, summary } = sample;
  const groups = [
    t("全部已覆核", "All reviewed"),
    t("符合條件 · 未展示", "Eligible · not shown"),
    t("符合條件 · 已展示", "Eligible · shown"),
  ];
  const [overall, notShown, shown, answered, unanswered] = useMemo(
    () => [
      clusterSummary(rows),
      clusterSummary(rows.filter((r) => r.eligible && r.promptShown === false)),
      clusterSummary(rows.filter((r) => r.eligible && r.promptShown === true)),
      clusterSummary(rows.filter((r) => r.surveyStatus === "answered")),
      clusterSummary(
        rows.filter(
          (r) => r.surveyStatus === "invited" || r.surveyStatus === "skipped",
        ),
      ),
    ],
    [rows],
  );
  const all = overall.n + flow.pending;
  const unknown = summary.eligible - notShown.n - shown.n;
  return (
    <>
      <article className="wide">
        <h3>
          {t(
            "工人重複提交與退回率穩定性",
            "Repeated orders and return-rate stability",
          )}
        </h3>
        <p>
          {t(
            "每次剔除一位工人的全部首單，重新計算退回率。範圍只反映對樣本組成的敏感度，並非置信區間。",
            "Recalculate after removing each worker’s entire cluster in turn. The range describes sensitivity to sample composition, not a confidence interval.",
          )}
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("觀察組", "Group"),
                  t("工人數", "Workers"),
                  t("退回 / 覆核", "Returned / reviewed"),
                  t("退回率", "Rate"),
                  t("逐人剔除範圍", "Leave-one-out range"),
                  t("刀切法標準誤（百分點）", "Jackknife SE (pp)"),
                ].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[overall, notShown, shown].map((g, i) => (
                <tr key={groups[i]}>
                  <th scope="row">{groups[i]}</th>
                  <td>{g.workers}</td>
                  <td>
                    {g.total} / {g.n}
                  </td>
                  <td>{percent(g.rate)}</td>
                  <td>
                    {g.low === null
                      ? "—"
                      : percent(g.low) + " – " + percent(g.high)}
                  </td>
                  <td>{num(g.se === null ? null : 100 * g.se)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {t(
            "少於兩位工人時不計算剔除範圍和標準誤。工人數少或全部結果相同時，估計可能不可靠。",
            "At least two workers are needed for deletion statistics. Estimates may be unreliable with few workers or uniform outcomes.",
          )}
        </p>
        <small>
          {t("符合條件但展示狀態未知", "Eligible with unknown display")}{" "}
          {unknown} / {summary.eligible} ·{" "}
          {summary.overlap.every(Boolean)
            ? t(
                "共同支持仍須離線核對，勿作因果解讀。",
                "Check common support offline before interpretation.",
              )
            : t(
                "缺乏共同支持，只作描述，不估計提示效應。",
                "No common support. Descriptive only, no prompt effect estimate.",
              )}
        </small>
      </article>
      <article>
        <h3>{t("待覆核對結果的影響", "Pending-review sensitivity")}</h3>
        <p>
          {t("待覆核", "Pending")} {flow.pending} / {all}
        </p>
        {all ? (
          <>
            <strong>
              {percent(overall.total / all)} –{" "}
              {percent((overall.total + flow.pending) / all)}
            </strong>
            <p>
              {t(
                "假設所有待覆核首單最終均納入，分別按全數通過及全數退回計算。",
                "Assumes every pending first order remains eligible. Endpoints represent all approved and all returned.",
              )}
            </p>
          </>
        ) : (
          <small>{t("尚無合資格工單。", "No qualifying orders.")}</small>
        )}
      </article>
      <article>
        <h3>{t("問卷回應偏差檢查", "Survey response check")}</h3>
        {[answered, unanswered].map((g, i) => (
          <p key={i}>
            {i
              ? t("獲邀未答或跳過", "Invited, no answer or skipped")
              : t("已回答", "Answered")}{" "}
            · {t("退回率", "Return rate")} <b>{percent(g.rate)}</b> ({g.total}/
            {g.n})
          </p>
        ))}
        <small>
          {t(
            "只計有邀請或回應記錄的已覆核工單。兩組差異可提示選擇偏差，不能判定原因。",
            "Reviewed orders with a survey record only. Differences may flag selection bias without identifying a cause.",
          )}
        </small>
      </article>
      <article className="wide">
        <h3>{t("分布與缺失值", "Distributions and missing data")}</h3>
        <label>
          {t("觀察組", "Group")}
          <select
            value={index}
            onChange={(event) => select(Number(event.target.value))}
          >
            {groups.map((label, i) => (
              <option key={i} value={i}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("指標", "Measure"),
                  "n",
                  t("缺失", "Missing"),
                  t("最小", "Min"),
                  "Q1",
                  t("中位數", "Median"),
                  "Q3",
                  t("最大", "Max"),
                  "IQR",
                ].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(labels).map(([key, label]) => {
                const v = summary.groups[index][key];
                return (
                  <tr key={key}>
                    <th scope="row">{label[en ? 1 : 0]}</th>
                    <td>{v.n}</td>
                    <td>{v.missing}</td>
                    {[
                      v.min,
                      v.q1,
                      v.median,
                      v.q3,
                      v.max,
                      v.q1 === null || v.q3 === null ? null : v.q3 - v.q1,
                    ].map((x, i) => (
                      <td key={i}>{num(x)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <small>
          {t(
            "四分位數不計缺失。未展示提示時，回應延遲及提示後修改不適用，列入缺失。",
            "Quartiles exclude missing observations. Latency and post-display edits do not apply without display and count as missing.",
          )}
        </small>
      </article>
    </>
  );
}
