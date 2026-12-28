import React from "react";
import type { ResearchOverviewV1Response } from "../../api/v1/types";
import { fieldPriority, fieldPriorityCsv } from "./field-priority";

export function saveCsv(csv:string|null, fileName:string) {
  if (!csv) return;
  const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FieldPriority({data,index,select}: {data:ResearchOverviewV1Response;index:number;select:(i:number)=>void}) {
  const evidence = data.dataHealth.fieldEvidence;
  const result = evidence && fieldPriority(evidence);
  const profile = result?.scenarios[index];
  const available = !!profile?.rows.length;
  const partial = evidence && evidence.returned > evidence.codedReturns;
  const status = result?.status;
  const message = status === "changed" ? "改變權重後，排首位的欄位會改變。" :
    status === "stable" ? "三種權重下，排首位的欄位相同。" :
    status === "tied" ? "三種權重下，並列首位的欄位相同。" :
    status === "single" ? "只有一個欄位有記錄，暫不比較排名。" : "";
  return <div className="fp" data-testid="field-priority">
    <div className="fp-head">
      <div><b className="fp-kicker">MCDA · 首次交接</b>
        <h2>哪些欄位最值得先改善？</h2></div>
      {available && <button type="button" className="rw-btn-ghost" onClick={()=>saveCsv(fieldPriorityCsv(data),"handoff-mcda-"+data.rangeFrom+"_"+data.rangeTo+".csv")}>匯出三組結果 CSV</button>}
    </div>
    {!evidence || !result || !profile ? <p role="status">欄位統計暫不可用。</p> :
      <>
      {!available && <p className="fp-empty">{!evidence.reviewed ? "這段時間尚無首次覆核結果。" :
        partial ? "已有退回，但沒有可對應的欄位記錄。" : "首次覆核未見可統計的退回或代改欄位。"}
        {" "}有欄位記錄後，系統會按退回和代改的比例自動比較。</p>}
        <div className="fp-controls">
          <div className="fp-options" role="group" aria-label="交接改善權重">
            {result.scenarios.map((s,i)=><button type="button" key={s.id}
              onClick={()=>select(i)} aria-pressed={index===i}>{s.name}</button>)}
          </div>
          <div className="fp-legend">
            <span>退回師傅 <b>{profile.returned}%</b></span>
            <span>維修部代改 <b>{profile.corrected}%</b></span>
          </div>
        </div>
        {available && <div aria-live="polite" aria-atomic="true">
          <div className="fp-grid fp-titles" aria-hidden="true">
            <span>欄位</span><span>加權分數 · 0–100</span><span>退回</span><span>代改</span>
          </div>
          <ol className="fp-list" aria-label="按欄位列出改善優先分及相關工單數">
            {profile.rows.filter(r=>r.rank<=5).map(r=><li className="fp-grid" key={r.key}>
              <div className="fp-field"><span>{r.rank}</span>{r.label}</div>
              <div className="fp-score">
                <div aria-hidden="true"><i style={{width:r.fromReturn+"%"}}/><i style={{width:r.fromCorrection+"%"}}/></div>
                <b>{r.score<0.05?"<0.1":r.score.toFixed(1)} 分</b>
              </div>
              <div className="fp-count"><span>退回 </span>{r.returned} 宗</div>
              <div className="fp-count"><span>代改 </span>{r.corrected} 宗</div>
            </li>)}
          </ol>
          <p className="fp-note">{partial ? "退回中只有 "+evidence.codedReturns+" / "+evidence.returned+" 宗有欄位記錄，僅列已記錄部分。" : message}
            {evidence.reviewed<10?" 樣本少，僅供初步查看。":""}
            {profile.rows.some(r=>r.rank>5)?" 畫面列前五名，CSV 包含全部欄位。":""}</p>
        </div>}
        {available && <p className="fp-method">按 {evidence.reviewed} 宗首次覆核計算兩項比例，再按權重加總。每單同一欄位只計一次，分數越高越值得跟進。</p>}
      </>}
  </div>;
}
