"use client";
import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import type { Sample, Row } from "../../../lib/v1/lab-data";
import { read } from "./lab-api";
import Health from "./Health";
import { Factors,Training } from "./Behavior";
const Studio = dynamic(() => import("./Studio"), { ssr: false });
import "./lab.css";
const Chart = dynamic(() => import("./Chart"), { ssr: false });
import { views } from "../../../src/features/research-workbench/views";
import Statistics from "./Statistics";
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
type Snapshot = {
  id: string;
  created_at: string;
  digest: string;
  scope: string;
  protocol: string;
  source_id: string | null;
};
type Catalog = {
  versions: {
    id: string;
    stage: string;
    version: number;
    config: Record<string, string>;
  }[];
  snapshots: Snapshot[];
  ready: boolean;
  mcdaEnabled?: boolean;
};

export default function ResearchPanel({tab, navigate, selection, remember, en}: {
  tab:number; navigate:(index:number)=>void; selection?:string;
  remember:(id:string)=>void; en:boolean;
}) {
  const [cat, set] = useState<Catalog>(),
    [id, choose] = useState("");
  const [sample, show] = useState<Sample | null>(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [loading, load] = useState(true);
  const [lock, setLock] = useState<number[]>([0, 0, 0, 0]);
  const [approved, approve] = useState(false);
  const seq = useRef(0);
  const t = (a: string, b: string) => (en ? b : a);
  const tabs = views.map(v=>en?v[3]:v[2]);
  const p = cat?.versions[0],
    stage = phases.indexOf(p?.stage ?? "");
  const phase = (s: string) => (en ? s : label[phases.indexOf(s)]);
  async function refresh(selection?: string) {
    const ticket = ++seq.current;
    load(true);
    warn("");
    show(null);
    try {
      const c: Catalog = await read("protocols");
      const live = c.versions[0]?.stage === "pilot";
      const frozen=c.snapshots.find(s=>s.protocol===c.versions[0]?.id && s.scope===c.versions[0]?.stage);
      const key =
        selection ?? (tab===17 && live ? frozen?.id : undefined) ??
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
        remember(key);
        show(data);
      }
    } catch (e) {
      if (ticket === seq.current) warn(String(e));
    } finally {
      if (ticket === seq.current) load(false);
    }
  }
  useEffect(() => {
    void refresh(selection || undefined);
    return () => { seq.current++; };
  }, []);
  useEffect(()=>{
    if(tab===17 && cat && !id && stage===2){
      const locked=cat.snapshots.find(s=>s.protocol===p?.id && s.scope==="pilot");
      if(locked)void refresh(locked.id);
    }
  },[tab,cat,id,stage,p?.id]);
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
  const behaviorProps={id,sample,navigate,en,mcdaEnabled:cat?.mcdaEnabled!==false};
  const compact=tab===7||tab===17;
  if(compact && !loading && !sample?.rows.length && !error)return null;
  const menu = (i: number) => <button onClick={()=>navigate(i)}>{tabs[i]} →</button>;
  const captions = en
    ? ["Reviewed", "First returns", "Display / eligible", "Effort · median"]
    : ["有效工單", "首次退回率", "提示展示率", "心智努力中位數"];
  return (
    <div className="lab">
      <div className="layout">
        <section>
          {compact ? sample && <div className="study-scope">
            <b>{id?"已鎖定研究樣本":"試點研究樣本"} · V{sample.protocol.version} · {sample.rows.length} 宗</b>
            <span>截至 {date(sample.cutoff)} · 獨立於上方日曆</span>
          </div> : <header>
            <div>
              <small>
                {t("自願參與樣本", "Voluntary sample")} /{" "}
                {id && sample && tab!==1 && tab!==9 && tab!==10
                  ? "V"+sample.protocol.version+" · "+phase(sample.protocol.stage)+" · "+date(sample.cutoff)
                  : p
                  ? "V" + p.version + " · " + phase(p.stage)
                  : t("尚未開始", "Not started")}
              </small>
              <h2>{tabs[tab]}</h2>
            </div>
            {cat && ![1,9,10].includes(tab) && (
              <div className="actions">
                {(cat.snapshots.length>0||stage===2) && <select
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
                </select>}
                <button disabled={busy || loading} onClick={() => refresh(id||undefined)}>
                  {t("更新", "Refresh")}
                </button>
              </div>
            )}
          </header>}
          {error && <p role="alert">{compact ? (sample ? "未能匯出研究資料" : "未能載入研究樣本") : error} {compact && <button onClick={()=>refresh(id||undefined)}>重試</button>}</p>}
          {loading ? (
            <p role="status">{t("讀取資料中…", "Loading…")}</p>
          ) : (
            cat && (
              <>
                {tab===7 ? <Factors {...behaviorProps} exporting={busy}
                  exportStudy={id && sample?.protocol.config.notice==="voluntary-v1" ? ()=>{
                    if(window.confirm(t("匯出包含化名工單、操作和自評的完整研究包？請確認用途及保存安排。","Export the full study including pseudonymous orders, actions and ratings? Confirm permission and retention.")))
                      void act("snapshots/export?id="+encodeURIComponent(id),undefined,"research-"+id.slice(0,8)+".zip");
                  }:undefined}/> : tab===17 ?
                  <Training {...behaviorProps} busy={busy} download={()=>{
                    if(id && window.confirm(t("確認已獲准匯出此資料作研究，並會限制存取。","Confirm permission to export these research data and restrict access.")))
                      void act("training/export?id="+encodeURIComponent(id),{},"first-review-"+id.slice(0,8)+".zip");
                  }}/> : tab===10||tab===11 ? (
                  <Health participation={tab === 10} en={en} sample={sample} />
                ) : tab === 8 ? (
                  !id||!sample ? <article><h3>{t("請先選擇鎖定快照","Select a frozen sample")}</h3>{menu(9)}</article> :
                    cat.mcdaEnabled===false?<p>{t("綜合分析已停用","MCDA disabled")}</p>:
                    <Studio key={id} id={id} sample={sample} en={en} api={read} />
                ) : tab === 1 ? (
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
                                  "研究採集尚未就緒",
                                  "Adaptive mode unavailable",
                                )}
                          </p>
                          <small>
                            {t(
                              "工人與覆核人須各自自願加入。轉正式期須重新加入。",
                              "Workers and reviewers opt in independently and rejoin for formal observation.",
                            )}
                          </small>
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
                                  "推斷條件 · 轉正式前須鎖定全部門檻。",
                                  "Post-pilot thresholds. Lock all four limits before formal observation.",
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
                                    id: p!.id,
                                    stage: p!.stage,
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
                            act("snapshots", { id: p!.id, stage: p!.stage })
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
                            window.confirm(
                              t(
                                "僅匯出結構化方案欄位與化名資料。請確認用途及保存安排。",
                                "Confirm permitted use and retention of pseudonymous records and structured protocol fields.",
                              ),
                            ) &&
                            act(
                              "snapshots/export?id=" + x.id,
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
                      {
                        cat.versions.find((v) => v.id === sample.protocol.id)
                          ?.config.title
                      }{" "}
                      · {date(sample.cutoff)} HKT
                    </p>
                    {tab === 0 && (
                      <article>
                        <strong>{id ? t("鎖定快照", "Frozen snapshot") : t("試點即時資料", "Live pilot")} · V{sample.protocol.version}</strong>
                        <p>{date(sample.protocol.started_at)} — {date(sample.cutoff)} HKT</p>
                        <p>{t("首次通過率", "First pass")} {rate(n-rows.filter(r=>r.returned).length,n)}
                          {" · "}{t("問卷回覆", "Survey responses")} {s.answered} / {s.invited}
                          {" · "}{t("待覆核", "Pending")} {f.pending}</p>
                        <div className="actions">{menu(2)}{menu(7)}</div>
                      </article>
                    )}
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
                        {[0, 6, 18].includes(tab) &&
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
                        {tab === 18 && <>{stats()}<Statistics sample={sample} en={en}/></>}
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
                    {[0, 18].includes(tab) && (
                      <p>
                        {t(
                          "相同順序、項目數、核對項及時段下，兩組可比較宗數",
                          "Matched support by order, items, flags and time",
                        )}{" "}
                        {s.overlap.join(" / ")} ·{" "}
                        {t("只描述關聯，不推斷因果。", "Associations only.")}
                      </p>
                    )}
                  </>
                )}
              </>
            )
          )}
        </section>
      </div>
    </div>
  );
}
