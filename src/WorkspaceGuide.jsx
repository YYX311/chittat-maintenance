import React, {useEffect, useRef, useState} from "react";
import "./workspace-guide.css";

const guideKey = account => "ct-intro-v1:"+account.id+":"+account.role;
export function needsGuide(account) {
  try { return localStorage.getItem(guideKey(account)) !== "done"; }
  catch { return true; }
}

function Sheet({title, onClose, children}) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="ct-sheet" ref={ref} aria-label={title}
    onCancel={e=>{e.preventDefault();onClose();}}>
    {children}
  </dialog>;
}

export function WorkspaceGuide({account,t,onClose}) {
  const worker = account.role === "worker";
  const [index,setIndex] = useState(0);
  const title = worker ? t("維修人員使用指引","Field guide") : t("維修部使用指引","Office guide");
  const steps = worker ? [
    [t("新增現場記錄","New field record"),t("填寫並提交","Fill in and submit"),t("從「我的任務」新增記錄","Start in My tasks"),t("填好工作內容、相片和日期後，核對再提交。未完成的記錄可從「草稿」繼續。","Add work items, photos and dates, then review and submit. Resume unfinished records in Drafts.")],
    [t("需您補交","Needs revision"),t("重新提交","Resubmit"),t("按標註修改原欄位","Correct the marked fields"),t("打開「需您補交」，按維修部的要求在原欄位修改，再提交給跟進人。","Open the returned task, edit the marked fields and resubmit to the reviewer.")],
    [t("維修部確認","Office confirmation"),t("下載服務單 PDF","Download PDF"),t("確認後下載服務單","Download after confirmation"),t("維修部正式確認後，在任務詳情下載服務單。已完成的任務可在歷史記錄找到。","Once confirmed, download the PDF from task details. Look in history for completed work.")]
  ] : [
    [t("待領單","Unclaimed"),t("領取並覆核","Claim and review"),t("先領取，再覆核","Claim a task first"),t("「待領單」由同事共用。領取後在「我的任務」跟進，同一宗只由一人處理。","Choose an unclaimed submission from the shared queue. It moves to My tasks for you to handle.")],
    [t("標註欄位","Mark fields"),t("退回補交","Request changes"),t("指出需要補交的地方","Mark what needs changing"),t("在有問題的欄位寫下要求，退回給師傅。師傅補交後，任務會回到目前的跟進人。","Write a request on the affected field. The resubmission goes back to the current reviewer.")],
    [t("確認並更新 INDEX","Confirm and update INDEX"),t("簽發單據","Issue PDFs"),t("確認後到 INDEX 出單","Issue documents in INDEX"),t("核對資料和定價後確認。師傅即可下載服務單，你可在 INDEX 生成報價單及發票。","Verify details and pricing before confirming. The worker can then download the service order and you can issue quotations and invoices in INDEX.")]
  ];
  const finish = () => {
    try { localStorage.setItem(guideKey(account),"done"); } catch { /* private browsing */ }
    onClose();
  };
  const [start,end,heading,detail] = steps[index];
  return <Sheet title={title} onClose={finish}>
    <div className="ct-guide-top"><span>{title} · {index+1} / 3</span><button type="button" onClick={finish}>{t("跳過","Skip")}</button></div>
    <div className="ct-progress" aria-hidden="true">{steps.map((_,i)=><span key={i} data-done={index>=i}/>)}</div>
    <div aria-live="polite" aria-atomic="true">
      <div className="ct-journey"><span>{start}</span><span aria-hidden="true">→</span><strong>{end}</strong></div>
      <h2>{heading}</h2><p>{detail}</p>
    </div>
    <footer>{index>0&&<button type="button" onClick={()=>setIndex(index-1)}>{t("上一步","Back")}</button>}
      <button type="button" className="ct-next" onClick={()=>index===2?finish():setIndex(index+1)}>{index===2?t("開始使用","Get started"):t("下一步","Next")}</button>
    </footer>
  </Sheet>;
}

export function SignOutSheet({t=(hk)=>hk, name="", warning="", busy=false, onClose, onConfirm, invitation=null}) {
  const [question] = useState(invitation);
  const [effort, rate] = useState(null);
  const prompt = question && invitation?.day===question.day && invitation?.workerId===question.workerId;
  const title=t("確定登出？","Sign out?");
  return <Sheet title={title} onClose={()=>{if(!busy)onClose();}}>
    <h2>{title}</h2>
    <p>{name && <strong>{name} · </strong>}{warning || t("再次使用此工作台時需要重新登入。","You will need to sign in again to use this workspace.")}</p>
    {prompt && <fieldset className="ct-effort" disabled={busy}>
      <legend>{t("今天填寫維修單有多費力？","How much effort did today's forms take?")}</legend>
      <div>{[1,2,3,4,5].map(n=><button type="button" key={n} aria-pressed={effort===n}
        aria-label={t(n+" 分",n+" out of 5")} onClick={()=>rate(effort===n ? null : n)}>{n}</button>)}</div>
      <div><span>{t("很輕鬆","Very easy")}</span><span>{t("很費力","Very demanding")}</span></div>
      <small>{t("自願填答，按日彙總。不選也可登出。","Optional daily summary. Sign out without choosing a score.")}</small>
    </fieldset>}
    <footer>
      <button disabled={busy} type="button" onClick={onClose}>{t("取消","Cancel")}</button>
      <button disabled={busy} type="button" className="ct-next" onClick={()=>onConfirm(prompt ? {invitation:question, effort} : undefined)}>{busy?t("登出中…","Signing out…"):t("確認登出","Confirm sign out")}</button>
    </footer>
  </Sheet>;
}
