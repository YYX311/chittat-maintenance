"use client";

import React, { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { sessionToken } from "../../session-fetch";
import { SignOutSheet } from "../../WorkspaceGuide";
import { currentAccount, signInPhone, signOut } from "../../server-api";
import { normalizeLoginPhone } from "../../phone";
import { ResearchSampling, formatTime } from "./ResearchPeriods";
import { ApiV1Error, fetchResearchPeriods } from "../../api/v1/client";
import {
  createV1QueryClient,
  useRefreshResearchSnapshotV1,
  useResearchLaboratoryV1,
  useResearchOverviewV1,
  useResearchProcessMapV1,
} from "../../api/v1/queries";
import type {
  ResearchInsightTargetTab,
  ResearchSnapshotRefreshV1Response,
} from "../../api/v1/types";
import { ResearchCodingExportWorkbench } from "../research-events/ResearchCodingExportWorkbench";
import {
  ResearchOverviewPanel,
  type ResearchPanelErrorInfo,
} from "./ResearchOverviewPanel";
import { ResearchProcessMapPanel } from "./ResearchProcessMapPanel";
import { ResearchLaboratoryPanel } from "./ResearchLaboratoryPanel";
import "./research-workbench.css";
import "./handoff-mcda.css";
import "../../../app/research/lab/behavior.css";

import dynamic from "next/dynamic";
import BehaviorDaily from "./BehaviorDaily";
import HandoffEvidence from "./HandoffEvidence";
import { views,sectionFor } from "./views";
const Panel = dynamic(()=>import("../../../app/research/lab/ResearchPanel"),{ssr:false});
const HistoryPanel = dynamic(()=>import("../../../app/research/lab/Lab"),{ssr:false});
function defaultView(tab:ResearchWorkbenchTab) {
  return {overview:16,laboratory:1,analysis:7,reports:17,processMap:19,codings:20}[tab];
}

export type ResearchWorkbenchTab =
  | "overview"
  | "processMap"
  | "laboratory"
  | "analysis" | "reports" | "codings";

const BUSINESS_SIGN_IN_URL = "/?screen=login&switchAccount=1";

export const RESEARCH_WORKBENCH_TABS: ReadonlyArray<{
  id: ResearchWorkbenchTab;
  label: string;
}> = [
  { id: "overview", label: "行為觀察" },
  { id: "analysis", label: "因素分析" },
  { id: "reports", label: "AI 訓練資料" },
] as const;

export function hongKongDay(offsetDays = 0): string {
  return new Date(Date.now() + (8 + 24 * offsetDays) * 3_600_000)
    .toISOString()
    .slice(0, 10);
}

function hongKongDate(iso: string): string {
  return new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);
}

function parseTabFromUrl(): ResearchWorkbenchTab {
  if (typeof window === "undefined") return "overview";
  const raw = new URLSearchParams(window.location.search).get("tab");
  if (
    raw === "overview" ||
    raw === "processMap" ||
    raw === "laboratory" ||
    raw === "analysis" || raw === "reports" || raw === "codings"
  ) {
    return raw;
  }
  return "overview";
}

function toPanelError(err: unknown): ResearchPanelErrorInfo | null {
  if (!err) return null;
  if (err instanceof ApiV1Error) {
    return { errorCode: err.errorCode, message: err.message };
  }
  return {
    errorCode: "RESEARCH_REQUEST_FAILED",
    message: err instanceof Error ? err.message : "暫時未能讀取研究數據，請重試。",
  };
}

function isAuthError(err: unknown): boolean {
  return err instanceof ApiV1Error && (err.status === 401 || err.status === 403);
}

interface WorkbenchInnerProps {
  initialTab: ResearchWorkbenchTab;
  onRequireLogin: () => void;
  onLogout: () => void;
}

function ResearchWorkbenchInner({
  initialTab,
  onRequireLogin,
  onLogout,
}: WorkbenchInnerProps) {
  const [tab, setTab] = useState<ResearchWorkbenchTab>(initialTab);
  const [view,setView] = useState(defaultView(initialTab));
  const [snapshot,remember] = useState<string>();
  const [en,language] = useState(false);
  const sampling = view === 13;
  const research = (view >= 0 && view <= 12) || view===17 || view===18;
  const primaryStudy=view===7||view===17;
  const detail=![16,7,17].includes(view);
  const parent=sectionFor(view);
  const section=parent==="laboratory"?"analysis":parent;
  const daily=view===16||primaryStudy;
  const go=(i:number)=>navigateTab(views[i][0],i);

  const [today, setToday] = useState(() => hongKongDay());
  useEffect(() => {
    const tick = () => setToday(hongKongDay());
    const timer = window.setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const periodsKey = ["research", "periods"] as const;
  const periodQuery = useQuery({
    queryKey: periodsKey,
    enabled: !research && !daily,
    queryFn: ({ signal }) => fetchResearchPeriods(undefined, signal),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });
  const periods = periodQuery.data?.periods ?? [];
  const [selectedPeriod, setPeriodSelection] = useState("all");
  const period = daily ? undefined : periods.find(p => p.id === selectedPeriod);
  const periodId = daily || selectedPeriod === "all" ? undefined : selectedPeriod;
  const firstDay = period && hongKongDate(period.startedAt);
  const stop = period?.endedAt ?? (periodId === "before" ? periods.at(-1)?.startedAt : undefined);
  const lastDay = stop ? hongKongDate(new Date(Date.parse(stop)-1).toISOString()) : today;
  const [preset, setPreset] = useState(30);
  const [custom, setCustom] = useState({from:today, to:today});
  const from = preset ? new Date(Date.parse(lastDay)-(preset-1)*86400000).toISOString().slice(0,10) : custom.from;
  const to = preset ? lastDay : custom.to;
  const [excludeTest, setExcludeTest] = useState<boolean>(true);
  const testFilterHint = useId();
  const [refreshResult, setRefreshResult] =
    useState<ResearchSnapshotRefreshV1Response | null>(null);
  const [refreshError, setRefreshError] =
    useState<ResearchPanelErrorInfo | null>(null);

  const visibleTo = to && to <= lastDay && (!firstDay || to >= firstDay) ? to : lastDay;
  const visibleFrom = firstDay && from < firstDay ? firstDay : from;
  const range = { from: !visibleFrom || visibleFrom > visibleTo ? visibleTo : visibleFrom, to: visibleTo };
  function setCalendar(days:number, dates=range, id="all") {
    setRefreshResult(null);
    setRefreshError(null);
    setPeriodSelection(id);
    setPreset(days);
    setCustom(dates);
  }
  const excludeTestParam: "0" | "1" = (daily || excludeTest) ? "1" : "0";

  useEffect(() => {
    const sync = () => {
      const current = parseTabFromUrl();
      const slug = new URLSearchParams(location.search).get("view");
      const index = views.findIndex(([group,key])=>group===current && key===slug);
      setTab(current);
      const next=index<0 ? defaultView(current) : index;
      if([16,7,17].includes(next)) setPeriodSelection("all");
      setView(next);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const navigateTab = useCallback((next: ResearchWorkbenchTab, index=defaultView(next)) => {
    if(next===tab && index===view)return;
    if ([16,7,17].includes(index) && periodId) setCalendar(1);
    setView(index);
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      if (views[index]) url.searchParams.set("view",views[index][1]);
      else url.searchParams.delete("view");
      window.history.pushState(null, "", url);
      window.scrollTo({ top: 0 });
    }
  }, [tab,view,periodId,today]);

  const handleInsightJump = useCallback(
    (target: ResearchInsightTargetTab) => {
      navigateTab(target, target==="laboratory"?14:defaultView(target));
    },
    [navigateTab],
  );

  const overviewQuery = useResearchOverviewV1({
    ...range,
    periodId,
    excludeTest: excludeTestParam,
    enabled: daily || (periodQuery.isSuccess && tab === "overview"),
  });

  const processMapQuery = useResearchProcessMapV1({
    ...range,
    periodId,
    excludeTest: excludeTestParam,
    enabled: periodQuery.isSuccess && tab === "processMap",
  });

  const laboratoryQuery = useResearchLaboratoryV1({
    ...range,
    periodId,
    excludeTest: excludeTestParam,
    enabled: periodQuery.isSuccess && view === 14 && tab === "laboratory",
  });

  const refreshMutation = useRefreshResearchSnapshotV1();

  // Redirect to login gate if any active research endpoint returns 401/403
  useEffect(() => {
    const activeErr =
      daily || tab === "overview"
        ? overviewQuery.error
        : tab === "processMap"
          ? processMapQuery.error
          : tab === "laboratory"
            ? laboratoryQuery.error
            : null;
    if ((!research || primaryStudy) && (isAuthError(activeErr) || (!daily && isAuthError(periodQuery.error)))) {
      onRequireLogin();
    }
  }, [
    tab,
    research, daily, primaryStudy,
    periodQuery.error,
    overviewQuery.error,
    processMapQuery.error,
    laboratoryQuery.error,
    onRequireLogin,
  ]);

  const handleRequestRefresh = useCallback(() => {
    setRefreshResult(null);
    setRefreshError(null);
    refreshMutation.mutate(
      {
        body: {
          rangeFrom: range.from,
          rangeTo: range.to,
          excludeTest,
        },
      },
      {
        onSuccess: (res) => {
          setRefreshResult(res);
          setRefreshError(null);
        },
        onError: (err) => {
          if (isAuthError(err)) {
            onRequireLogin();
            return;
          }
          setRefreshError(toPanelError(err));
        },
      },
    );
  }, [range.from, range.to, excludeTest, refreshMutation, onRequireLogin]);

  return (
    <div className="rw-shell" data-testid="research-workbench-shell">
      <header className="rw-header">
        <div>
          <h1>交接行為研究</h1>
        </div>
        <div className="rw-header-actions">
          <a className="rw-link" href={BUSINESS_SIGN_IN_URL}>
            返回業務系統
          </a>
          <button
            type="button"
            className="rw-btn-ghost"
            onClick={onLogout}
            data-testid="research-logout-btn"
          >
            退出
          </button>
        </div>
      </header>

      <div className="rw-nav-wrap">
        <nav className="rw-tabs" aria-label="研究工作台分頁">
          {RESEARCH_WORKBENCH_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="rw-tab-btn"
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => navigateTab(item.id)}
              data-testid={`research-tab-${item.id}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="rw-main">
        {detail && <div className="be-tools">
          <button className="rw-btn-ghost" data-testid="research-parent" onClick={()=>navigateTab(section)}>
            ← 返回{RESEARCH_WORKBENCH_TABS.find(item=>item.id===section)?.label}
          </button>
          {research && view!==12 && <button className="rw-btn-ghost" onClick={()=>language(!en)}>{en?"繁中":"English"}</button>}
        </div>}
        {!daily&&!research&&periodQuery.isPending && <p role="status">正在讀取交接記錄…</p>}
        {!daily&&!research&&periodQuery.isError && <div className="rw-filter-bar" role="alert">
          無法讀取交接記錄。
          <button type="button" className="rw-btn-ghost" onClick={() => void periodQuery.refetch()}>重試</button>
        </div>}
        {view===12 ? <HistoryPanel/> : research && !primaryStudy ?
          <Panel tab={view} en={en} selection={snapshot} remember={remember} navigate={go}/> :
        (daily || periodQuery.isSuccess) && (sampling ? <ResearchSampling periods={periods}/> : <>
        <div className={"rw-filter-bar"+(daily?" handoff-filter":"")} data-testid="research-filter-bar">
          <div className="rw-filter-controls">
            <div className="rw-switch" role="group" aria-label="快捷日期">
              {[1,7,30].map(days=><button type="button" key={days} aria-pressed={!periodId && preset===days}
                onClick={()=>setCalendar(days)}>{days===1 ? "今天" : "近 "+days+" 天"}</button>)}
            </div>
            <label>
              由
              <input
                type="date"
                value={range.from}
                max={today}
                onChange={e=>{
                  const value=e.target.value;
                  if(value && value <= today) setCalendar(0,{from:value,to:value>range.to ? value:range.to});
                }}
              />
            </label>
            <label>
              至
              <input
                type="date"
                value={range.to}
                max={today}
                onChange={e=>{
                  const value=e.target.value;
                  if(value && value <= today) setCalendar(0,{from:value<range.from ? value:range.from,to:value});
                }}
              />
            </label>
            {!daily && periods.length>0 && <label className="rw-period-select">
              <select aria-label="回看時段" value={selectedPeriod} onChange={e=>{
                const id=e.target.value;
                setCalendar(id==="all" ? 1 : 93, range, id);
              }}>
                <option value="all">按日曆查看</option>
                {periods.map(p=><option key={p.id} value={p.id}>{p.title} · {formatTime(p.startedAt)}</option>)}
                <option value="before">首次分段之前</option>
              </select>
            </label>}

            {!daily && <div className="rw-test-filter"><label className="rw-checkbox-label">
              <input
                type="checkbox"
                checked={excludeTest}
                onChange={(e) => {
                  setRefreshResult(null);
                  setRefreshError(null);
                  setExcludeTest(e.target.checked);
                }}
              />
              排除測試／灰度記錄
            </label><span className="rw-filter-help">
              <button type="button" aria-label="排除測試資料說明" aria-describedby={testFilterHint}>?</button>
              <span id={testFilterHint} role="tooltip">排除系統標記為測試或灰度驗收的記錄。取消勾選可連同這些記錄查看。</span>
            </span></div>}
          </div>

          {!daily && tab !== "codings" && (
            <button
              type="button"
              className="rw-btn-ghost"
              onClick={() => {
                if (tab === "overview") void overviewQuery.refetch();
                if (tab === "processMap") void processMapQuery.refetch();
                if (tab === "laboratory") void laboratoryQuery.refetch();
              }}
            >
              重新整理資料
            </button>
          )}
          {periodId && <p className="rw-range-note">
            {period ? formatTime(period.startedAt)+" 起" : ""}{stop ? " 至 "+formatTime(stop)+" 前" : " 至現在"}
            {" · 最多顯示最近 93 天 · 修改日期會切回整日統計"}
          </p>}
        </div>

        {primaryStudy && <>
          {overviewQuery.error ? <p role="alert">無法取得交接記錄。<button className="rw-btn-ghost" onClick={()=>void overviewQuery.refetch()}>重試</button></p>
            : overviewQuery.data ? <HandoffEvidence data={overviewQuery.data} training={view===17}/> : <p role="status">正在讀取交接記錄…</p>}
          <Panel tab={view} en={false} selection={snapshot} remember={remember} navigate={go}/>
        </>}
        {tab === "overview" && (
          view===16 && overviewQuery.data && !overviewQuery.error ?
          <BehaviorDaily data={overviewQuery.data} onAnalyze={()=>go(7)} onDetails={()=>go(15)}/> :
          <ResearchOverviewPanel
            data={overviewQuery.data ?? null}
            isLoading={overviewQuery.isLoading}
            error={toPanelError(overviewQuery.error)}
            onRetry={() => void overviewQuery.refetch()}
            onNavigateTab={handleInsightJump}
          />
        )}

        {tab === "processMap" && (
          <ResearchProcessMapPanel
            data={processMapQuery.data ?? null}
            isLoading={processMapQuery.isLoading}
            error={toPanelError(processMapQuery.error)}
            onRetry={() => void processMapQuery.refetch()}
          />
        )}

        {tab === "laboratory" && (
          <ResearchLaboratoryPanel
            data={laboratoryQuery.data ?? null}
            isLoading={laboratoryQuery.isLoading}
            error={toPanelError(laboratoryQuery.error)}
            onRetry={() => void laboratoryQuery.refetch()}
            periodScoped={Boolean(periodId)}
            onRequestRefresh={periodId ? undefined : handleRequestRefresh}
            isRefreshingSnapshot={refreshMutation.isPending}
            refreshResult={refreshResult}
            refreshError={refreshError}
          />
        )}

        {tab === "codings" && (
          <ResearchCodingExportWorkbench embedded key={[periodId,range.from,range.to,excludeTestParam].join(":")}
            periodId={periodId}
            defaultFrom={range.from}
            defaultTo={range.to}
            defaultExcludeTest={excludeTestParam}
          />
        )}
        </>)}
      </main>
    </div>
  );
}

export interface ResearchWorkbenchShellProps {
  initialTab?: ResearchWorkbenchTab;
  initialAuthState?: "loading" | "login" | "workspace";
}

export function ResearchWorkbenchShell({
  initialTab = "overview",
  initialAuthState = "loading",
}: ResearchWorkbenchShellProps) {
  const [queryClient] = useState(() => createV1QueryClient());
  const [authState, setAuthState] = useState<"loading" | "login" | "workspace">(
    initialAuthState,
  );
  const [busy, setBusy] = useState(false);
  const [confirmExit,setConfirmExit] = useState(false);
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    if (initialAuthState !== "loading") return;
    if (!sessionToken()) { setAuthState("login"); return; }
    let active=true;
    currentAccount().then((staff:{canResearch?:boolean})=>{
      if(!active)return;
      if(staff.canResearch) setAuthState("workspace");
      else handleRequireLogin();
    }).catch((error:{status?:number})=>{
      if(!active)return;
      if (error.status===401 || error.status===403) handleRequireLogin();
      else {setLoginError("暫時無法連接工作台，請檢查網絡後重試。");setAuthState("login");}
    });
    return ()=>{active=false;};
  }, [initialAuthState]);

  const handleRequireLogin = useCallback(() => {
    setLoginError("登入已過期或此帳戶沒有研究權限，請重新登入。");
    setAuthState("login");
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setLoginError("");
    try {
      await signInPhone(
        normalizeLoginPhone(String(fields.get("phone") ?? "")),
        String(fields.get("password") ?? ""),
      );
      if (!(await currentAccount()).canResearch) {
        await signOut();
        setLoginError("此帳戶沒有研究權限。");
        return;
      }
      queryClient.clear();
      setAuthState("workspace");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      setLoginError(msg==="invalid-phone" ? "請輸入 8 位香港手機號碼，或連同國際區號輸入。" :
        msg==="invalid-credentials" ? "帳戶或密碼不正確，請核對後重試。" : "未能登入，請檢查網絡或稍後重試。");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setLoginError("");
    try {
      await signOut();
    } catch {
      setLoginError("本機已登出，未能確認伺服器已結束連線。");
    } finally {
      setConfirmExit(false);
      queryClient.clear();
      setBusy(false);
      setAuthState("login");
    }
  }

  if (authState !== "workspace") {
    return (
      <div className="rw-gate" data-testid="research-auth-gate">
        <section className="rw-gate-card">
          <h1>交接行為研究</h1>
          <div style={{ marginTop: 8 }}>
            <a className="rw-link" href={BUSINESS_SIGN_IN_URL}>
              返回業務系統
            </a>
          </div>
          {authState === "loading" ? (
            <p role="status" className="rw-muted" style={{ marginTop: 16 }}>
              正在讀取研究工作台…
            </p>
          ) : (
            <form onSubmit={handleLogin} onInput={()=>setLoginError("")} className="rw-form">
              <label>
                手機號碼
                <input
                  name="phone"
                  autoComplete="username"
                  inputMode="tel"
                  required
                />
              </label>
              <label>
                密碼
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              {loginError && (
                <p
                  role="alert"
                  className="rw-inline-notice rw-inline-notice-err"
                >
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                className="rw-btn-primary"
                disabled={busy}
              >
                {busy ? "正在登入…" : "登入"}
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ResearchWorkbenchInner
        initialTab={initialTab}
        onRequireLogin={handleRequireLogin}
        onLogout={() => setConfirmExit(true)}
      />
      {confirmExit && <SignOutSheet busy={busy} onClose={()=>setConfirmExit(false)}
        warning="未提交的標註不會保留。再次使用時需要重新登入。" onConfirm={handleLogout} />}
    </QueryClientProvider>
  );
}
