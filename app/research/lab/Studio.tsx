"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  criteria,
  observedMatrix,
  preset,
  type Option,
} from "../../../lib/v1/lab-criteria";
import type { Sample } from "../../../lib/v1/lab-data";
import type { evaluate } from "../../../lib/v1/lab-evaluate";
import type { read } from "./lab-api";
const Chart = dynamic(() => import("./Chart"), { ssr: false });
type Result = ReturnType<typeof evaluate>;
type Profile = { name: string; version: number; options: Option[] };
type Run = { id: string; created_at: string; options: Option[] };
const initial = [40, 30, 30, 0, 0, 0, 0, 0];
const number = (n: number) => Number(n.toFixed(5));
const demoValues = [
  [0.24, 4, 125000, 3, 2, 35, 3, 0.76],
  [0.16, 6, 104000, 4, 1, 39, 2, 0.84],
  [0.19, 5, 99000, 5, 1, 32, 1, 0.81],
];
export default function Studio({
  id,
  sample,
  en,
  api,
}: {
  id: string;
  sample: Sample | null;
  en: boolean;
  api: typeof read;
}) {
  const t = (a: string, b: string) => (en ? b : a);
  const demo = !id;
  const [preview, setPreview] = useState<{
    methods: Record<string, { ranks: number[] }>;
    stats: Record<
      string,
      { firstShare: number; meanRank: number; rankShares: number[] }[]
    >;
  } | null>(null);
  const [weights, setWeights] = useState(initial),
    [concentration, setC] = useState(50),
    [method, setMethod] = useState("wsm"),
    [column, setColumn] = useState(0);
  const [result, setResult] = useState<Result>(),
    [progress, setProgress] = useState(0),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]),
    [runs, setRuns] = useState<Run[]>([]),
    [name, setName] = useState(""),
    [saved, setSaved] = useState("");
  const options = preset(weights);
  const labels = demo
    ? ["A", "B", "C"]
    : en
      ? ["Not shown", "Shown"]
      : ["未展示", "已展示"];
  const [busy, wait] = useState(false);
  const reload = async () => {
    setProfiles(await api("mcda/profiles"));
    if (id) setRuns(await api("mcda/runs?id=" + id));
  };
  useEffect(() => {
    reload().catch((e) => setError(String(e)));
  }, [id]);
  const total = weights.reduce((a, b) => a + b, 0);
  const invalid =
    weights.some((w) => !Number.isFinite(w) || w < 0 || w > 100) ||
    options.length < 2 ||
    !!(weights[0] && weights[7]);
  useEffect(() => {
    setPreview(null);
    setResult(undefined);
    setProgress(0);
    setError("");
    setStatus("");
    setSaved("");
    setColumn(0);
    if (invalid) return;
    let matrix: (string | number)[][];
    try {
      matrix = demo
        ? [
            ["Criterion", ...options.map((o) => o.name)],
            ["Direction", ...options.map((o) => o.direction)],
            ["Weight", ...options.map((o) => o.weight)],
            ...demoValues.map((v, i) => [
              labels[i],
              ...v.filter((_, k) => weights[k]),
            ]),
          ]
        : observedMatrix(sample!.summary, options);
    } catch (e) {
      setError(
        t("兩組必須具備全部選定指標。", "Both groups need complete metrics. ") +
          String(e),
      );
      return;
    }
    let worker: Worker | undefined;
    const timer = setTimeout(() => {
      worker = new Worker(new URL("./mcda.worker.ts", import.meta.url), {
        type: "module",
      });
      const failed = () => setError(t("無法完成計算", "Calculation failed"));
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (data.error) failed();
        else if (data.result) {
          setResult(data.result);
          setPreview(data.preview);
          worker?.terminate();
        } else setProgress(data.progress);
      };
      worker.postMessage({ matrix, concentration, demo });
    }, 180);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [weights, concentration, id, sample]);
  async function action(fn: () => Promise<void>) {
    wait(true);
    setError("");
    setStatus("");
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      wait(false);
    }
  }
  const apply = (opts: Option[]) =>
    setWeights(
      criteria.map(([key]) => opts.find((o) => o.name === key)?.weight ?? 0),
    );
  const selected = result?.sensitivity[column];
  const methods = result ? Object.keys(result.methods) : [];
  const names = options.map((o) =>
    en ? o.name : criteria.find((c) => c[0] === o.name)![2],
  );
  return (
    <>
      <article>
        <h3>
          {demo
            ? t(
                "模擬數據 · 三個虛構方案",
                "Simulation · three synthetic alternatives",
              )
            : t(
                "符合資格的觀察組 · 不作策略排名",
                "Eligible groups · descriptive scores only",
              )}
        </h3>
        <p>
          {demo
            ? t(
                "選擇已鎖定快照可分析實際觀察組。模擬值不會寫入研究樣本。",
                "Choose a locked snapshot for observations. Demo values stay local.",
              )
            : t(
                "兩組的極差標準化可放大微小差異。請對照原始值，得分不代表提示效果。",
                "Two-group scaling can amplify small differences. Check raw values. Scores do not estimate effects.",
              )}
        </p>
        {!demo && !sample?.summary.overlap.every(Boolean) && (
          <p role="alert">
            {t(
              "缺少共同支持，僅支持描述性分析。",
              "No common support. Descriptive only.",
            )}
          </p>
        )}
        <fieldset disabled={busy}>
          <div className="actions">
            {[[55, 15, 25, 5], [15, 40, 10, 35], initial, [1, 1, 1, 1]].map(
              (w, i) => (
                <button
                  key={i}
                  onClick={() => setWeights(initial.map((_, j) => w[j] ?? 0))}
                >
                  {
                    (en
                      ? ["Management", "Experience", "Balanced", "Equal (4)"]
                      : ["企業管理", "員工體驗", "綜合平衡", "四項等權"])[i]
                  }
                </button>
              ),
            )}
            <select
              aria-label="Profile"
              value=""
              onChange={(e) => {
                const p = profiles[Number(e.target.value)];
                apply(p.options);
                setName(p.name);
              }}
            >
              <option value="" disabled>
                {t("套用權重版本", "Apply profile")}
              </option>
              {profiles.map((p, i) => (
                <option value={i} key={i}>
                  {p.name} · v{p.version}
                </option>
              ))}
            </select>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    t("指標", "Criterion"),
                    t("方向", "Direction"),
                    t("權重", "Weight"),
                    "%",
                    ...(demo ? [] : labels.map((l) => l + " n/N")),
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {criteria.map(([key, field, zh], i) => {
                  const edit = (v: number) =>
                    setWeights(weights.map((w, j) => (i === j ? v : w)));
                  return (
                    <tr key={key}>
                      <td>{en ? key : zh}</td>
                      <td>{key === "PassRate" ? "↑" : "↓"}</td>
                      <td>
                        <input
                          aria-label={key + " slider"}
                          type="range"
                          min="0"
                          max="100"
                          value={weights[i]}
                          onChange={(e) => edit(+e.target.value)}
                        />
                        <input
                          aria-label={key + " weight"}
                          type="number"
                          min="0"
                          max="100"
                          value={weights[i]}
                          onChange={(e) => edit(+e.target.value)}
                        />
                      </td>
                      <td>
                        {total ? ((weights[i] / total) * 100).toFixed(1) : "—"}
                      </td>
                      {!demo &&
                        sample?.summary.groups.slice(1).map((g, j) => (
                          <td key={j}>
                            {g[field].n}/{g.returned.n}
                          </td>
                        ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <input
              placeholder={t("權重方案名稱", "Profile name")}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              disabled={!name.trim() || invalid}
              onClick={() =>
                action(async () => {
                  const p = await api("mcda/profiles", { name, options });
                  await reload();
                  setStatus(p.name + " · v" + p.version);
                })
              }
            >
              {t("另存權重版本", "Save new version")}
            </button>
            <label>
              Dirichlet α₀{" "}
              <select
                value={concentration}
                onChange={(e) => setC(+e.target.value)}
              >
                {[10, 50, 100].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
        {invalid && (
          <p role="alert">
            {t(
              "至少兩項正權重，範圍 0–100。首次通過率與退回率不可同選。",
              "Choose two or more positive weights (0–100). Pass and return rates are mutually exclusive.",
            )}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!result && !invalid && !error && (
          <progress value={progress} max={5000} />
        )}
        {status && <p role="status">{status}</p>}
        {result && !demo && (
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  const r = await api("mcda/calculate", {
                    id,
                    options,
                    concentration,
                    save: true,
                  });
                  setResult(r.result);
                  setSaved(r.run);
                  setStatus(t("已由伺服器核算並保存", "Verified and saved"));
                  await reload();
                })
              }
            >
              {t("保存分析", "Save analysis")}
            </button>
            {["csv", "xlsx"].map((f) => (
              <button
                key={f}
                onClick={() =>
                  action(() =>
                    api(
                      "mcda/export?id=" + id + "&format=" + f,
                      { options },
                      "Observed." + f,
                    ),
                  )
                }
              >
                {f.toUpperCase()} ↓
              </button>
            ))}
            {saved && (
              <button
                onClick={() =>
                  action(() =>
                    api(
                      "snapshots/export?id=" + id + "&run=" + saved,
                      undefined,
                      "Analysis.zip",
                    ),
                  )
                }
              >
                ZIP ↓
              </button>
            )}
          </div>
        )}
        {!demo &&
          runs.map((r) => (
            <div className="archive" key={r.id}>
              <span>
                {new Date(r.created_at).toLocaleString()} · {r.id.slice(0, 8)}
              </span>
              <button
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const run = await api(
                      "mcda/runs?id=" + id + "&run=" + r.id,
                    );
                    setC(run.result.robustness.concentration);
                    apply(run.options);
                  })
                }
              >
                {t("重算此設定", "Recalculate")}
              </button>
              <button
                onClick={() =>
                  action(() =>
                    api(
                      "snapshots/export?id=" + id + "&run=" + r.id,
                      undefined,
                      "Analysis.zip",
                    ),
                  )
                }
              >
                ZIP ↓
              </button>
            </div>
          ))}
      </article>
      {result && (
        <>
          <article>
            <h3>{t("綜合得分", "Scores")}</h3>
            <p>
              {t(
                "WSM、TOPSIS 越高越好，CP 越低越好。CP₁ 與 WSM 排序等價。",
                "Higher WSM and TOPSIS are better. Lower CP is better. CP₁ and WSM give equivalent ordering.",
              )}
            </p>
            {result.constants.length > 0 && (
              <p>
                {t("無區分能力", "Constant criteria")} ·{" "}
                {result.constants.join(", ")}
              </p>
            )}
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t("方法", "Method")}</th>
                    {labels.map((l) => (
                      <th key={l}>{l}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {methods.map((k) => (
                    <tr key={k}>
                      <th>{k.toUpperCase()}</th>
                      {result.methods[k].map((x, i) => (
                        <td key={i}>{number(x)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {[result.raw, result.normalized, result.contributions].map(
              (m, index) => (
                <details key={index} open={index === 0}>
                  <summary>
                    {
                      (en
                        ? ["Raw", "Min–max", "WSM contributions"]
                        : ["原始矩陣", "極差標準化", "WSM 指標貢獻"])[index]
                    }
                  </summary>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th> </th>
                          {names.map((n) => (
                            <th key={n}>{n}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {m.map((v, i) => (
                          <tr key={i}>
                            <th>{labels[i]}</th>
                            {v.map((x, j) => (
                              <td key={j}>{number(x)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ),
            )}
          </article>
          <article>
            <h3>{t("敏感性與穩健性", "Sensitivity and robustness")}</h3>
            <div className="actions">
              <select
                aria-label="Method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {methods.map((k) => (
                  <option key={k} value={k}>
                    {k.toUpperCase()}
                  </option>
                ))}
              </select>
              <select
                aria-label="Criterion"
                value={column}
                onChange={(e) => setColumn(+e.target.value)}
              >
                {names.map((n, i) => (
                  <option key={i} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            {demo && preview && (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {(en
                        ? [
                            "Demo",
                            "Rank",
                            "First share",
                            "Mean rank",
                            "Rank shares",
                          ]
                        : [
                            "模擬方案",
                            "名次",
                            "首位佔比",
                            "平均名次",
                            "各名次佔比",
                          ]
                      ).map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.stats[method].map((v, i) => (
                      <tr key={i}>
                        <th>{labels[i]}</th>
                        <td>{preview.methods[method].ranks[i]}</td>
                        <td>{(v.firstShare * 100).toFixed(1)}%</td>
                        <td>{number(v.meanRank)}</td>
                        <td>
                          {v.rankShares
                            .map((x) => (x * 100).toFixed(1) + "%")
                            .join(" / ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p>
              WSM · {t("得分交點", "Score crossings")}{" "}
              {selected?.crossings
                .map((v) => (v * 100).toFixed(2) + "%")
                .join(", ") || "—"}
            </p>
            <small>
              {t(
                "5,000 次權重模擬，種子 311。分位區間反映權重假設，不代表統計置信區間。",
                "5,000 weight draws, seed 311. Quantiles describe weight assumptions, not statistical confidence.",
              )}
            </small>
          </article>
          <div className="plots">
            {labels.map((l, i) => {
              const d = result.robustness.methods[method][i];
              return (
                <div key={i}>
                  <Chart
                    en={en}
                    title={l + " · " + method.toUpperCase()}
                    kind="line"
                    labels={selected?.points.map((_, j) => j + "%") ?? []}
                    values={
                      selected?.points.map((p) => p.methods[method][i]) ?? []
                    }
                    caption={names[column] + " · 0–100%"}
                  />
                  <Chart
                    en={en}
                    title={l + " · Monte Carlo"}
                    labels={d.histogram.map((_, j) => (j / 20).toFixed(2))}
                    values={d.histogram}
                    caption={
                      "P05 / P50 / P95 · " +
                      [d.p05, d.p50, d.p95].map(number).join(" / ")
                    }
                  />
                  <Chart
                    en={en}
                    title={l + " · " + t("各維度", "Dimensions")}
                    kind="radar"
                    labels={names}
                    values={result.normalized[i]}
                    caption="Min–max · 0–1"
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
