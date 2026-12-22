"use client";
import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import type { Sample, Row } from "../../../lib/v1/lab-data";
import { sessionFetch } from "../../../src/session-fetch";
import "./lab.css";
const Chart = dynamic(() => import("./Chart"), { ssr: false });
const names = [
  "研究總覽",
  "研究方案",
  "樣本與數據品質",
  "認知負荷分析",
  "交互行為分析",
  "智能提示分析",
  "工單品質分析",
  "統計分析",
  "MCDA 決策實驗室",
  "研究檔案與匯出",
];
const english = [
  "Overview",
  "Protocol",
  "Sample quality",
  "Cognitive load",
  "Interaction",
  "Verification prompts",
  "First review",
  "Statistics",
  "MCDA studio",
  "Archive & export",
];
const phases = ["draft", "simulation", "pilot", "formal", "locked", "archive"];
const label = [
  "草稿",
  "模擬驗證",
  "試點觀察",
  "正式觀察",
  "數據鎖定",
  "分析歸檔",
];
const num = (v?: number | null) => (v == null ? "—" : Number(v.toFixed(2)));
const rate = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "—";
const date = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Asia/Hong_Kong",
    dateStyle: "short",
    timeStyle: "short",
  });
const api = "/api/v1/research/lab/";
async function read(path: string, data?: unknown, file?: string) {
  const r = await sessionFetch(
    api + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!r.ok) throw Error((await r.json()).message || "請登入研究工作台");
  if (!file) return r.json();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
type Snapshot = {
  id: string;
  created_at: string;
  digest: string;
  scope: string;
  protocol: string;
  source_id: string | null;
};
type Catalog = {
  versions: Sample["protocol"][];
  snapshots: Snapshot[];
  ready: boolean;
};
const criteria = ["ReturnRate", "MentalEffort", "ActiveTime", "Fatigue"];
export default function Lab() {
  const [en, language] = useState(false),
    [tab, select] = useState(0),
    [cat, set] = useState<Catalog>(),
    [id, choose] = useState("");
  const [sample, show] = useState<Sample | null>(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [loading, load] = useState(true);
  const [lock, setLock] = useState<number[]>([0, 0, 0, 0]);
  const [approved, approve] = useState(false),
    [weights, weight] = useState([40, 30, 30, 0]),
    [directions, dir] = useState(criteria.map(() => "cost"));
  const seq = useRef(0);
  const t = (a: string, b: string) => (en ? b : a);
  const tabs = en ? english : names;
  const p = cat?.versions[0],
    stage = phases.indexOf(p?.stage);
  const phase = (s: string) => (en ? s : label[phases.indexOf(s)]);
  async function refresh(selection?: string) {
    const ticket = ++seq.current;
    load(true);
    warn("");
    show(null);
    try {
      const c: Catalog = await read("protocols");
      const live = c.versions[0]?.stage === "pilot";
      const key =
        selection ??
        (live
          ? ""
          : (c.snapshots.find(
              (s) =>
                s.protocol === c.versions[0]?.id &&
                s.scope ===
                  (c.versions[0]?.stage === "formal" ? "formal" : s.scope),
            )?.id ?? ""));
      const data =
        key || live ? await read("summary" + (key ? "?id=" + key : "")) : null;
      if (ticket === seq.current) {
        set(c);
        choose(key);
        show(data);
      }
    } catch (e) {
      if (ticket === seq.current) warn(String(e));
    } finally {
      if (ticket === seq.current) load(false);
    }
  }
  useEffect(() => {
    void refresh();
    const sync = () =>
      select(
        Math.max(
          0,
          names.findIndex((_, i) => location.hash === "#" + (i + 1)),
        ),
      );
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  async function act(path: string, data?: unknown, file?: string) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await read(path, data, file);
      if (!file) {
        approve(false);
        await refresh();
      }
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  const s = sample?.summary,
    rows = sample?.rows ?? [],
    g = s?.groups[0],
    n = rows.length,
    f = sample?.flow;
  const eligible = s?.eligible || 0,
    shown = s?.shown || 0;
  const chart = (
    title: string,
    labels: string[],
    values: (number | null)[],
    caption: string,
    kind = "bar",
  ) => <Chart key={title} {...{ title, labels, values, caption, kind, en }} />;
  const coverage = (valid: number, total = n) =>
    "n = " +
    valid +
    " / " +
    total +
    " · " +
    t("缺失 ", "Missing ") +
    (total - valid);
  const dist = (k: "effort" | "fatigue", max: number, title: string) => {
    const bins = Array.from({ length: max }, (_, i) => i + 1);
    return chart(
      title,
      bins.map(String),
      bins.map((b) => rows.filter((r) => r[k] === b).length),
      coverage(g![k].n) + " · 1–" + max,
    );
  };
  const totals = new Map<string, number[]>();
  for (const r of rows) {
    const v = totals.get(r.day) ?? [0, 0];
    v[0] += r.returned;
    v[1]++;
    totals.set(r.day, v);
  }
  const days = [...totals.keys()].sort();
  const trend = () =>
    chart(
      t("每日首次退回率", "Daily first returns"),
      days.map((d) => d.slice(5)),
      days.map((d) => {
        const [returned, total] = totals.get(d)!;
        return (100 * returned) / total;
      }),
      coverage(n) +
        " · " +
        t(
          "當日退回 ÷ 當日提交且已覆核 (%)",
          "Returned / reviewed by submission date (%)",
        ),
      "line",
    );
  const groups = [t("未展示", "Not shown"), t("已展示", "Shown")];
  const response = () =>
    chart(
      t("看到提示後的首次回應", "First response after display"),
      [
        t("前往欄位", "Locate"),
        t("確認", "Confirm"),
        t("離開", "Leave"),
        t("未記錄", "Unknown"),
      ],
      ["go_field", "confirmed", "left", null].map(
        (k) =>
          rows.filter((r) => r.promptShown && r.promptResponse === k).length,
      ),
      coverage(s!.responded, shown),
    );
  const matrix = criteria
    .map((name, i) => ({ name, direction: directions[i], weight: weights[i] }))
    .filter((o) => o.weight > 0);
  const keys = ["returned", "effort", "activeMs", "fatigue"];
  const valid =
    matrix.length > 0 &&
    weights.every((w) => w >= 0 && w <= 100) &&
    s?.groups
      .slice(1)
      .every((v) =>
        matrix.every((o) => v[keys[criteria.indexOf(o.name)]].n > 0),
      );
  const stats = () => (
    <article className="wide">
      <h3>{t("符合核對條件的工單", "Eligible orders only")}</h3>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                t("指標", "Measure"),
                ...groups,
                t("缺失", "Missing"),
                t("已展示 − 未展示", "Difference"),
              ].map((a) => (
                <th key={a}>{a}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.keys(g!).map((k, i) => {
              const [a, b] = s!.groups.slice(1).map((v) => v[k]);
              return (
                <tr key={k}>
                  <td>
                    {en
                      ? k
                      : [
                          "退回 0/1",
                          "心智努力",
                          "疲勞",
                          "操作 ms",
                          "靜置 ms",
                          "背景 ms",
                          "覆核等待 min",
                          "項目數",
                          "核對項",
                          "當日順序",
                          "修正欄位",
                          "校驗攔截",
                          "清空重填",
                          "提示後修改",
                          "回應 ms",
                        ][i]}
                  </td>
                  {[a, b].map((v, j) => (
                    <td key={j}>
                      {num(v.mean)} ± {num(v.sd)} · n={v.n}
                    </td>
                  ))}
                  <td>{a.missing + b.missing}</td>
                  <td>{a.n && b.n ? num(b.mean! - a.mean!) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <small>
        {t(
          "平均值 ± 標準差。差異僅描述觀察結果。",
          "Mean ± SD. Observed differences only.",
        )}
      </small>
    </article>
  );
  const menu = (i: number) => <a href={"#" + (i + 1)}>{tabs[i]} →</a>;
  const captions = en
    ? ["Reviewed", "First returns", "Display / eligible", "Effort · median"]
    : ["有效工單", "首次退回率", "提示展示率", "心智努力中位數"];
  return (
    <main className="lab">
      <header>
        <a href="/research">← {t("研究工作台", "Workbench")}</a>
        <b>
          {t("認知與交互行為研究中心", "Cognitive & Interaction Research Lab")}
        </b>
        <button onClick={() => language(!en)}>{en ? "繁中" : "English"}</button>
      </header>
      <div className="layout">
        <nav>
          {tabs.map((name, i) => (
            <button
              key={i}
              aria-current={tab === i ? "page" : undefined}
              onClick={() => {
                location.hash = String(i + 1);
                select(i);
                window.scrollTo(0, 0);
              }}
            >
              <span>{String(i + 1).padStart(2, "0")}</span>
              {name}
            </button>
          ))}
        </nav>
        <section>
          <header>
            <div>
              <small>
                RESEARCH LAB /{" "}
                {p
                  ? "V" + p.version + " · " + phase(p.stage)
                  : t("尚未開始", "Not started")}
              </small>
              <h1>{tabs[tab]}</h1>
            </div>
            {cat && tab !== 1 && (
              <div className="actions">
                <select
                  aria-label={t("資料來源", "Data source")}
                  id="snapshot"
                  disabled={busy || loading}
                  value={id}
                  onChange={(e) => refresh(e.target.value)}
                >
                  <option value="">
                    {stage === 2
                      ? t("試點即時資料", "Live pilot")
                      : t("選擇鎖定快照", "Select snapshot")}
                  </option>
                  {cat.snapshots.map((x) => (
                    <option key={x.id} value={x.id}>
                      V{cat.versions.find((v) => v.id === x.protocol)?.version}{" "}
                      · {phase(x.scope)} · {date(x.created_at)} ·{" "}
                      {x.id.slice(0, 5)}
                    </option>
                  ))}
                </select>
                <button disabled={busy || loading} onClick={() => refresh(id)}>
                  {t("更新", "Refresh")}
                </button>
              </div>
            )}
          </header>
          {error && <p role="alert">{error}</p>}
          {loading ? (
            <p role="status">{t("讀取資料中…", "Loading…")}</p>
          ) : (
            cat && (
              <>
                {tab === 1 ? (
                  <>
                    <article>
                      <h3>
                        {t(
                          "前瞻性觀察 · 首次提交至首次覆核",
                          "Prospective · first submission to first review",
                        )}
                      </h3>
                      <p>
                        {t(
                          "符合核對條件 → 實際展示 → 員工回應 → 首次退回或通過",
                          "Eligibility → display → response → first review",
                        )}
                      </p>
                      <div className="phases">
                        {phases.map((v, i) => (
                          <b key={i} className={i === stage ? "on" : ""}>
                            {phase(v)}
                          </b>
                        ))}
                      </div>
                      {p && (
                        <>
                          <h2>{p.config.title}</h2>
                          <p>{p.config.hypothesis}</p>
                          <p>{p.config.stop}</p>
                          <small>{p.config.ethics}</small>
                        </>
                      )}
                      {stage >= 0 && stage < 5 && (
                        <>
                          <p>
                            {cat.ready
                              ? t(
                                  "自適應核對 · 每日第 4 張起",
                                  "Adaptive · order 4 onwards",
                                )
                              : t(
                                  "未符合 adaptive 配置",
                                  "Adaptive mode unavailable",
                                )}
                          </p>
                          {[1, 2].includes(stage) && (
                            <label>
                              <input
                                type="checkbox"
                                checked={approved}
                                onChange={(e) => approve(e.target.checked)}
                              />
                              {t(
                                "已驗證模擬流程、審批或豁免及資料處理安排",
                                "Simulation, review or exemption and data handling verified",
                              )}
                            </label>
                          )}
                          {stage === 2 && (
                            <div>
                              <p>
                                {t(
                                  "推斷條件 · 試點後決定。留空只作描述分析。",
                                  "Post-pilot thresholds. Leave empty for descriptive results only.",
                                )}
                              </p>
                              {[
                                "minWorkers",
                                "minOrders",
                                "minCell",
                                "replicates",
                              ].map((key, i) => (
                                <label key={key}>
                                  {en
                                    ? key
                                    : [
                                        "最低師傅數",
                                        "最低工單數",
                                        "每格最低宗數",
                                        "重抽樣次數",
                                      ][i]}
                                  <input
                                    type="number"
                                    min={0}
                                    value={lock[i] || ""}
                                    onChange={(e) =>
                                      setLock(
                                        lock.map((v, j) =>
                                          i === j ? Number(e.target.value) : v,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                              ))}
                            </div>
                          )}
                          <div className="actions">
                            {(stage === 2 ? [3, 4] : [stage + 1]).map((i) => (
                              <button
                                className="primary"
                                key={i}
                                disabled={
                                  busy ||
                                  ([2, 3].includes(i) &&
                                    (!cat.ready || !approved))
                                }
                                onClick={() =>
                                  act("protocols/transition", {
                                    id: p.id,
                                    stage: p.stage,
                                    next: phases[i],
                                    approved,
                                    modelLock:
                                      i === 3 && lock.some(Boolean)
                                        ? {
                                            minWorkers: lock[0],
                                            minOrders: lock[1],
                                            minCell: lock[2],
                                            replicates: lock[3],
                                          }
                                        : undefined,
                                  })
                                }
                              >
                                {t("進入", "Start")} {phase(phases[i])}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </article>
                    {![2, 3].includes(stage) && (
                      <article>
                        <h3>
                          {p
                            ? t("另建版本", "New version")
                            : t("建立第一版", "Create protocol")}
                        </h3>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            act(
                              p ? "protocols/version" : "protocols",
                              Object.fromEntries(new FormData(e.currentTarget)),
                            );
                          }}
                        >
                          {[
                            "title",
                            "hypothesis",
                            "stop",
                            "ethics",
                            "reason",
                          ].map((k, i) => (
                            <label key={k}>
                              {en
                                ? [
                                    "Title",
                                    "Framework & hypothesis",
                                    "Window and stopping rule",
                                    "Review or exemption reference",
                                    "Version rationale",
                                  ][i]
                                : [
                                    "課題",
                                    "理論與假設",
                                    "觀察期及停止條件",
                                    "審批或豁免編號",
                                    "版本原因",
                                  ][i]}
                              <input
                                required
                                maxLength={600}
                                name={k}
                                defaultValue={
                                  p?.config[k] ??
                                  [
                                    t(
                                      "智能核對提示與維修工單首次退回率的關係",
                                      "Verification prompts and first-review returns",
                                    ),
                                    t(
                                      "符合核對條件時，展示與未展示組的退回率是否不同？",
                                      "Do first return rates differ by prompt exposure?",
                                    ),
                                  ][i]
                                }
                              />
                            </label>
                          ))}
                          <button disabled={busy} className="primary">
                            {t("儲存方案", "Save protocol")}
                          </button>
                        </form>
                      </article>
                    )}
                  </>
                ) : tab === 9 ? (
                  <article>
                    <header>
                      <h3>
                        {t(
                          "不可變快照 · 香港時間",
                          "Immutable snapshots · HKT",
                        )}
                      </h3>
                      {[2, 3].includes(stage) && (
                        <button
                          disabled={busy}
                          className="primary"
                          onClick={() =>
                            act("snapshots", { id: p.id, stage: p.stage })
                          }
                        >
                          {t("鎖定目前資料副本", "Freeze current copy")}
                        </button>
                      )}
                    </header>
                    {cat.snapshots.map((x) => (
                      <div className="archive" key={x.id}>
                        <div>
                          <b>
                            {phase(x.scope)} · {date(x.created_at)}
                          </b>
                          <small>
                            SHA-256 · {x.digest.slice(0, 16)}{" "}
                            {x.source_id && "← " + x.source_id.slice(0, 5)}
                          </small>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              "export?id=" + x.id,
                              undefined,
                              "research-" + x.id.slice(0, 8) + ".zip",
                            )
                          }
                        >
                          {t("匯出研究包", "Export")} ↓
                        </button>
                      </div>
                    ))}
                    {!cat.snapshots.length && (
                      <p>
                        {t(
                          "開始觀察後可建立快照",
                          "Start observation to create snapshots",
                        )}
                      </p>
                    )}
                  </article>
                ) : !sample || !s || !g || !f ? (
                  <article>
                    <h2>
                      {p
                        ? t("尚未選擇分析資料", "Choose a dataset")
                        : t("從研究方案開始", "Start with a protocol")}
                    </h2>
                    <p>
                      {t(
                        "試點按需更新。正式觀察只分析已鎖定的快照。",
                        "Refresh the pilot on demand. Formal results use frozen data only.",
                      )}
                    </p>
                    {menu(stage === 3 ? 9 : 1)}
                  </article>
                ) : (
                  <>
                    <p>
                      {sample.protocol.config.title} · {date(sample.cutoff)} HKT
                    </p>
                    {tab === 0 && (
                      <div className="numbers">
                        {[
                          n,
                          rate(rows.filter((r) => r.returned).length, n),
                          rate(shown, eligible),
                          num(g.effort.median),
                        ].map((v, i) => (
                          <article key={i}>
                            <small>{captions[i]}</small>
                            <strong>{v}</strong>
                            <small>
                              {
                                [
                                  s.workers + t(" 位師傅", " workers"),
                                  f.pending + t(" 待覆核", " pending"),
                                  shown + " / " + eligible,
                                  coverage(g.effort.n),
                                ][i]
                              }
                            </small>
                          </article>
                        ))}
                      </div>
                    )}
                    {!n && (
                      <article>
                        {t(
                          "尚無已覆核工單。待覆核不計入退回率。",
                          "No completed reviews. Pending orders excluded.",
                        )}
                      </article>
                    )}
                    {n > 0 && tab !== 8 && (
                      <div className="plots">
                        {[0, 6].includes(tab) && trend()}
                        {[0, 6, 7].includes(tab) &&
                          chart(
                            t(
                              "首次退回率 · 符合資格 (%)",
                              "First returns · eligible (%)",
                            ),
                            groups,
                            s.groups
                              .slice(1)
                              .map((v) =>
                                v.returned.n ? 100 * v.returned.mean! : null,
                              ),
                            coverage(s.groups[1].returned.n + shown, eligible) +
                              " · " +
                              s.groups[1].returned.n +
                              " / " +
                              shown,
                          )}
                        {[0, 3].includes(tab) &&
                          dist(
                            "effort",
                            9,
                            t("心智努力 · Paas", "Mental effort · Paas"),
                          )}
                        {[0, 5].includes(tab) && response()}
                        {tab === 3 && (
                          <>
                            {dist(
                              "fatigue",
                              7,
                              t(
                                "疲勞 · Samn–Perelli",
                                "Fatigue · Samn–Perelli",
                              ),
                            )}
                            {chart(
                              t("項目數分布", "Items"),
                              ["min → max"],
                              [
                                g.itemCount.min,
                                g.itemCount.q1,
                                g.itemCount.median,
                                g.itemCount.q3,
                                g.itemCount.max,
                              ],
                              coverage(g.itemCount.n),
                              "boxplot",
                            )}
                          </>
                        )}
                        {tab === 2 &&
                          chart(
                            t("資料缺失 · 宗", "Missing orders"),
                            ["Node", "Effort", "Fatigue", "Time"],
                            [
                              s.missing.eligible,
                              s.missing.effort,
                              s.missing.fatigue,
                              s.missing.activeMs,
                            ],
                            coverage(n),
                            "heatmap",
                          )}
                        {tab === 4 && (
                          <>
                            {chart(
                              t("提示後路徑", "Prompt paths"),
                              [
                                t("已展示", "Shown"),
                                t("前往", "Locate"),
                                t("確認", "Confirm"),
                                t("離開", "Leave"),
                                t("未知", "Unknown"),
                              ],
                              ["go_field", "confirmed", "left", null].map(
                                (k) =>
                                  rows.filter(
                                    (r) =>
                                      r.promptShown && r.promptResponse === k,
                                  ).length,
                              ),
                              coverage(s.responded, shown),
                              "sankey",
                            )}
                            {chart(
                              t("每單平均操作次數", "Actions per order"),
                              [
                                t("攔截", "Blocked"),
                                t("重填", "Refill"),
                                t("提示後修改", "Edits"),
                              ],
                              [
                                g.validationBlocks.mean,
                                g.refillCount.mean,
                                g.postPromptEdits.mean,
                              ],
                              [
                                g.validationBlocks,
                                g.refillCount,
                                g.postPromptEdits,
                              ]
                                .map((v) => coverage(v.n))
                                .join(" · "),
                            )}
                          </>
                        )}
                        {tab === 5 &&
                          chart(
                            t("核對提示漏斗", "Prompt funnel"),
                            en
                              ? ["Eligible", "Triggered", "Shown", "Response"]
                              : ["符合", "觸發", "展示", "回應"],
                            [eligible, s.triggered, shown, s.responded],
                            coverage(n - s.missing.eligible),
                            "funnel",
                          )}
                        {tab === 6 &&
                          chart(
                            t("覆核等待 · 分鐘", "Wait · min"),
                            ["min → max"],
                            [
                              g.reviewMinutes.min,
                              g.reviewMinutes.q1,
                              g.reviewMinutes.median,
                              g.reviewMinutes.q3,
                              g.reviewMinutes.max,
                            ],
                            coverage(g.reviewMinutes.n),
                            "boxplot",
                          )}
                        {tab === 7 && stats()}
                      </div>
                    )}
                    {[0, 2].includes(tab) && (
                      <article>
                        <h3>{t("樣本流向", "Sample flow")}</h3>
                        <div className="phases">
                          {Object.entries(f).map(([k, v], i) => (
                            <b key={k}>
                              {en
                                ? k
                                : [
                                    "提交",
                                    "測試",
                                    "補交",
                                    "撤回",
                                    "跨期",
                                    "不符資格",
                                    "待覆核",
                                    "已覆核",
                                  ][i]}{" "}
                              {v}
                            </b>
                          ))}
                        </div>
                        <p>
                          {t("問卷回覆", "Survey responses")} {s.answered} /{" "}
                          {s.invited} · {t("操作時間中位數", "Median active")}{" "}
                          {num(
                            g.activeMs.median == null
                              ? null
                              : g.activeMs.median / 60000,
                          )}{" "}
                          min · IQR{" "}
                          {g.activeMs.n
                            ? [g.activeMs.q1, g.activeMs.q3]
                                .map((q) => num(q! / 60000))
                                .join("–")
                            : "—"}
                        </p>
                      </article>
                    )}
                    {[0, 7].includes(tab) && (
                      <p>
                        {t(
                          "相同順序、項目數、核對項及時段下，兩組可比較宗數",
                          "Matched support by order, items, flags and time",
                        )}{" "}
                        {s.overlap.join(" / ")} ·{" "}
                        {t("只描述關聯，不推斷因果。", "Associations only.")}
                      </p>
                    )}
                    {tab === 8 && (
                      <article>
                        <h3>
                          {t(
                            "觀察組比較 · 非干預方案排名",
                            "Observed groups only",
                          )}
                        </h3>
                        <div className="actions">
                          {[
                            [55, 15, 25, 5],
                            [15, 40, 10, 35],
                            [40, 30, 30, 0],
                          ].map((w, i) => (
                            <button key={i} onClick={() => weight(w)}>
                              {
                                (en
                                  ? ["Management", "Experience", "Balanced"]
                                  : ["企業管理", "員工體驗", "綜合平衡"])[i]
                              }
                            </button>
                          ))}
                        </div>
                        <div className="scroll">
                          <table>
                            <thead>
                              <tr>
                                {[
                                  "Criterion",
                                  "Direction",
                                  "Weight",
                                  ...groups,
                                ].map((c) => (
                                  <th key={c}>{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {criteria.map((name, i) => (
                                <tr key={name}>
                                  <td>{name}</td>
                                  <td>
                                    <select
                                      aria-label={name + " direction"}
                                      value={directions[i]}
                                      onChange={(e) =>
                                        dir(
                                          directions.map((d, j) =>
                                            i === j ? e.target.value : d,
                                          ),
                                        )
                                      }
                                    >
                                      <option>cost</option>
                                      <option>benefit</option>
                                    </select>
                                  </td>
                                  <td>
                                    <input
                                      aria-label={name + " weight"}
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={weights[i]}
                                      onChange={(e) =>
                                        weight(
                                          weights.map((v, j) =>
                                            i === j
                                              ? Number(e.target.value)
                                              : v,
                                          ),
                                        )
                                      }
                                    />
                                  </td>
                                  {s.groups.slice(1).map((v, j) => (
                                    <td key={j}>
                                      {num(v[keys[i]][i ? "median" : "mean"])}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p>
                          {!id
                            ? t("請選擇已鎖定快照", "Select a snapshot")
                            : !valid
                              ? t(
                                  "兩組須有可用資料，至少一個正權重",
                                  "Two complete groups and positive weights required",
                                )
                              : t(
                                  "權重為 0 即不選用",
                                  "Zero weight excludes a criterion",
                                )}
                        </p>
                        <div className="actions">
                          {["csv", "xlsx"].map((fmt) => (
                            <button
                              disabled={busy || !valid || !id}
                              key={fmt}
                              onClick={() =>
                                act(
                                  "mcda/export?id=" + id + "&format=" + fmt,
                                  { options: matrix },
                                  "Observed." + fmt,
                                )
                              }
                            >
                              {fmt.toUpperCase()} ↓
                            </button>
                          ))}
                        </div>
                      </article>
                    )}
                  </>
                )}
              </>
            )
          )}
        </section>
      </div>
    </main>
  );
}
