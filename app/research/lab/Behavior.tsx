"use client";
import { useState, useMemo } from "react";
import type { Sample } from "../../../lib/v1/lab-data";
import { behaviorSensitivity,effortContrast,signalFields,signalSummary } from "../../../lib/v1/behavior-factors";
import { trainingSummary } from "../../../lib/v1/lab-training";
import "./behavior.css";

type Props={sample:Sample|null; id:string; en:boolean; navigate:(i:number)=>void; mcdaEnabled?:boolean; exportStudy?:()=>void; exporting?:boolean};
const fmt=(n:number|null)=>n==null?"—":Number(n.toFixed(1)).toString();
const pct=(n:number,d:number)=>d?fmt(n*100/d)+"%":"—";
type T=(zh:string,en:string)=>string;

function signalLabels(t:T){
  return [
    [t("填寫受阻","Blocked"),t("校驗攔截","Validation blocks"),t("按下一步或提交時被校驗攔下。只能反映表單阻力，不能推定能力。","Blocked on validation. This may signal friction, not ability.")],
    [t("反覆修改","Re-entry"),t("清空後重填","Field refills"),t("已填欄位清空後再輸入。更正或資料更新都可能發生。","A cleared field was re-entered. Updates need not be errors.")],
    [t("回應提示","Response"),t("提示後改動","Post-prompt edits"),t("只看已展示提示的工單，統計同一核對節點的修改。展示不等於讀懂。","Edits at the same displayed check. Display alone cannot establish comprehension.")],
    [t("填單費力","Effort"),t("本人自評 · 1–9","Self-report · 1–9"),t("提交後本人評估投入的心力。分數越高越費力，沒有回答就留空。","Self-rated mental effort after submission. Higher means more effort. Missing stays missing.")],
    [t("當下疲勞","Fatigue"),t("本人自評 · 1–7","Self-report · 1–7"),t("提交後本人回報當下疲勞。長時間停留可能是現場工作，不能代替自評。","Self-rated fatigue. Long pauses may reflect field work and cannot substitute for ratings.")],
    [t("覆核修正","Corrections"),t("維修部修改欄位","Office corrections"),t("只統計首次通過前維修部修改的不同欄位。退回單另計，不補零。","Distinct fields corrected before first approval. Returns are excluded, never zero-filled.")],
  ];
}

export function Factors(props:Props){
  const {en,sample}=props;
  const t:T=(a,b)=>en?b:a;
  const [index,pick]=useState(0);
  const [focus,chooseFocus]=useState(0);
  const labels=signalLabels(t);
  const signals=useMemo(()=>signalFields.map(k=>signalSummary(sample?.rows??[],k)),[sample]);
  const a=signals[index];
  const outcomes=useMemo(()=>[0,1].map(value=>signalSummary(
    (sample?.rows??[]).filter(r=>r.returned===value),signalFields[index])),[sample,index]);
  const comparison=useMemo(()=>behaviorSensitivity(sample??{rows:[]}),[sample]);
  const result=comparison.profiles[focus];
  const names=[t("均衡","Balanced"),t("重視操作","Interaction"),t("重視感受","Experience")];
  const reading={
    insufficient:t("每組至少需要 5 宗完整記錄及兩位師傅。","Each group requires five complete records and two workers."),
    "no-overlap":t("兩組工單條件沒有重疊，分數只供描述。","No common support. Scores are descriptive only."),
    tie:t("三種權重下兩組分數均接近。","Both groups score similarly across profiles."),
    mixed:t("部分權重下分差接近零。","Some profiles give near-zero differences."),
    reversal:t("改變權重後，兩組的高低次序會反轉。","Changing weights reverses the ordering."),
    higher:t("三種權重下，有提示組的負擔分都較高。","Higher scores with a prompt for all three profiles."),
    lower:t("三種權重下，有提示組的負擔分都較低。","Lower scores with a prompt for all three profiles.")
  }[comparison.stability];
  const contrast=useMemo(()=>effortContrast(sample?.rows??[],signalFields[index]),[sample,index]);
  const rating=index===3||index===4;
  const groups=result.groups;
  const shown=[t("未展示","Not shown"),t("已展示","Shown")];

  return <div className="be">
    <div className="be-sheet">
      <div className="be-heading"><h3>{t("操作和感受，怎樣量度？","How do we measure behavior and effort?")}</h3>
      <span>{t("首次覆核","First reviews")} · {sample?sample.rows.length:"—"}</span></div>
      <div className="be-signals">
        {labels.map(([name,source],i)=><button type="button" key={i} aria-pressed={index===i} onClick={()=>pick(i)}>
          <strong>{name}</strong><span>{source}</span></button>)}
      </div>
      <div className="be-chart">
        <div><span className="be-eyebrow">{index===5?t("維修部","Office"):t("維修人員","Technician")} / {labels[index][0]}</span>
          <h3>{rating?t("平均自評","Mean rating"):t("曾出現的比例","Orders affected")}　{rating?fmt(a.mean):pct(a.count,a.valid)}</h3>
          <p>{labels[index][2]}</p>
          <span>{t("有記錄","Recorded")} {a.valid} / {a.total}　{t("缺失","Missing")} {a.total-a.valid}</span>
        </div>
        {a.valid?<div className="be-hist" role="group" aria-label={t("工單分布","Order counts")}>{a.values.map((v,i)=><div key={i}>
          <b>{v}</b><div><i style={{height:(100*v/Math.max(...a.values))+"%"}}/></div>
          <span>{rating?i+1:i===3?"3+":i}{rating?t(" 分"," pts"):t(" 次","×")}</span></div>)}</div>:
          <div className="be-empty">{t("尚無可用記錄","No measured values")}</div>}
      </div>
      {contrast && <div className="be-pair">
        <b>{index===0?t("受阻時，填單更費力嗎？","More effort with a block?"):t("重填時，填單更費力嗎？","More effort with re-entry?")}</b>
        {contrast.some(c=>c.total)?contrast.map(c=><div key={String(c.present)}>
          <span>{c.present?t("有","With"):t("無","Without")}</span>
          <div className="be-track">{c.mean!=null&&<i className={c.present?"be-c0":"be-c1"} style={{width:100*c.mean/9+"%"}}/>}</div>
          <span>{fmt(c.mean)} / 9 · {t("已答","Rated")} {c.n}/{c.total}</span>
        </div>):<span>{t("待配對提交後的費力自評","Awaiting paired effort ratings")}</span>}
        {contrast.some(c=>c.total&&c.mean==null)&&<span>{t("每組至少 5 宗作答、2 位師傅才顯示均值。","Means require 5 ratings and 2 technicians per group.")}</span>}
      </div>}
      {index!==5 && <div className="be-outcome">
        {outcomes.map((v,i)=><div key={i}>
          <strong>{i?t("首次退回","Returned"):t("首次通過","Passed")}</strong>
          <span>{rating?t("平均自評","Mean rating"):t("出現比例","Affected")} {rating?fmt(v.mean):pct(v.count,v.valid)} · n={v.valid}</span></div>)}
      </div>}
    </div>
    {props.mcdaEnabled!==false && <div className="be-sheet">
      <div className="be-heading"><div><h3>{t("有提示和沒提示，填單負擔差多少？","How does form burden vary by prompt display?")}</h3>
      <span>{t("多準則分析 MCDA · 越低表示負擔越小","MCDA · Lower means less burden")}</span></div>
      </div>
      <div className="be-sensitivity" role="group" aria-label={t("填單負擔權重","Burden weights")}>
        {comparison.profiles.map((p,i)=><button type="button" key={p.profile} onClick={()=>chooseFocus(i)} aria-pressed={focus===i}>
          {names[i]}{p.delta!==null&&<b>{p.delta>=0.05?"+":""}{(Math.abs(p.delta)<0.05?0:p.delta).toFixed(1)}</b>}
        </button>)}
      </div>
      <div className="be-key">{[t("曾受阻","Blocked"),t("曾重填","Refilled"),t("填單費力","Effort"),t("當下疲勞","Fatigue")].map((label,i)=>
        <span key={i}><i className={"be-c"+i}/>{label} {result.weights[i]}%</span>)}</div>
      {groups.map((g,i)=><div key={i} className="be-group">
        <div><b>{shown[i]}</b><span>{t("四項齊全","Complete")} {g.n}/{g.eligible}</span></div>
        <div><div className="be-track">{g.parts?.map((v,j)=><i key={j} className={"be-c"+j} style={{width:v+"%"}}/>)}</div>
        {g.raw&&<span>{t("受阻","Blocked")} {pct(g.raw[0],1)}　{t("重填","Refilled")} {pct(g.raw[1],1)}　{t("費力","Effort")} {fmt(g.raw[2])}/9　{t("疲勞","Fatigue")} {fmt(g.raw[3])}/7</span>}</div>
        <strong>{fmt(g.burden)}<small> /100</small></strong>
      </div>)}
      <p>{reading} {t("分差為已展示減未展示，僅作描述。展示不明","Difference is shown minus not shown. Descriptive only. Unknown display")} {result.unknownExposure} {t("宗。","orders.")}</p>
      {props.exportStudy && <div className="be-foot"><button type="button" disabled={props.exporting} onClick={props.exportStudy}>
        {t("匯出鎖定研究資料 ZIP","Export frozen research ZIP")}</button></div>}
    </div>}
  </div>
}

type TrainingProps=Props & {busy:boolean;download:()=>void};
export function Training(props:TrainingProps){
  const {sample,id,en,busy,download}=props;
  const t:T=(a,b)=>en?b:a;
  const s=useMemo(()=>sample?trainingSummary(sample):null,[sample]);
  const ready=Boolean(id&&s?.count&&sample?.protocol.config.notice==="voluntary-v1"&&["pilot","formal"].includes(sample.protocol.stage));
  return <div className="be">
    <div className="be-sheet">
      <span className="be-eyebrow">{t("監督學習 · 首次提交時預測","Supervised learning · At first submission")}</span>
      <h3>{t("這張工單會被首次退回嗎？","Will this order be returned at first review?")}</h3>
      <div className="be-flow">
        {[[t("師傅提交前","Before submission"),t("操作及工單特徵","Form and order signals")],
          [t("維修部首次覆核","First office review"),t("退回 1 ／ 通過 0","Return 1 / Pass 0")],
          [t("候選資料","Candidate data"),s?s.count+" "+t("宗","orders"):"—"]].map(([x,y])=><div key={x}><span>{x}</span><b>{y}</b></div>)}
      </div>
      {s&&<><div className="be-track" aria-hidden="true"><i className="be-c1" style={{width:(100*s.confirmed/(s.count||1))+"%"}}/><i className="be-c2" style={{width:(100*s.returned/(s.count||1))+"%"}}/></div>
        <p>{t("通過","Passed")} {s.confirmed}　{t("退回","Returned")} {s.returned}　{t("缺少操作訊號","No signals")} {s.excluded.noSignals}　{t("格式異常","Invalid")} {s.excluded.invalid}</p>
        {(!s.returned||!s.confirmed||s.days<2)&&<p>{t("資料尚未涵蓋兩類結果或不同日期，請先補足觀察再評估模型。","Collect both outcomes across multiple days before evaluating a model.")}</p>}</>}
    </div>
    <div className="be-sheet">
      <div className="be-heading"><h3>{t("輸入欄位與覆蓋率","Input coverage")}</h3><span>{t("有值宗數 / 候選宗數","Observed / candidates")}</span></div>
      <div className="be-features">{Object.entries({itemCount:t("工作項目數","Items"),flagCount:t("核對項目數","Flags"),validationBlocks:t("校驗攔截","Blocks"),refillCount:t("重填次數","Refills"),activeTimeBand:t("活躍時間分組","Active time band"),offline:t("核對時離線","Offline")}).map(([key,label])=>
        <div key={key}><b>{label}</b><span>{s?(s.count-s.missing[key])+" / "+s.count:"—"}</span></div>)}</div>
      <p>{t("自評、覆核後資料及 MCDA 分數不放入預測欄位。開啟綜合分析時，資料說明另附均衡權重的群組結果。","Self-reports, review data and MCDA scores stay out of predictors. When enabled, the manifest includes balanced group comparisons.")}</p>
      <div className="be-foot">
        <button data-testid="training-download" disabled={!ready||busy} className="primary" onClick={download}>{busy?t("準備中…","Preparing…"):t("下載候選資料包","Download candidate ZIP")}</button></div>
      <p>{t("僅限鎖定快照 · JSONL 樣本、資料說明與校驗碼。訓練前須另核對使用授權。","Frozen data only · JSONL, manifest and checksums. Verify permission before training.")}</p>
    </div>
  </div>
}
