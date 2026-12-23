// 研究埋點 v2（維修人員／維修部前端）。事件名稱與 lib/research-events.ts 一致。
// 原則：只記錄操作類型、欄位代號、計時與自評分數；不記錄輸入文字、相片、定位或按鍵。
// 任何研究請求失敗都不會阻擋業務操作。
import React, { useCallback, useEffect, useRef, useState } from "react";
import { sessionFetch, sessionToken } from "./session-fetch";
import { uid } from "./workspace-model";
import { fieldStudyFields, fieldStudyScreens, studyField } from "./field-study-catalog";
import { assistantSuggestions, readFieldQueue, updateFieldQueue } from "./field-study";
import "./field-study.css";

const SCHEMA = "workflow-fatigue-v2";
const api = "/api/research/v2/probe";
const queueKey = (user, study) => `ct-research-v2-events:${user}:${study}`;
const seqKey = (user, day) => `ct-submission-count-v1:${user}:${day}`;
const today = (at = Date.now()) => new Date(at).toLocaleDateString("en-CA",{timeZone:"Asia/Hong_Kong"});
const legacyNames = { validation_error: "form.validation_block" };
const effortScale = [[1, "極少"], [5, "中等"], [9, "極多"]];
const fatigueScale = [[1, "精神飽滿"], [4, "有點累"], [7, "筋疲力盡"]];

async function request(path, body) {
  const response = await sessionFetch(api, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: path, ...body }),
    keepalive: path === "events", signal: AbortSignal.timeout(5000),
  } : { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Object.assign(Error("research-unavailable"), { status: response.status });
  return response.status === 204 ? null : response.json();
}

function clearParticipantData(user) {
  try {
    for(const k of Object.keys(localStorage)) {
      if(k.startsWith(queueKey(user, "")) || k.startsWith("ct-research-v2-miss:"+user+":"))
        localStorage.removeItem(k);
    }
  } catch { /* Business operation remains available when storage is disabled. */ }
}

function readSeq(user) {
  try { return Number(localStorage.getItem(seqKey(user, today()))) || 0; } catch { return 0; }
}

/**
 * 回傳與舊 fieldStudy 相容的介面：config, track, finishTime, ask, flush，
 * 並新增 gate（微隨機核對卡）、check、prompt、answer。
 */
export function useResearchProbe(account, record, screen, officeStep, editable) {
  const user = account?.id;
  const role = account?.role === "worker" ? "worker" : "office";
  const caseId = record?.localOnly ? null : record?.id;
  const [config, setConfig] = useState(null);
  const [check, setCheck] = useState(null);
  const [prompt, setPrompt] = useState(null);
  const link = useRef(null);
  const decided = useRef(new Map());
  const flushing = useRef(false);
  const settings = config?.user === user && config?.role === role ? config : null;
  const active = settings?.joined && (role === "worker" || settings.mode === "automatic") ? settings : null;
  const telemetryScope = active?.labId ? [active.labId,active.scope,active.joinedAt].join(":") : null;
  const key = active?.studyId ? queueKey(user,telemetryScope || active.studyId) : null;
  const epoch = useRef(0);
  const channel = useRef(null);
  const blocked = useRef(false);
  const step = editable && Object.hasOwn(fieldStudyScreens, screen) ? screen
    : editable && ["office-case", "office-quote"].includes(screen) ? `office-${officeStep}` : null;

  const refresh = useCallback(async () => {
    if (!user || !sessionToken()) return;
    const generation = ++epoch.current;
    try {
      const current = await request("config");
      if (epoch.current !== generation) return;
      if (!current.joined && !current.joinedAt) clearParticipantData(user);
      if (role === "worker" && current.serverAt && Number.isInteger(current.taskSeqToday)) {
        try {
          localStorage.setItem(seqKey(user, today(current.serverAt)), String(current.taskSeqToday));
        } catch { /* use the response directly */ }
      }
      blocked.current = !current.joined;
      setConfig({ ...current, user, role });
    } catch { /* Unavailable research must not interrupt work. */ }
  }, [user, role]);

  useEffect(() => {
    setConfig(null);
    setCheck(null);
    setPrompt(null);
    decided.current.clear();
    link.current = null;
    if (!user) return;
    void refresh();
    const onMessage = () => { blocked.current = true; void refresh(); };
    try {
      channel.current = new BroadcastChannel("research-membership-"+user);
      channel.current.onmessage = onMessage;
    } catch { /* Focus and polling also refresh state. */ }
    window.addEventListener("focus",refresh);
    window.addEventListener("online",refresh);
    const timer=setInterval(refresh,60000);
    return () => {
      epoch.current++;
      channel.current?.close();
      channel.current = null;
      window.removeEventListener("focus",refresh);
      window.removeEventListener("online",refresh);
      clearInterval(timer);
    };
  },[user,role,refresh]);

  useEffect(() => {
    setPrompt(null);
    link.current = null;
    decided.current.clear();
  }, [key]);

  const participate = useCallback(async enabled => {
    const invitation = settings?.invitation;
    if (!invitation) return;
    const {id,stage,notice} = invitation;
    const generation = ++epoch.current;
    if (!enabled) {
      blocked.current = true;
      setPrompt(null);
      clearParticipantData(user);
    }
    const response = await sessionFetch("/api/v1/research/lab/participation",{
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({id,stage,notice,enabled}),signal:AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("participation");
    const updated = await response.json();
    if (generation !== epoch.current) { void refresh(); return; }
    blocked.current = !updated.collecting;
    setConfig(prev => ({...prev,invitation:updated,joinedAt:updated.joined_at,joined:updated.collecting}));
    channel.current?.postMessage("refresh");
    void refresh();
  },[settings,user,refresh]);

  // A local estimate covers the interval before the next server response.
  // Never reuse yesterday's counter across Hong Kong midnight.
  const nextSeq = useCallback(() => Math.max(readSeq(user),
    settings?.serverAt && today(settings.serverAt) === today() ? settings.taskSeqToday : 0) + 1, [settings,user]);

  useEffect(() => {
    if (screen === "worker-review") void refresh();
  }, [screen, caseId, refresh]);

  const emit = useCallback((name, extra = {}) => {
    if (!key || blocked.current || !(extra.caseId ?? caseId)) return;
    const event = { id: uid(), schema: SCHEMA, name, role, caseId: extra.caseId ?? caseId, at: Date.now(), ...extra };
    if(name.startsWith("check.")&&link.current?.caseId===event.caseId)event.decisionId=link.current.id;
    if (event.field != null) event.field = studyField(event.field);
    try { updateFieldQueue(localStorage, key, [event]); } catch { /* storage disabled */ }
  }, [key, role, caseId]);

  const flush = useCallback(async () => {
    if (!key || blocked.current || !navigator.onLine || flushing.current || !sessionToken()) return;
    flushing.current = true;
    try {
      const batch = readFieldQueue(localStorage, key).slice(0, 40);
      if (!batch.length) return;
      try {
        for(const e of batch.filter(x=>x.name==="lab.node")){
          const res=await sessionFetch("/api/v1/research/lab/decisions",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify(e.data),keepalive:true,signal:AbortSignal.timeout(5000)});
          if(res.status>=500||res.status===429)throw Error("retry");
        }
        const events=batch.filter(x=>x.name!=="lab.node");
        if(events.length)await request("events", { studyId: active.studyId,labId:active.labId,scope:active.scope,events });
      }
      catch (error) { if (![400, 403, 404].includes(error.status)) return; }
      updateFieldQueue(localStorage, key, [], batch.map(e => e.id));
    } catch { /* Best effort only. */ } finally { flushing.current = false; }
  }, [key, active?.studyId]);
  const commitRef = useRef(null);
  useEffect(() => {
    if (!key) return;
    void flush();
    const timer = setInterval(flush, 12000);
    const pagehide = () => { commitRef.current?.(); void flush(); };
    window.addEventListener("online", flush);
    window.addEventListener("pagehide", pagehide);
    return () => { clearInterval(timer); window.removeEventListener("online", flush); window.removeEventListener("pagehide", pagehide); };
  }, [key, flush]);

  // L2：步驟有效時間（只計前台、30 秒內有操作）、欄位重填、斷線。
  useEffect(() => {
    if (!key || !step || !caseId) return;
    let last = performance.now(), lastActivity = last, ms = 0, visible = document.visibilityState === "visible";
    const cleared = new WeakSet();
    const tick = () => { const now = performance.now(); if (visible) ms += Math.max(0, Math.min(now, lastActivity + 30000) - last); last = now; };
    const activity = () => { tick(); lastActivity = last; };
    const commit = () => { tick(); if (ms >= 1000) emit("form.step_leave", { step, activeMs: Math.min(600000, Math.round(ms)) }); ms = 0; };
    commitRef.current = commit;
    const visibility = () => { tick(); visible = document.visibilityState === "visible"; if (visible) lastActivity = last; };
    const input = e => {
      if (!e.target.closest?.(".ux-main,dialog[open]")) return;
      activity();
      if (!e.target.matches?.("input:not([type=file]):not([type=password]),textarea")) return;
      const field = e.target.closest("[data-feedback-target]")?.dataset.feedbackTarget;
      if (!field) return;
      if (!e.target.value.trim()) cleared.add(e.target);
      else if (cleared.has(e.target)) { cleared.delete(e.target); emit("form.field_refill", { step, field }); }
    };
    const edit=e=>{if(link.current?.caseId===caseId && e.target.closest?.(".ux-main") && !e.target.closest?.(".field-study-card") && e.target.matches?.("input:not([type=password]),textarea,select"))emit("check.edit",{step})};
    document.addEventListener("change",edit,true);
    const offline = () => emit("net.offline", { step });
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("input", input, true);
    document.addEventListener("click", activity, true);
    window.addEventListener("offline", offline);
    return () => {
      document.removeEventListener("change",edit,true);commit(); commitRef.current = null;
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("input", input, true);
      document.removeEventListener("click", activity, true);
      window.removeEventListener("offline", offline);
    };
  }, [key, step, caseId, emit]);

  const track = useCallback((kind, field) => {
    const name = legacyNames[kind];
    if (name && step) emit(name, { step, field });
  }, [emit, step]);

  // T：提交前核對卡。只在「有可核對內容」的提交節點分派（決策點）。
  const gate = useCallback((current, proceed) => {
    const phase = settings?.phase;
    if (!settings || role !== "worker" || !current || !["mrt", "adaptive"].includes(phase)) return proceed();
    const flags = (assistantSuggestions(current, true, [], settings.hints || []).items || []).filter(i => i.kind === "check");
    if((!active?.labId || blocked.current) && phase === "adaptive" && settings.mode !== "automatic") {
      const point = [current.id,current.serverVersion,flags.length].join(":");
      if (flags.length && nextSeq() >= 4 && !decided.current.has(point)) {
        decided.current.set(point,true);
        setCheck({caseId:current.id,flags,proceed});
        return;
      }
      return proceed();
    }
    if (!active) return proceed();
    if(active.labId){
      try {
        if(check)return;
        const version=[current.serverVersion??0,flags.length,today().replace(/\D/g,"")].join("-");
        const storage=key+":"+current.id;
        let node=JSON.parse(localStorage.getItem(storage)||"null");
        if(node?.point!==version || node.at<Date.now()-7*86400000){
          node={id:crypto.randomUUID(),protocol:active.labId,scope:active.scope,caseId:current.id,point:version,
            seq:nextSeq(),offline:!navigator.onLine,flags:flags.length,items:current.items?.length||0,at:Date.now()};
          localStorage.setItem(storage,JSON.stringify(node));
          updateFieldQueue(localStorage,key,[{name:"lab.node",at:node.at,id:node.id,data:node}]);
        }
        link.current=node;
        if(node.seq>=4&&node.flags&&flags.length&&!decided.current.has(node.id)){
          decided.current.set(node.id,true);
          emit("check.assigned",{caseId:current.id,arm:"check",flags:node.flags});
          setCheck({caseId:current.id,flags,proceed,id:node.id});void flush();return;
        }
        if(node.flags&&node.seq<4)emit("check.assigned",{caseId:current.id,arm:"control",flags:node.flags});
        void flush();
      } catch { /* unavailable storage must not prevent submission */ }
      return proceed();
    }
    if (!flags.length) return proceed();
    const point = `${current.id}:${current.updatedAt || current.serverVersion || ""}`;
    const seq = Math.max(readSeq(user), Number(active.taskSeqToday) || 0) + 1;
    const late = seq >= (active.lateTaskThreshold || 4);
    let arm = decided.current.get(point);
    if (!arm) {
      const p = Number(active.checkProbability ?? 0.5);
      arm = phase === "adaptive" ? (late ? "check" : "control") : Math.random() < p ? "check" : "control";
      decided.current.set(point, arm);
      emit("check.assigned", { caseId: current.id, arm, flags: flags.length, late, taskSeq: seq, randomized: phase === "mrt", p });
      if (arm === "check") {

        setCheck({ caseId: current.id, flags, proceed });
        return;
      }
    }
    return proceed();
  }, [settings,active, role, user, emit, key, check, flush, nextSeq]);

  const ask = useCallback((id, action, rawVersion) => {
    const version = Number(rawVersion);
    if (!active || blocked.current || !Number.isInteger(version) || version < 1 || action === "return") return;
    const rate = Math.max(0, Math.min(1, Number(active.surveyRate ?? 0.4)));
    if (rate <= 0) return;
    // Bounded-streak sampling: respect configured rate while preventing long unlucky zero-survey droughts.
    const missKey = `ct-research-v2-miss:${user}:${telemetryScope || "legacy"}:${today()}`;
    let misses = 0;
    try { misses = Number(localStorage.getItem(missKey)) || 0; } catch {}
    const maxMisses = Math.max(1, Math.ceil(1 / rate));
    const probability = misses + 1 >= maxMisses ? 1 : rate;
    const shouldShow = Math.random() < probability;
    try { localStorage.setItem(missKey, shouldShow ? "0" : String(misses + 1)); } catch {}
    if (shouldShow) {
      emit("survey.shown", { caseId: id, version, probability: active.labId ? probability/4 : probability });
      setPrompt({ caseId: id, action, version });
    }
  }, [active, user, telemetryScope, emit]);

  const answer = useCallback((values) => {
    if (!prompt) return;
    if (values) {
      emit("survey.effort", { caseId: prompt.caseId, value: values.effort, version: prompt.version });
      emit("survey.fatigue", { caseId: prompt.caseId, value: values.fatigue, version: prompt.version });
    } else emit("survey.skipped", { caseId: prompt.caseId, version: prompt.version });
    setPrompt(null);
    void flush();
  }, [prompt, emit, flush]);

  return {
    config: settings, participate, telemetryScope, joined: Boolean(active), track, flush, gate, ask, answer, prompt,
    submitted:round=>{
      if (round === 1) {
        try { localStorage.setItem(seqKey(user,today()),String(nextSeq())); } catch {}
      }
      link.current=null;
      void flush();
      void refresh();
    },
    check, emit, finishTime: () => commitRef.current?.(), closeCheck: () => setCheck(null),
  };
}

function Scale({ name, label, max, anchors, value, onChange }) {
  return <fieldset className="probe-scale">
    <legend>{label}</legend>
    <div role="radiogroup" aria-label={label}>{Array.from({ length: max }, (_, i) => i + 1).map(n =>
      <button key={n} type="button" role="radio" aria-checked={value === n} className={value === n ? "is-on" : ""} onClick={() => onChange(name, n)}>{n}</button>)}</div>
    <p className="probe-anchors">{anchors.map(([n, text]) => <span key={n} style={{ left: `${((n - 1) / (max - 1)) * 100}%` }}>{text}</span>)}</p>
  </fieldset>;
}

export function ResearchProbeLayer({ probe, t, onFocus }) {
  const { config, check, prompt, answer, emit, closeCheck } = probe;
  const [values, setValues] = useState({});
  const checkRef = useRef(null);
  const surveyRef = useRef(null);
  useEffect(() => { setValues({}); }, [prompt?.caseId, prompt?.version]);
  useEffect(() => {
    if (!check) return;
    // A reload or background switch is not an intentional response.
    let reported=false;
    const visible=()=>{
      if(!reported && checkRef.current?.getClientRects().length && !document.hidden){
        reported=true;
        emit("check.shown",{caseId:check.caseId,flags:check.flags.length});
      }
    };
    visible();
    document.addEventListener("visibilitychange",visible);
    checkRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    checkRef.current?.querySelector(".probe-primary")?.focus({ preventScroll: true });
    return ()=>document.removeEventListener("visibilitychange",visible);
  }, [check]);
  useEffect(() => {
    if (!prompt) return;
    surveyRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [prompt]);
  if (!config?.studyId) return null;
  const pick = (name, n) => setValues(v => ({ ...v, [name]: n }));
  return <>
    {check && <section ref={checkRef} className="field-study-card field-study-hints probe-check" role="dialog" aria-labelledby="probe-check-title">
      <div><h2 id="probe-check-title">{t("提交前核對", "Check before submitting")}</h2>
        <span>{t(`以下 ${check.flags.length} 項較常被維修部修正，請花幾秒確認。`, `${check.flags.length} items are often corrected. Take a few seconds to check.`)}</span></div>
      <ul>{check.flags.map(issue => <li key={issue.field}><span>{t(issue.hk, issue.en)}</span>
        <button type="button" onClick={() => { emit("check.go_field", { caseId: check.caseId, field: issue.field }); closeCheck(); onFocus(issue); }}>
          {t("前往", "Go to")} <span className="field-study-sr">{fieldStudyFields[studyField(issue.field)]}</span><span aria-hidden="true"> →</span></button></li>)}</ul>
      <div className="probe-actions">
        <button type="button" onClick={()=>{emit("check.left",{caseId:check.caseId});closeCheck()}}>{t("返回填寫","Back to form")}</button>
        <button type="button" className="probe-primary" onClick={() => { emit("check.confirmed", { caseId: check.caseId }); const go = check.proceed; closeCheck(); go(); }}>{t("已核對，提交", "Checked, submit")}</button>
      </div>
    </section>}
    {prompt && <section ref={surveyRef} className="field-study-card probe-survey" aria-label={t("兩條問題 · 約 10 秒", "Two questions")}>
      <h2>{t("兩條問題 · 約 10 秒", "Two quick questions")}</h2>
      <Scale name="effort" max={9} value={values.effort} onChange={pick} anchors={effortScale}
        label={t(prompt.action === "confirm" ? "覆核這張服務單用了多少腦力？" : "完成這張服務單用了多少腦力？", "How much mental effort did this take?")} />
      <Scale name="fatigue" max={7} value={values.fatigue} onChange={pick} anchors={fatigueScale}
        label={t("你現在有多累？", "How tired are you right now?")} />
      <div className="probe-actions">
        <button type="button" className="probe-primary" disabled={!values.effort || !values.fatigue} onClick={() => answer(values)}>{t("送出", "Send")}</button>
        <button type="button" onClick={() => answer(null)}>{t("略過", "Skip")}</button>
      </div>
      <p className="probe-note">{t("只作群體研究，不用於個人考核。", "Used for group research only, never for individual appraisal.")}</p>
    </section>}
  </>;
}
