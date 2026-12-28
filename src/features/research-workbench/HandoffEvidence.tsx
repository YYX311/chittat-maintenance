import React from "react";
import type { ResearchOverviewV1Response } from "../../api/v1/types";

const count = (n?:number) => n == null ? "—" : n.toLocaleString("zh-HK");
export default function HandoffEvidence({data,training}:{data:ResearchOverviewV1Response;training:boolean}) {
  const {dataHealth:health,officeIntake:office}=data;
  const result=health.firstReview;
  const n=result ? result.passed+result.returned : 0;
  const returned=result?.returned??0;
  const summary=n ? (100*returned/n).toFixed(1).replace(/\.0$/,"")+"%" : "—";
  return <section className="handoff-evidence" data-testid="handoff-evidence">
    <div className="handoff-label">
      <h2>{training?"首次退回預測":"首次提交後，有多少要重做？"}</h2>
      <span>已排除標記為測試的工單</span>
    </div>
    {training ? <>
      <p>預測目標是首次提交後會否被退回。每張工單只記一次結果。</p>
      <div className="handoff-targets">
        <div><span>已有覆核結果</span><strong>{count(result ? n : undefined)}</strong></div>
        <div><span>首次通過</span><strong>{count(result?.passed)}</strong></div>
        <div><span>首次退回</span><strong>{count(result?.returned)}</strong></div>
      </div>
      <p className="handoff-caption">這是業務統計。只有配對完成並鎖定的研究樣本可供匯出。</p>
    </> : <>
      <div className="handoff-results">
        <div><strong>{summary}</strong><span>首次退回率</span></div>
        <div>
          <div className="handoff-totals"><span>通過 {count(result?.passed)} 宗</span><span>退回 {count(result?.returned)} 宗</span></div>
          <div className="handoff-bar" aria-hidden="true">{n>0&&<><i style={{width:(100*(n-returned)/n)+"%"}}/><i style={{width:(100*returned/n)+"%"}}/></>}</div>
          <span>{n?"已覆核 "+count(n)+" 宗首次提交":"這段時間尚無首次覆核結果"}</span>
        </div>
      </div>
      <div className="handoff-targets">
        <div><span>師傅補交</span><strong>{count(office?.resubmissions)} <small>次</small></strong></div>
        <div><span>維修部改動欄位</span><strong>{count(health.officeCorrections)} <small>次</small></strong></div>
        <div><span>補交通過率</span><strong>{office?.reviewedReplies?Math.round(office.repliesPassed*100/office.reviewedReplies)+"%":"—"}</strong></div>
      </div>
      <p className="handoff-caption">同一工單可多次補交。改動次數反映額外操作，無法單獨判斷填單是否費力。</p>
    </>}
  </section>;
}
