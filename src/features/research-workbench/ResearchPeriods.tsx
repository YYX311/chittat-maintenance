"use client";

import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiV1Error, fetchResearchPeriods, fetchResearchSample, type ResearchPeriod } from "../../api/v1/client";
import type { SamplingReport } from "../../../lib/v1/research-sampling";

export function formatTime(iso: string) {
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0,19).replace("T"," ");
}

function download(report: SamplingReport, id: string, csv: boolean) {
  const columns = ["workerCluster","reviewMinutes","result","group","effort","fatigue","activeMs","idleMs","hiddenMs"] as const;
  const content = csv ? "\ufeff" + [columns.join(","), ...report.rows.map(row =>
    columns.map(key => row[key] ?? "").join(","))].join("\r\n") : JSON.stringify(report,null,2);
  const file = new Blob([content], {type:csv ? "text/csv;charset=utf-8" : "application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "first-review-" + id + (csv ? ".csv" : ".json");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function SampleResults({period, report}: {period:ResearchPeriod; report:SamplingReport}) {
  const reviewed = report.rows.length;
  const returned = report.rows.filter(r => r.result === "return").length;
  const skipped = report.submitted - reviewed - report.pending;
  const pairs = report.rows.filter(r => r.effort !== null && r.fatigue !== null).length;
  const timed = report.rows.filter(r => r.activeMs !== null).length;
  const assigned = report.rows.filter(r => r.group !== null).length;
  const items = [
    ["納入", reviewed, "#126bd5"], ["未覆核", report.pending, "#dd932c"], ["剔除", skipped, "#a4b5cc"]
  ] as const;
  return <>
    <section className="rw-sample-card" aria-label="首次覆核樣本">
      <div className="rw-sample-head">
        <div>
          <h2>{period.title}</h2>
          <p>{formatTime(report.startedAt)} 至 {formatTime(report.cutoff)} · 香港時間 · {new Set(report.rows.map(r=>r.workerCluster)).size} 位師傅</p>
        </div>
        <span className="rw-badge">{period.endedAt ? "已鎖定" : "即時預覽"}</span>
      </div>
      <div className="rw-sample-stats">
        <div>師傅提交<strong>{report.submitted}</strong></div>
        <div>已覆核新單<strong>{reviewed}</strong></div>
        <div>首次退回<strong>{returned}</strong></div>
        <div>首次退回率<strong>{reviewed ? (100*returned/reviewed).toFixed(1)+"%" : "—"}</strong></div>
      </div>
      <div className="rw-sample-strip" aria-hidden="true">
        {items.map(([name,n,color]) => <i key={name} style={{width:(100*n/(report.submitted||1))+"%", background:color}} />)}
      </div>
      <div className="rw-sample-legend">
        {items.map(([name,n,color]) => <span key={name}><i style={{background:color}} />{name} {n}</span>)}
      </div>
      <p>測試或灰度 {report.test}　重複提交 {report.repeat}　期前建單 {report.carryover}　撤回或被取代 {report.withdrawn}</p>
    </section>
    <section className="rw-sample-card">
      <h3>納入的 {reviewed} 宗中，哪些資料可以配對？</h3>
      {([["有操作計時",timed],["有費力與疲倦自評",pairs],["有核對卡分組",assigned]] as const).map(([label,n]) =>
        <div className="rw-sample-meter" key={label}><span>{label}</span>
          <div><i style={{width:(100*n/(reviewed||1))+"%"}} /></div><b>{n} 宗</b>
        </div>)}
      <p>未填自評留空。靜置與背景時間分開記錄，無法據此判斷是否休息。</p>
      {period.endedAt && <div className="rw-sample-download">
        <button type="button" className="rw-btn-primary" disabled={!reviewed} onClick={()=>download(report,period.id,true)}>下載樣本 CSV</button>
        <button type="button" className="rw-btn-ghost" onClick={()=>download(report,period.id,false)}>下載篩選記錄 JSON</button>
      </div>}
    </section>
  </>;
}

export function ResearchSampling({periods}: {periods: ResearchPeriod[]}) {
  const client = useQueryClient();
  const history = periods.filter(p => p.sampling);
  const active = history.find(p => !p.endedAt);
  const [id,select] = useState("");
  const selected = history.find(p => p.id===id) ?? history[0];
  const [dialog,setDialog] = useState<"start"|"finish"|null>(null);
  const [title,setTitle] = useState("");
  const [target,setTarget] = useState("");
  const [previous,setPrevious] = useState<string|null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (dialog) ref.current?.showModal(); },[dialog]);
  const sample = useQuery({
    queryKey:["research","sample",selected?.id,selected?.endedAt],
    queryFn:({signal})=>fetchResearchSample(selected!.id, signal),
    enabled:Boolean(selected),
    refetchInterval:selected && !selected.endedAt ? 20000 : false,
  });
  const update = useMutation({
    mutationFn:()=>fetchResearchPeriods(dialog==="finish" ? {finishId:target} :
      {id:target, previousId:previous, title:title.trim()}),
    onSuccess:(data)=>{
      client.setQueryData(["research","periods"],data);
      select(target);
      setDialog(null);
      void client.invalidateQueries({queryKey:["v1","research"]});
    },
    onError:()=>{void client.invalidateQueries({queryKey:["research","periods"]});},
  });
  function open() {
    update.reset();
    setTarget(active?.id ?? crypto.randomUUID());
    setPrevious(periods[0]?.id ?? null);
    setTitle(active?.title ?? "");
    setDialog(active ? "finish" : "start");
  }
  return <section className="rw-sampling" aria-label="實驗取樣">
    <div className="rw-sample-card rw-sample-head">
      <div><h2>{active ? "正在取樣 · "+active.title : "目前只做日常監測"}</h2>
        <p>{active ? "只納入期間內新建、首次提交並完成首次覆核的維修單。" : "開始取樣後才會納入新單，舊記錄仍可按日期查看。"} </p>
      </div>
      {active && selected?.id !== active.id ?
        <button className="rw-btn-ghost" type="button" onClick={()=>select(active.id)}>查看目前取樣</button> :
        <button className={active ? "rw-btn-ghost":"rw-btn-primary"} type="button" onClick={open}>
          {active ? "結束取樣" : "開始取樣"}
        </button>}
    </div>
    {!selected ? <section className="rw-sample-card">
      <h3>首次交單後，有多少需要退回？</h3>
      <ol className="rw-sample-steps">
        <li><b>開始取樣</b>從按下確認的時間起算</li>
        <li><b>自動篩選</b>每張新單只計首次覆核</li>
        <li><b>結束並下載</b>保留當時的樣本與排除數</li>
      </ol>
    </section> : <div className="rw-sample-layout">
      <aside className="rw-sample-card">
        <h3>取樣時間表</h3>
        {history.map(p => <button key={p.id} type="button" aria-pressed={selected.id===p.id} onClick={()=>select(p.id)}>
          <b>{p.title}</b><span>{formatTime(p.startedAt).slice(0,16)}</span>
          <span>{p.endedAt ? "至 "+formatTime(p.endedAt).slice(0,16) : "取樣中"}</span>
        </button>)}
      </aside>
      <div>
        {sample.isError ? <p role="alert">無法讀取本次樣本。<button className="rw-btn-ghost" onClick={()=>void sample.refetch()}>重試</button></p> :
          sample.data ? <SampleResults period={selected} report={sample.data}/> : <p role="status">正在篩選樣本…</p>}
      </div>
    </div>}
    {dialog && <dialog ref={ref} className="ct-sheet rw-period-dialog" aria-labelledby="rw-period-title"
      onCancel={e=>{e.preventDefault(); if(!update.isPending) setDialog(null);}}>
      <form onSubmit={e=>{e.preventDefault(); if(!update.isPending) update.mutate();}}>
        <h2 id="rw-period-title">{dialog==="start" ? "從現在開始取樣" : "結束「"+title+"」的取樣？"}</h2>
        {dialog==="start" ? <>
          <p>只計期間內新建、首次提交並已覆核的師傅工單。剔除測試、補交及撤回。取樣不會改動前台提示或分組。</p>
          <label>取樣名稱<input autoFocus required maxLength={60} value={title} disabled={update.isPending}
            placeholder="例如 12 月交單觀察" onChange={e=>setTitle(e.target.value)}/></label>
        </> : <p>將鎖定目前收到的資料。尚未覆核的工單及稍後補傳的記錄不會加入這次結果。日常監測會繼續。</p>}
        {update.error && <p role="alert">{update.error instanceof ApiV1Error ? update.error.message : "未能儲存，請檢查連線。"}</p>}
        <footer>
          <button type="button" disabled={update.isPending} onClick={()=>setDialog(null)}>取消</button>
          <button className="ct-next" type="submit" disabled={update.isPending || !title.trim()}>
            {update.isPending ? "儲存中…" : dialog==="start" ? "確認開始" : "結束並鎖定"}
          </button>
        </footer>
      </form>
    </dialog>}
  </section>;
}
