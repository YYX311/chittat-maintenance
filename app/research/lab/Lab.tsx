"use client";

import { useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  fetchResearchPeriods,
  fetchResearchSample,
} from "../../../src/api/v1/client";
import { sessionFetch } from "../../../src/session-fetch";
import { simulation, summarize } from "../../../lib/v1/research-lab";
import type { SamplingReport } from "../../../lib/v1/research-sampling";
import s from "./lab.module.css";

const percent = (rate: number | null) =>
  rate === null ? "—" : (100 * rate).toFixed(1) + "%";
const date = (iso: string) =>
  new Date(iso).toLocaleString("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    dateStyle: "medium",
    timeStyle: "short",
  });

function Archive({ id }: { id: string }) {
  const [status, setStatus] = useState("");
  async function download() {
    setStatus("正在匯出…");
    try {
      const response = await sessionFetch("/api/v1/research/lab/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = "Research_" + id + ".zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      setStatus("");
    } catch {
      setStatus("匯出失敗，請確認登入狀態後重試。");
    }
  }
  return (
    <div>
      <button disabled={status === "正在匯出…"} onClick={download}>
        匯出研究檔案 ZIP
      </button>{" "}
      <span role="status">{status}</span>
    </div>
  );
}

function Dashboard({ report, id }: { report: SamplingReport; id?: string }) {
  const {
    flow: f,
    balanced,
    workers,
    overall,
    groups,
    measures: m,
  } = summarize(report);
  const [scale, setScale] = useState<"effort" | "fatigue">("effort");
  const bins = Array.from(
    { length: scale === "effort" ? 9 : 7 },
    (_, i) => report.rows.filter((r) => r[scale] === i + 1).length,
  );
  return (
    <>
      <p>
        {date(report.startedAt)} — {date(report.cutoff)} · 香港時間
      </p>
      <div className={s.metrics}>
        <section>
          已覆核首單<strong>{overall.n}</strong>
          <small>{workers} 位維修人員</small>
        </section>
        <section>
          首次退回率<strong>{percent(overall.rate)}</strong>
          <small>
            {overall.returned} 退回 / {overall.n} 已覆核
          </small>
        </section>
        <section>
          心智努力中位數<strong>{m.effort.median ?? "—"}</strong>
          <small>1–9 分 · {m.effort.n} 份回答</small>
        </section>
        <section>
          覆核等待中位數<strong>{m.reviewMinutes.median ?? "—"}</strong>
          <small>分鐘 · {overall.n} 宗</small>
        </section>
      </div>
      {!overall.n && <p>暫無已覆核首單，待覆核工單不計入退回率。</p>}
      <div className={s.grid}>
        <section>
          <h2>核對卡分配與首次退回</h2>
          <p>按分配記錄分組 · 退回 / 已覆核</p>
          {groups.map((g) => (
            <div className={s.bar} key={String(g.group)}>
              <span>
                {g.group === "check"
                  ? "核對組"
                  : g.group === "control"
                    ? "對照組"
                    : "未知"}
              </span>
              <div>
                <i style={{ width: percent(g.rate ?? 0) }} />
              </div>
              <b>
                {g.returned}/{g.n}　{percent(g.rate)}
              </b>
            </div>
          ))}
          <small>
            分配記錄無法確認實際展示或閱讀。組間差異只供描述，不能推論因果。
          </small>
        </section>
        <section>
          <div className={s.line}>
            <h2>認知評分分布</h2>
            <select
              aria-label="評分量表"
              value={scale}
              onChange={(e) =>
                setScale(e.target.value === "effort" ? "effort" : "fatigue")
              }
            >
              <option value="effort">心智努力</option>
              <option value="fatigue">疲勞程度</option>
            </select>
          </div>
          <div className={s.hist}>
            {bins.map((n, i) => (
              <div key={i}>
                <b>{n}</b>
                <i style={{ height: (76 * n) / Math.max(1, ...bins) }} />
                {i + 1}
              </div>
            ))}
          </div>
          <small>
            橫軸為分數 · {m[scale].n} 份回答 · 缺失 {m[scale].missing} · 中位數{" "}
            {m[scale].median ?? "—"}
          </small>
        </section>
        <section>
          <h2>樣本核對</h2>
          <p>
            {f.submitted} 次提交 ＝ {f.reviewed} 已覆核 ＋ {f.pending} 待覆核 ＋{" "}
            {f.excluded} 排除
          </p>
          {!balanced && <b role="alert">數量不符，已停用匯出。</b>}
          {[
            ["測試工單", f.test],
            ["重複提交", f.repeat],
            ["取樣前建立", f.carryover],
            ["撤回或被替代", f.withdrawn],
          ].map(([label, n]) => (
            <div className={s.row} key={label}>
              {label}
              <b>{n}</b>
            </div>
          ))}
        </section>
        <section>
          <h2>資料完整度與操作時間</h2>
          <p>以 {overall.n} 宗已覆核首單為基準，缺失值不計入中位數。</p>
          <table>
            <thead>
              <tr>
                <th>指標</th>
                <th>有效</th>
                <th>缺失</th>
                <th>中位數</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries({
                effort: "心智努力",
                fatigue: "疲勞程度",
                activeMs: "操作",
                idleMs: "靜置",
                hiddenMs: "背景",
              }).map(([key, label]) => {
                const { n, missing, median } = m[key];
                return (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>{n}</td>
                    <td>{missing}</td>
                    <td>
                      {median === null
                        ? "—"
                        : key.endsWith("Ms")
                          ? (median / 1000).toFixed(1) + " 秒"
                          : median}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
      {id && balanced && (
        <section>
          <div className={s.line}>
            <div>
              <h2>已鎖定研究檔案</h2>
              <p>
                含化名觀測表、品質報告、校驗值與 Python 核對腳本。僅供內部核查。
              </p>
            </div>
            <Archive key={id} id={id} />
          </div>
        </section>
      )}
    </>
  );
}

function Center() {
  const [choice, setChoice] = useState("");
  const periods = useQuery({
    queryKey: ["periods"],
    queryFn: ({ signal }) => fetchResearchPeriods(undefined, signal),
  });
  const locked =
    periods.data?.periods.filter((p) => p.sampling && p.endedAt) ?? [];
  const demo = choice === "demo";
  const selected = locked.find((p) => p.id === choice) ?? locked[0];
  const sample = useQuery({
    queryKey: ["snapshot", selected?.id],
    enabled: !!selected && !demo && !periods.isError,
    queryFn: ({ signal }) => fetchResearchSample(selected.id, signal),
  });
  if (periods.isError)
    return (
      <section role="alert">
        無法讀取研究資料。請在研究工作台以研究管理員身分登入。{" "}
        <button onClick={() => periods.refetch()}>重試</button>
      </section>
    );
  if (!periods.data) return <p>正在載入研究檔案…</p>;
  return (
    <>
      <div className={s.line}>
        <h1>認知與交互行為研究中心</h1>
        <select
          aria-label="研究資料來源"
          value={demo ? "demo" : (selected?.id ?? "")}
          onChange={(e) => setChoice(e.target.value)}
        >
          {!locked.length && <option value="">尚無已鎖定樣本</option>}
          {locked.map((p) => (
            <option key={p.id} value={p.id}>
              已鎖定 · {p.title} · {date(p.startedAt)}
            </option>
          ))}
          <option value="demo">模擬數據 · 30 次提交</option>
        </select>
      </div>
      <details>
        <summary>研究方案　智能核對提示與維修工單首次退回率的關係</summary>
        <p>
          觀察性研究 ·
          first-review-v1。每張新工單只取首次提交及首次覆核。退回率為首次退回數除以首次已覆核數。
        </p>
        <p>
          現有快照未核實新研究的參與資格，亦缺少實際展示與回應記錄。正式採集尚未開放。
        </p>
      </details>
      {demo ? (
        <>
          <aside>模擬數據 · 僅供驗證，不會寫入研究樣本。</aside>
          <Dashboard report={simulation()} />
        </>
      ) : !selected ? (
        <section className={s.empty}>
          <h2>尚無已鎖定樣本</h2>
          <p>
            在研究工作台結束取樣後，可在這裡查看快照。也可先用 30
            次模擬提交核對分析流程。
          </p>
          <button onClick={() => setChoice("demo")}>查看模擬數據</button>
        </section>
      ) : sample.isError ? (
        <p role="alert">
          快照讀取失敗。 <button onClick={() => sample.refetch()}>重試</button>
        </p>
      ) : sample.data ? (
        <Dashboard report={sample.data} id={selected.id} />
      ) : (
        <p>正在讀取快照…</p>
      )}
    </>
  );
}

export default function Lab() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <main className={s.lab}>
        <header>
          <b>RESEARCH LAB</b>
          <a href="/research/lab">← 學術研究中心</a><a href="/research">研究工作台</a>
        </header>
        <Center />
      </main>
    </QueryClientProvider>
  );
}
