import React from "react";
import type {ResearchOverviewV1Response} from "../../api/v1/types";
import {effortByDay,effortCsv} from "./effort-by-day";
import {saveCsv} from "./FieldPriority";

export default function DailyEffort({data,index}:{data:ResearchOverviewV1Response;index:number}) {
  const report=data.dataHealth.dailyEffort;
  if(!report)return null;
  const result=effortByDay(report);
  const active=result.profiles[index];
  const readings={
    sparse:"至少 5 個日期同時有評分和首次覆核，才比較兩者的關係。",
    constant:"部分權重下，分數沒有變化，無法比較相關性。",
    sensitive:"換一組權重，相關方向會改變。",
    positive:"三組權重下，交接分數較高的日子，自評也傾向較費力。",
    negative:"三組權重下，交接分數較高的日子，自評反而傾向較輕鬆。",
    flat:"三組權重下的等級相關均接近零。"
  };
  return <section className="handoff-evidence ef" data-testid="daily-effort">
    <div className="fp-head">
      <div><b className="fp-kicker">師傅自評 · 每日一題</b><h2>交接要改得多，填單也更費力嗎？</h2></div>
      {result.visible>0 && <button className="rw-btn-ghost" type="button" onClick={()=>
        saveCsv(effortCsv(report),"effort-by-day-"+data.rangeFrom+"_"+data.rangeTo+".csv")}>匯出按日對照 CSV</button>}
    </div>
    <div className="ef-line">
      <div>收到 <strong>{report.responses}</strong> 份評分</div>
      {report.mean!==null && <div>平均費力 <strong>{report.mean.toFixed(2)}</strong> / 5（{result.visible} 份）</div>}
      <span>登出時自願評分，1 分很輕鬆，5 分很費力。每天滿 3 份，翌日才顯示均值。</span>
    </div>
    {result.visible>0 && <>
      <div className="ef-pairs">
        <div>
          <b>{active.name} · {result.n} 天可對照</b>
          <p>按提交日統計退回率和代改率，沿用上方權重。每天只比較一次，不能推論個人感受或因果。</p>
          {result.n>=result.minDays && <div className="ef-rho">
            {result.profiles.map(p=><span key={p.id}>{p.name} ρ <b>{p.rho?.toFixed(2)??"—"}</b></span>)}
          </div>}
          <p>{readings[result.direction]}</p>
        </div>
        <div className="ef-chart" aria-label="最近五個有評分的日期" role="group">
          <div><span>提交日</span><span>交接分 / 100</span><span>費力 / 5</span></div>
          {active.days.slice(-5).reverse().map(d=><div key={d.day}>
            <span>{d.day.slice(5).replace("-","/")}</span>
            <b><i aria-hidden="true" style={{width:(d.score??0)+"%"}}/>{d.score?.toFixed(1)??"—"}</b>
            <b><i aria-hidden="true" style={{width:d.mean*20+"%"}}/>{d.mean.toFixed(2)}</b>
          </div>)}
        </div>
      </div>
    </>}
  </section>;
}
