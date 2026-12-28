import React, {useState} from "react";
import { FieldPriority } from "./FieldPriority";
import DailyEffort from "./DailyEffort";
import type { ResearchOverviewV1Response } from "../../api/v1/types";

const count = (n?:number) => n == null ? "—" : n.toLocaleString("zh-HK");
export default function HandoffEvidence({data,training}:{data:ResearchOverviewV1Response;training:boolean}) {
  const {dataHealth:health,officeIntake:office}=data;
  const result=health.firstReview;
  const n=result ? result.passed+result.returned : 0;
  const returned=result?.returned??0;
  const summary=n ? (100*returned/n).toFixed(1).replace(/\.0$/,"")+"%" : "—";
  const [index,select]=useState(0);
  if (!training) return <>
    <section className="handoff-evidence" data-testid="handoff-evidence">
      <FieldPriority data={data} index={index} select={select}/>
      <div className="fp-overview">
        <span>{n ? "已覆核 "+count(n)+" 宗首次提交" : "尚無首次覆核結果"}</span>
        <span>首次退回率 <b>{summary}</b></span>
        <span>師傅補交 <b>{count(office?.resubmissions)} 次</b></span>
        <span>補交通過率 <b>{office?.reviewedReplies?Math.round(office.repliesPassed*100/office.reviewedReplies)+"%":"—"}</b></span>
      </div>
    </section>
    <DailyEffort data={data} index={index}/>
  </>;
  return <section className="handoff-evidence" data-testid="handoff-evidence">
    <div className="handoff-label">
      <h2>首次退回預測</h2><span>已排除標記為測試的工單</span>
    </div>
      <p>預測目標是首次提交後會否被退回。每張工單只記一次結果。</p>
      <div className="handoff-targets">
        <div><span>已有覆核結果</span><strong>{count(result ? n : undefined)}</strong></div>
        <div><span>首次通過</span><strong>{count(result?.passed)}</strong></div>
        <div><span>首次退回</span><strong>{count(result?.returned)}</strong></div>
      </div>
      <p className="handoff-caption">這是業務統計。只有配對完成並鎖定的研究樣本可供匯出。</p>
  </section>;
}
