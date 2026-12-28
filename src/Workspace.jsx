import { createStepClock } from "./features/research-events/stepClock";
import { hasReturnedFieldChanged } from "../lib/returned-field";
import { CaretDown, CaretRight, ClipboardText, MagnifyingGlass, PencilSimple, Table, Trash, UserCircle } from "@phosphor-icons/react";
import {documentArchive} from "./document-archive";
import {rememberPhoto} from "./photo-preview-cache";
import {mergeWorkspace} from "./workspace-sync";
import OperationFeedback from "./OperationFeedback";
import DocumentHistory from "./DocumentHistory";
import PrivatePhoto from "./PrivatePhoto";
import { validQuantity, validMoney, quantityInput, moneyInput } from "./numeric-rules";
import PdfPreview from "./PdfPreview";
import RecycleBin from "./RecycleBin";
import PricingPanel from "./PricingPanel";
import CommercialTotals from "./CommercialTotals";
import {formIssues,firstFormIssue,firstItemIssue} from "./form-validation";
import {useFieldNavigation} from "./useFieldNavigation";
import ProjectPicker from "./ProjectPicker";
import {missingDetails,statusTone,nextServiceNumber,projectRegistry} from "./task-guidance";
import CompactIndex, {compactRow} from "./CompactIndex";
import {INDEX_COLUMNS, REMARK_TEMPLATES, serviceFields, serviceError, assetGroup, safeName, documentPackageName} from "./service-model";
import {getAsset,downloadBlob,chooseSaveTarget,saveBlob,photoBlob,photoArchive} from "./attachments";
import React, { useState, useEffect, useRef } from "react";
import { Converter } from "opencc-js/t2cn";
import {
  SHEETS,
  HEADERS,
  ADDRESSES,
  ITEMS,
  uid,
  makeRecord,
  today,
  readStore,
  setRuntimeStore,
  total,
  itemName,
  completeness,
  toIndexRows,
  normalizeCell,
  parseIndex,
} from "./workspace-model";
import "./workspace.css";
import "./handover-ui.css";
import "./features/handover-ball/handover-ball.css";
import "./features/structured-return/structured-return.css";
import "./features/in-place-correction/in-place-correction.css";
import "./features/offline-sync/offline-sync.css";
import "./features/notifications/notifications.css";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { resetWorkspaceV1Cache } from "./api/v1/client";
import {
  useCaseDetailV1Query,
  useConfirmCaseV1Mutation,
  useGenerateDocumentV1Mutation,
  useManagePushSubscriptionV1Mutation,
  useMarkNotificationsReadV1Mutation,
  useNotificationsV1Query,
  usePatchCaseV1Mutation,
  useReturnCaseV1Mutation,
  useSubmitCaseV1Mutation,
  useSyncBatchV1Mutation,
  useUploadCaseAssetV1Mutation,
  v1QueryKeys,
} from "./api/v1/queries";
import { HandoverBallBadge } from "./features/handover-ball/HandoverBallBadge";
import { resolveBallState } from "./features/handover-ball/ballState";
import { OfficeDraftBulkActions } from "./features/case-list/OfficeTaskPanel";
import { generateClientIdV4 } from "./features/case-form/createCaseV1";
import {
  buildSubmitResolutions,
  canResubmitReturnedCase,
  isItemLevelReturnFieldKey,
  isReturnableFieldKey,
  makeFieldReturnAnchor,
  makeItemReturnAnchor,
  makePhotoReturnAnchor,
  resolveReturnAnchor,
  RETURNABLE_FIELD_LABELS,
} from "./features/structured-return/returnCatalog";
import {
  FieldReturnTriggerButton,
  OfficeReturnDrawer,
} from "./features/structured-return/OfficeReturnDrawer";
import {
  InlineReturnCallout,
  WorkerReturnNavigator,
  focusReturnAnchorElement,
  normalizeFeedbackItems,
} from "./features/structured-return/WorkerReturnNavigator";
import {
  computePendingCorrections,
  extractWorkerSnapshot,
  getFieldPermissionState,
  makeCorrectionKey,
} from "./features/in-place-correction/permissionMatrix";
import {
  L0LockedBanner,
  L1CorrectionDiffInline,
  L1PendingCorrectionsSummary,
  L2CommercialSectionHeader,
} from "./features/in-place-correction/OfficeFieldTierControls";
import {
  ConfirmCaseDialog,
  FormalDocumentIssuePanel,
} from "./features/in-place-correction/ConfirmAndIssuePanel";
import { WorkerCorrectionNoticeCard } from "./features/in-place-correction/WorkerCorrectionNoticeCard";
import { offlineDb } from "./features/offline-sync/offlineDb";
import { CaseReviewHeader } from "./features/in-place-correction/CaseReviewHeader";
import { OfflineDraftRecoveryBar } from "./features/offline-sync/OfflineDraftRecoveryBar";
import { useNotificationRefresh } from "./features/notifications/useNotificationRefresh";
import { useDailyEffort, finishDailyEffort } from "./daily-effort";
import { WorkspaceGuide, SignOutSheet, needsGuide } from "./WorkspaceGuide";
import { AppInstallControl, useAppInstall } from "./AppInstall";
import { registerServiceWorker } from "./features/offline-sync/registerSw";
import {
  buildResolvedConflictOperation,
  flushOfflineQueues,
} from "./features/offline-sync/syncOrchestrator";
import { OfflineSyncBar } from "./features/offline-sync/OfflineSyncBar";
import { SyncConflictDrawer } from "./features/offline-sync/SyncConflictDrawer";
import { NotificationBellButton } from "./features/notifications/NotificationBellButton";
import { NotificationCenterDrawer } from "./features/notifications/NotificationCenterDrawer";
import {
  detectPushPlatform,
  isStandalonePwaMode,
  subscribeBrowserPush,
  unsubscribeBrowserPush,
} from "./features/notifications/pushClient";
import {
  createOfflineEvent,
  createQueuedOfflineEvent,
  createReconnectEvent,
  createStepLeaveEvent,
  createTelemetryCollector,
  createValidationBlockEvent,
} from "./features/research-events/telemetryCollector";
import {
  SummaryView,
  LedgerView,
  ProjectsView,
  SampleGuide,
  downloadOfficeWorkbook,
} from "./OfficeTools";
import {
  extractProjects,
  currentQuotes,
  effectiveQuote,
} from "./office-tools-model";
import { normalizeLoginPhone } from "./phone";
import { cacheDraft, clearDraftCache, mergeDraftCache, readDraftCache } from "./draft-cache";
import { currentAccount, workspace, getCaseDetail, staffDirectory, officeAssignmentDirectory, assignOfficeCase, signInPhone, signOut, createCase as apiCreateCase, saveCase as apiSaveCase, caseAction, uploadCasePhoto, generateCaseDocument, importIndexWorkbook } from "./server-api";
import { selectedWorkspaceRole, setWorkspaceRole, sessionToken, setSessionToken, sessionFetch } from "./session-fetch";
import { StudyParticipation } from "./StudyParticipation";
import { ResearchProbeLayer, useResearchProbe } from "./research-probe";

const simplified = Converter({ from: "hk", to: "cn" });
const money = (n) =>
  new Intl.NumberFormat("en-HK", { style: "currency", currency: "HKD" }).format(
    Number(n || 0),
  );
const statuses = {
  editing: ["未提交", "Not submitted"],
  submitted: ["待處理", "To process"],
  needsInfo: ["待維修人員確認", "Awaiting worker"],
  draft: ["草稿 · 未完成", "Draft · Incomplete"],
  revision: ["待處理", "To process"],
  approved: ["已確認 · 待生成", "Confirmed · Ready to generate"],
  issued: ["已簽發", "Issued"],
};
const getRoute = () => {
  const q = new URLSearchParams(location.search);
  return {
    screen: ({"office-quotes":"office-inbox","office-archive":"office-index","worker-timeline":"worker-tasks"})[q.get("screen")] || q.get("screen") || "login",
    lang: q.get("lang") || "zh-HK",
    id: q.get("id") || "",
  };
};
const routeForStaff = (route, staff) => {
  const worker = staff.role === "worker";
  const otherWorkspace = route.screen.startsWith(worker ? "office-" : "worker-");
  return otherWorkspace
    ? { ...route, screen: worker ? "worker-tasks" : "office-inbox", id: "" }
    : route;
};
function Btn({ children, primary = false, ...props }) {
  return (
    <button className={"ux-btn" + (primary ? " primary" : "")} {...props}>
      {children}
    </button>
  );
}
function HeaderLogo({ compact = false }) {
  const ink = React.useId();
  return (
    <span className={"brand-logo" + (compact ? " compact" : "")}>
      <svg role="img" aria-label="Chit Tat Electrical Engineering Ltd." viewBox="4 80 294 45">
        <defs>
          <filter id={ink} colorInterpolationFilters="sRGB">
            <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.2126 -0.7152 -0.0722 0 1" />
          </filter>
        </defs>
        <image href="/brand-logo.png" width="300" height="225" filter={`url(#${ink})`} />
        <svg x="4" y="81" width="43" height="43" viewBox="4 81 43 43" overflow="hidden">
          <image href="/brand-logo.png" width="300" height="225" />
        </svg>
      </svg>
    </span>
  );
}
function Input({ label, labelAction, value, onChange, options, suggestions, suggestionLabel, suggestionHint, error, onConfirm, confirmed, confirmRequired, quickFill, type = "text", ...props }) {
  const [expanded,setExpanded]=useState(false);
  const [timePending,setTimePending]=useState(false);
  const errorId=React.useId();
  const suggestionsId=errorId+"-suggestions";
  const toggleRef=useRef(null);
  const closeSuggestions=()=>{setExpanded(false);toggleRef.current?.focus();};
  const calendar = type === "date" || type === "datetime-local";
  const editableCalendar = calendar && !props.readOnly && !props.disabled;
  const confirmCalendar = editableCalendar && (timePending || (confirmRequired && value && !confirmed));
  const returnAnchor = props["data-return-anchor"];
  props={...props,"aria-invalid":!!error,"aria-describedby":error?errorId:undefined};
  return (
    <label className={"ux-field"+(error?" field-invalid":"")} data-feedback-target={props["data-feedback-target"]} data-return-anchor={returnAnchor}>
      <span className={"ux-field-head" + (labelAction ? " has-field-action" : "")}>
        <span>{label}</span>
        {quickFill && !props.disabled && !props.readOnly && value !== quickFill && (
          <button type="button" className="ux-quick-fill" onClick={(e) => { e.preventDefault(); onChange(quickFill); }}>
            {quickFill}
          </button>
        )}
        {labelAction}
      </span>
      {suggestions ? (
        <div className="ux-combo-wrap"
          onBlur={e=>{if(expanded&&!e.currentTarget.contains(e.relatedTarget))setExpanded(false);}}
          onKeyDown={e=>{if(expanded&&e.key==="Escape"){e.stopPropagation();closeSuggestions();}}}>
          <div className="ux-combo">
            <input {...props} aria-label={label} value={value??""} disabled={props.disabled} onChange={e=>onChange(e.target.value)} />
            <button type="button" ref={toggleRef} disabled={props.disabled} aria-label={suggestionLabel || label+" ▾"} aria-expanded={expanded} aria-controls={expanded?suggestionsId:undefined} onClick={()=>setExpanded(!expanded)}>
              {suggestionLabel && <span>{suggestionLabel}</span>}
              <CaretDown size={16} aria-hidden="true" />
            </button>
          </div>
          {expanded&&<div className="ux-suggestions" id={suggestionsId} role="group" aria-label={label}>
            {suggestionHint&&<small>{suggestionHint}</small>}
            {[...new Set(suggestions)].filter(Boolean).map(v=><button type="button" key={v} aria-current={value===v?"true":undefined} onClick={()=>{onChange(v);closeSuggestions();}}>{v}</button>)}
          </div>}
        </div>
      ) : options ? (
        <select
          aria-label={label}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          {...props}
        >
          {options.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea
          aria-label={label}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          {...props}
        />
      ) : type === "search" ? (
        <div className="ux-search-control">
          <MagnifyingGlass aria-hidden="true" />
          <input {...props} aria-label={label} type="search" value={value ?? ""} onChange={e=>onChange(e.target.value)} />
        </div>
      ) : calendar ? (
        <span className="calendar-control">
          <input
            aria-label={label}
            type={type}
            value={type === "date" ? value?.slice(0,10) ?? "" : value ?? ""}
            onFocus={() => { if (editableCalendar) setTimePending(true); }}
            onChange={event => onChange(event.target.value)}
            {...props}
          />
          {confirmCalendar && <button type="button" className="ux-btn datetime-confirm" onClick={() => {
            setTimePending(false);
            onConfirm?.();
          }}>
            {type === "date"
              ? (/[A-Za-z]/.test(label) ? "✓ Confirm date" : "✓ 確認日期")
              : (/[A-Za-z]/.test(label) ? "✓ Confirm time" : "✓ 確認時間")}
          </button>}
        </span>
      ) : (
        <input
          aria-label={label}
          type={type}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          {...props}
        />
      )}
      {error&&<span id={errorId} className="field-error" role="alert">{error}</span>}
    </label>
  );
}
function Modal({ title, hideDismiss=false, children, close, closeLabel, notice, noticeImportant, confirmation = false }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className={confirmation ? "ux-modal confirm-modal" : "ux-modal"}
      ref={ref}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <header>
        {confirmation && <span className="confirm-icon"><Trash aria-hidden="true" /></span>}
        <h2>{title}</h2>
        {!confirmation && !hideDismiss && <Btn aria-label={closeLabel} onClick={close}>
          ×
        </Btn>}
      </header>
      {notice && (noticeImportant || !("showPopover" in HTMLElement.prototype)) && (
        <div className={"ux-message"+(noticeImportant?" important-change":"")} role="alert">
          {notice}
        </div>
      )}
      {children}
    </dialog>
  );
}

export default function Workspace() {
  const appInstall = useAppInstall();
  const [route, setRoute] = useState(getRoute),
    [db, setDb] = useState(() => {
      const d = readStore();
      return { ...d, projects: d.projects || extractProjects(d.sheets || []) };
    }),
    [account, setAccount] = useState(null);
  const serverRecords = useRef(new Map());
  const pendingSaves = useRef(new Map());
  const saveEpochs = useRef(new Map());
  const [authLoading, setAuthLoading] = useState(true);
  const [taskRefreshFailed, setTaskRefreshFailed] = useState(false);
  const taskRefresh = useRef(null);
  const [choosingWorkspace, setChoosingWorkspace] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [notice, setNoticeText] = useState(""),
    [menu, setMenu] = useState(false),
    [modal, setModal] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [noticeImportant,setNoticeImportant]=useState(false);
  const setNotice=(text,important=false)=>{setNoticeText(text);setNoticeImportant(important||/未能|失敗|不正確|需要確認|請修正|請填寫|請輸入|不能|離線|failed|invalid|could not/i.test(text));};
  const [query, setQuery] = useState(""),
    [source, setSource] = useState("all"),
    [status, setStatus] = useState("pending"),
    [sheet, setSheet] = useState(0),
    [category, setCategory] = useState("all"),
    [editItem, setEditItem] = useState(null),
    [previewRev, setPreviewRev] = useState(null);
  const [uploadPreviews,setUploadPreviews]=useState([]);
  const [upload, setUpload] = useState(null),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [importResult, setImportResult] = useState(null);
  const [bulkIds, setBulkIds] = useState([]);
  const [officeDirty, setOfficeDirty] = useState(false);
  const [editorTouched, setEditorTouched] = useState(false);
  const [batchQuotes,setBatchQuotes]=useState([]);
  const [officeStep,setOfficeStep]=useState(0);
  const [pricingExpandedId,setPricingExpandedId]=useState("");
  const [projectFilter,setProjectFilter]=useState("");
  const [draftIds,setDraftIds]=useState([]);
  const [removedIds,setRemovedIds]=useState([]);
  const [docType,setDocType]=useState("quotation");
  const [documentResult,setDocumentResult]=useState(null);
  const [feedbackTarget,setFeedbackTarget]=useState(null);
  const [validationAttempted,setValidationAttempted]=useState(false);
  const [stagedReturnItems,setStagedReturnItems]=useState([]);
  const [officeScope, setOfficeScope] = useState("mine");
  const [transferCode, setTransferCode] = useState("");
  const [assignmentAction, setAssignmentAction] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [returnDraftTarget,setReturnDraftTarget]=useState(null);
  const [returnSubmitError,setReturnSubmitError]=useState(null);
  const [returnSuccessMessage,setReturnSuccessMessage]=useState("");
  const [activeReturnFeedbackId,setActiveReturnFeedbackId]=useState(null);
  const [activeReturnAnchor,setActiveReturnAnchor]=useState(null);
  const [localResolutions,setResolutionDrafts]=useState({});
  const [workerSubmitError,setWorkerSubmitError]=useState(null);
  const [workerSubmitSuccess,setWorkerSubmitSuccess]=useState("");
  const [correctionReasonMap,setCorrectionReasonMap]=useState({});
  const [patchSyncError,setPatchSyncError]=useState(null);
  const [patchSyncSuccess,setPatchSyncSuccess]=useState("");
  const [confirmV1Error,setConfirmV1Error]=useState(null);
  const [confirmV1Result,setConfirmV1Result]=useState(null);
  const [docIssueError,setDocIssueError]=useState(null);
  const [docIssueLoadingKind,setDocIssueLoadingKind]=useState(null);
  const [latestDocResult,setLatestDocResult]=useState(null);
  const discountHintId=React.useId();
  useEffect(()=>setValidationAttempted(false),[route.id]);
  useEffect(()=>setPricingExpandedId(""),[route.id]);
  useEffect(()=>{
    setStagedReturnItems([]);
    setReturnDraftTarget(null);
    setReturnSubmitError(null);
    setReturnSuccessMessage("");
    setActiveReturnFeedbackId(null);
    setActiveReturnAnchor(null);
    setResolutionDrafts({});
    setWorkerSubmitError(null);
    setWorkerSubmitSuccess("");
    setCorrectionReasonMap({});
    setPatchSyncError(null);
    setPatchSyncSuccess("");
    setConfirmV1Error(null);
    setConfirmV1Result(null);
    setDocIssueError(null);
    setDocIssueLoadingKind(null);
    setLatestDocResult(null);
  },[route.id]);
  useEffect(()=>{
    if(!feedbackTarget)return;
    let inner;const frame=requestAnimationFrame(()=>{inner=requestAnimationFrame(()=>{
      const selector='[data-feedback-target="'+feedbackTarget.field+'"]';
      const el=document.querySelector('dialog[open] '+selector)||document.querySelector(selector);
      if(el){el.classList.add("field-attention");el.scrollIntoView({block:"start",behavior:"smooth"});(el.querySelector('input:not([type="hidden"]),textarea,select')||el.querySelector('button')||el).focus({preventScroll:true});}
    });});
    return ()=>{cancelAnimationFrame(frame);cancelAnimationFrame(inner);document.querySelectorAll(".field-attention").forEach(el=>el.classList.remove("field-attention"))};
  },[feedbackTarget,route.screen,modal,officeStep]);
  useEffect(()=>{
    if(!activeReturnAnchor)return;
    let inner;
    const frame=requestAnimationFrame(()=>{
      inner=requestAnimationFrame(()=>{
        focusReturnAnchorElement(activeReturnAnchor.anchorId, activeReturnAnchor.fallbackAnchorId);
      });
    });
    return ()=>{cancelAnimationFrame(frame);cancelAnimationFrame(inner);};
  },[activeReturnAnchor,route.screen,modal]);
  const t = (hk, en) =>
    route.lang === "en" ? en : route.lang === "zh-CN" ? simplified(hk) : hk;
  const sLabel = (s) => t(...(statuses[s] || [s, s]));
  const displayItem = (i) =>
    i.description || t(ITEMS[i.preset]?.[1] || "", ITEMS[i.preset]?.[2] || "");
  const role = account?.role || "worker";
  const worker = role === "worker";
  const effortInvite = useDailyEffort(worker ? account?.id : null);
  const directoryQuery = useQuery({
    queryKey: ["office-intake-directory", account?.id, role], queryFn: officeAssignmentDirectory,
    enabled: Boolean(account && !worker), refetchInterval: 20000,
  });
  const officeDirectory = directoryQuery.data?.staff ?? [];
  const intakeMember = officeDirectory.find(person => person.code === account?.id);
  const mayClaim = r => Boolean(intakeMember && !(r.source === "worker" && r.createdById === intakeMember.userId));
  const candidates = r => officeDirectory.filter(person => person.code !== r.officeAssigneeCode &&
    !(r.source === "worker" && r.createdById === person.userId));


  const hideWorkerNav=useFieldNavigation(worker,route.screen,route.id);
  const home = worker ? "worker-tasks" : "office-inbox";
  const record = db.records.find((r) => r.id === route.id);
  const otherOfficeHandler = Boolean(record?.officeAssigneeCode && record.officeAssigneeCode !== account?.id);
  const canProcessOffice = Boolean(record?.localOnly || (record?.officeAssigneeCode && !otherOfficeHandler));
  const editAllowed = record && !record.deletedAt && (worker
    ? ["editing","needsInfo"].includes(record.status)
    : canProcessOffice && ["submitted","needsInfo","draft","revision"].includes(record.status));
  const fieldStudy=useResearchProbe(account,record,route.screen,officeStep,editAllowed);
  const submitRef=useRef(null);
  const issues=formIssues(record,worker,projectRegistry(db));
  const activeIssues=validationAttempted?issues:[];
  const discountIssue=activeIssues.find(issue=>issue.field==="discountAmount");
  const ownRecords = db.records.filter(
    (r) => !r.deletedAt && r.source === "worker" && r.owner === account?.email,
  );
  const workerSteps = [
    ["worker-basic", "基本資料", "Basic details"],
    ["worker-work", "工作內容", "Work items"],
    ["worker-photo", "相片與描述", "Photos and notes"],
    ["worker-review", "確認提交", "Review and submit"],
  ];
  const workerStepIndex = workerSteps.findIndex(([s]) => s === route.screen);
  const v1QueryClient = useQueryClient();
  const returnCaseV1Mutation = useReturnCaseV1Mutation();
  const submitCaseV1Mutation = useSubmitCaseV1Mutation();
  const patchCaseV1Mutation = usePatchCaseV1Mutation();
  const confirmCaseV1Mutation = useConfirmCaseV1Mutation();
  const generateDocumentV1Mutation = useGenerateDocumentV1Mutation();
  const uploadCaseAssetV1Mutation = useUploadCaseAssetV1Mutation();
  const syncBatchV1Mutation = useSyncBatchV1Mutation();
  const notificationsV1Query = useNotificationsV1Query({
    enabled: Boolean(account),
    workspaceRole: role,
  });
  const managePushSubscriptionV1Mutation = useManagePushSubscriptionV1Mutation();
  useNotificationRefresh(Boolean(account));
  const markNotificationsReadV1Mutation = useMarkNotificationsReadV1Mutation();
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [pushMetaLoading, setPushMetaLoading] = useState(false);
  const [pushBannerError, setPushBannerError] = useState(null);
  const [pushBannerSuccess, setPushBannerSuccess] = useState(null);
  const [pushMeta, setPushMeta] = useState({
    vapidPublicKey: "",
    subscribed: false,
    subscriptionId: null,
    dailyDigestEnabled: true,
    iosAddToHomeScreenRequired: false,
    endpoint: null,
    p256dhKey: null,
    authKey: null,
  });
  const loadPushSubscriptionStatusV1 = async () => {
    if (!account) return;
    const platform = detectPushPlatform();
    const standalone = isStandalonePwaMode();
    setPushMetaLoading(true);
    setPushBannerError(null);
    try {
      const res = await managePushSubscriptionV1Mutation.mutateAsync({
        body: {
          action: "getPublicKey",
          endpoint: null,
          p256dhKey: null,
          authKey: null,
          platform,
          isStandalonePwa: standalone,
          dailyDigestEnabled: role === "worker" ? false : pushMeta.dailyDigestEnabled,
        },
        workspaceRole: role,
      });
      setPushMeta((prev) => ({
        ...prev,
        vapidPublicKey: res.vapidPublicKey,
        subscribed: res.subscribed,
        subscriptionId: res.subscriptionId,
        dailyDigestEnabled: res.dailyDigestEnabled,
        iosAddToHomeScreenRequired: res.iosAddToHomeScreenRequired,
      }));
    } catch (error) {
      setPushBannerError(error);
    } finally {
      setPushMetaLoading(false);
    }
  };
  useEffect(() => {
    if (notifDrawerOpen && account) {
      void loadPushSubscriptionStatusV1();
      void notificationsV1Query.refetch();
    }
  }, [notifDrawerOpen, account?.id]);
  const handleTogglePushSubscriptionV1 = async () => {
    if (!account) return;
    const platform = detectPushPlatform();
    const standalone = isStandalonePwaMode();
    setPushBannerError(null);
    setPushBannerSuccess(null);
    try {
      if (pushMeta.subscribed) {
        const unsub = await unsubscribeBrowserPush();
        const endpoint =
          (unsub.ok && unsub.endpoint) || pushMeta.endpoint || "";
        if (!endpoint) {
          setPushMeta((prev) => ({
            ...prev,
            subscribed: false,
            subscriptionId: null,
            endpoint: null,
          }));
          setPushBannerSuccess(t("已關閉本機推送通知。", "Disabled push notifications on this device."));
          return;
        }
        const res = await managePushSubscriptionV1Mutation.mutateAsync({
          body: {
            action: "unsubscribe",
            endpoint,
            p256dhKey: null,
            authKey: null,
            platform,
            isStandalonePwa: standalone,
            dailyDigestEnabled: false,
          },
          workspaceRole: role,
        });
        setPushMeta((prev) => ({
          ...prev,
          subscribed: res.subscribed,
          subscriptionId: res.subscriptionId,
          dailyDigestEnabled: res.dailyDigestEnabled,
          iosAddToHomeScreenRequired: res.iosAddToHomeScreenRequired,
          endpoint: null,
        }));
        setPushBannerSuccess(t("已關閉本機推送通知。", "Disabled push notifications on this device."));
        return;
      }

      let publicKey = pushMeta.vapidPublicKey;
      if (!publicKey) {
        const keyRes = await managePushSubscriptionV1Mutation.mutateAsync({
          body: {
            action: "getPublicKey",
            endpoint: null,
            p256dhKey: null,
            authKey: null,
            platform,
            isStandalonePwa: standalone,
            dailyDigestEnabled: role === "worker" ? false : pushMeta.dailyDigestEnabled,
          },
          workspaceRole: role,
        });
        publicKey = keyRes.vapidPublicKey;
        if (keyRes.iosAddToHomeScreenRequired) {
          setPushMeta((prev) => ({
            ...prev,
            vapidPublicKey: publicKey,
            iosAddToHomeScreenRequired: true,
          }));
          return;
        }
      }

      const subResult = await subscribeBrowserPush(publicKey);
      if (!subResult.ok) {
        setPushBannerError({
          errorCode: subResult.errorCode,
          message: subResult.message,
        });
        return;
      }

      const res = await managePushSubscriptionV1Mutation.mutateAsync({
        body: {
          action: "upsert",
          endpoint: subResult.endpoint,
          p256dhKey: subResult.p256dhKey,
          authKey: subResult.authKey,
          platform,
          isStandalonePwa: standalone,
          dailyDigestEnabled: role === "worker" ? false : pushMeta.dailyDigestEnabled,
        },
        workspaceRole: role,
      });
      setPushMeta({
        vapidPublicKey: res.vapidPublicKey,
        subscribed: res.subscribed,
        subscriptionId: res.subscriptionId,
        dailyDigestEnabled: res.dailyDigestEnabled,
        iosAddToHomeScreenRequired: res.iosAddToHomeScreenRequired,
        endpoint: subResult.endpoint,
        p256dhKey: subResult.p256dhKey,
        authKey: subResult.authKey,
      });
      setPushBannerSuccess(t("已成功開啟瀏覽器實時推送。", "Real-time browser push enabled."));
    } catch (error) {
      setPushBannerError(error);
    }
  };
  const handleToggleDailyDigestV1 = async (nextEnabled) => {
    if (!account || role === "worker") return;
    setPushBannerError(null);
    setPushBannerSuccess(null);
    setPushMeta((prev) => ({ ...prev, dailyDigestEnabled: nextEnabled }));
    if (pushMeta.subscribed && pushMeta.endpoint && pushMeta.p256dhKey && pushMeta.authKey) {
      try {
        const res = await managePushSubscriptionV1Mutation.mutateAsync({
          body: {
            action: "upsert",
            endpoint: pushMeta.endpoint,
            p256dhKey: pushMeta.p256dhKey,
            authKey: pushMeta.authKey,
            platform: detectPushPlatform(),
            isStandalonePwa: isStandalonePwaMode(),
            dailyDigestEnabled: nextEnabled,
          },
          workspaceRole: role,
        });
        setPushMeta((prev) => ({
          ...prev,
          dailyDigestEnabled: res.dailyDigestEnabled,
        }));
        setPushBannerSuccess(
          nextEnabled
            ? t("已開啟週一至週六 09:00 積壓彙總推送。", "Enabled 09:00 HKT daily digest.")
            : t("已關閉每日 09:00 積壓彙總推送。", "Disabled daily digest."),
        );
      } catch (error) {
        setPushBannerError(error);
      }
    }
  };
  const handleMarkAllNotificationsReadV1 = async () => {
    if (!account) return;
    try {
      await markNotificationsReadV1Mutation.mutateAsync({
        body: { markAll: true, notificationIds: [] },
        workspaceRole: role,
      });
    } catch (error) {
      setNotice(
        error?.message || t("未能標記全部已讀，請重試。", "Could not mark all notifications as read."),
        true,
      );
    }
  };
  const handleSelectNotificationV1 = (item) => {
    if (!item) return;
    if (!item.readAt && account) {
      markNotificationsReadV1Mutation.mutate({
        body: { markAll: false, notificationIds: [item.id] },
        workspaceRole: role,
      });
    }
    setNotifDrawerOpen(false);
    if (!item.caseId) return;
    const targetRecord =
      readStore().records.find((r) => r.id === item.caseId) ||
      db.records.find((r) => r.id === item.caseId);
    const fieldKey = item.targetFieldKey;
    if (worker) {
      if (item.kind === "caseReturned") {
        go("worker-needs-info", item.caseId, true);
        return;
      } else if (fieldKey === "photos") {
        go("worker-photo", item.caseId, true);
      } else if (
        ["items", "preset", "description", "model", "qty", "unit", "reference"].includes(
          fieldKey || "",
        )
      ) {
        go("worker-work", item.caseId, true);
      } else if (
        ["date", "address", "tower", "floor", "flat", "customer", "contact", "occupant", "phone", "brand"].includes(
          fieldKey || "",
        )
      ) {
        go("worker-basic", item.caseId, true);
      } else {
        go("worker-task-detail", item.caseId, true);
      }
    } else if (targetRecord) {
      open(targetRecord);
    } else if (item.kind === "caseSubmitted") {
      void refreshWorkspace().then(() => {
        const incoming = readStore().records.find(r => r.id === item.caseId);
        if (incoming) open(incoming);
        else go("office-inbox", "", true);
      }).catch(() => setNotice(t("未能載入工單，請重試。","Could not load the task. Try again."), true));
    } else {
      go("office-inbox", "", true);
    }
    if (fieldKey) {
      setActiveReturnAnchor({
        anchorId: makeFieldReturnAnchor(fieldKey),
        fallbackAnchorId: makeFieldReturnAnchor(fieldKey),
      });
    }
  };
  const [offlineQueueCounts, setOfflineQueueCounts] = useState({
    draftCount: 0,
    outboxCount: 0,
    pendingPhotoCount: 0,
    conflictCount: 0,
  });
  const [offlineConflicts, setOfflineConflicts] = useState([]);
  const [queuedChangesByCase, setQueuedChangesByCase] = useState({});
  const [conflictDrawerOpen, setConflictDrawerOpen] = useState(false);
  const [isOfflineSyncing, setIsOfflineSyncing] = useState(false);
  const [offlineSyncError, setOfflineSyncError] = useState(null);
  const [offlineSyncSuccess, setOfflineSyncSuccess] = useState(null);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  const [conflictDrawerError, setConflictDrawerError] = useState(null);
  const [conflictDrawerSuccess, setConflictDrawerSuccess] = useState(null);
  const offlineSinceRef = useRef(null);
  const refreshOfflineQueueState = async () => {
    try {
      const [counts, conflicts, operations, photos] = await Promise.all([
        offlineDb.getCounts(),
        offlineDb.listConflicts(),
        offlineDb.listOutbox(),
        offlineDb.listPhotos(["pending", "uploading", "failed"]),
      ]);
      const byCase = {};
      for (const {caseId} of [...operations, ...photos]) byCase[caseId] = (byCase[caseId] || 0) + 1;
      setQueuedChangesByCase(byCase);
      setOfflineQueueCounts(counts);
      setOfflineConflicts(conflicts);
      return { counts, conflicts };
    } catch {
      return { counts: offlineQueueCounts, conflicts: offlineConflicts };
    }
  };
  const telemetryCollectorRef = useRef(null);
  const stepTelemetryRef = useRef(null);
  useEffect(() => {
    if (!fieldStudy.joined) return;
    const scope = fieldStudy.telemetryScope;
    const collector = createTelemetryCollector({
      workspaceRole:account?.role,
      transport: (path,options) => {
        const headers = new Headers(options.headers);
        if (scope) headers.set("X-Study-Scope",scope);
        return sessionFetch(path,{...options,headers});
      },
    });
    telemetryCollectorRef.current = collector;
    return () => { collector.dispose(); telemetryCollectorRef.current = null; };
  }, [account?.id,account?.role,fieldStudy.joined,fieldStudy.telemetryScope]);
  useEffect(() => {
    if (!account || !editAllowed || !record?.id) return;
    const step = ["worker-basic", "worker-work", "worker-photo", "worker-review"].includes(route.screen)
      ? route.screen
      : (route.screen === "office-quote" || route.screen === "office-case")
        ? `office-${Math.max(0, Math.min(4, officeStep))}` : null;
    if (!step) return;
    const collector = telemetryCollectorRef.current;
    if (!collector) return;
    const clock = createStepClock(Date.now(), !document.hidden);
    const activity = event => {
      if (event.target?.closest?.(".ux-main, dialog.ux-modal")) clock.interact(Date.now());
    };
    const checkpoint = () => {
      const now = Date.now();
      const sample = clock.drain(now);
      if (sample) collector.enqueue(createStepLeaveEvent(record.id, step, sample.active, {
        occurredAtMs: now, gaps:sample
      }));
    };
    const flush = () => {checkpoint(); void collector.flush();};
    const visibility = () => {clock.visibility(Date.now(),!document.hidden);flush();};
    stepTelemetryRef.current = flush;
    const events = ["pointerdown","input","keydown","scroll"];
    events.forEach(name=>document.addEventListener(name,activity,true));
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("pagehide",flush);
    const timer = setInterval(()=>{if (!document.hidden) checkpoint();},300000);
    return () => {
      checkpoint();
      stepTelemetryRef.current = null;
      clearInterval(timer);
      events.forEach(name=>document.removeEventListener(name,activity,true));
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pagehide",flush);
    };
  }, [route.screen, officeStep, record?.id, account?.id, account?.role, editAllowed, fieldStudy.joined, fieldStudy.telemetryScope]);
  useEffect(() => {
    void registerServiceWorker("/sw.js");
    void refreshOfflineQueueState();
  }, []);
  useEffect(() => {
    if (!online) {
      if (offlineSinceRef.current == null) {
        offlineSinceRef.current = Date.now();
      }
      if (record?.id) {
        telemetryCollectorRef.current?.enqueue(createOfflineEvent(record.id));
      }
      return;
    }
    if (offlineSinceRef.current != null && record?.id) {
      telemetryCollectorRef.current?.enqueue(createReconnectEvent(record.id));
      void telemetryCollectorRef.current?.flush();
    }
    if (account && (offlineQueueCounts.outboxCount > 0 || offlineQueueCounts.pendingPhotoCount > 0) && !isOfflineSyncing) {
      void handleSyncOfflineQueuesV1();
    }
  }, [online]);
  const handleSyncOfflineQueuesV1 = async () => {
    if (isOfflineSyncing) return;
    setIsOfflineSyncing(true);
    setOfflineSyncError(null);
    setOfflineSyncSuccess(null);
    const offlineDurationMs =
      offlineSinceRef.current != null
        ? Math.max(0, Date.now() - offlineSinceRef.current)
        : 0;
    try {
      const result = await flushOfflineQueues({
        uploadAsset: (caseId, input, opts) =>
          uploadCaseAssetV1Mutation.mutateAsync({
            caseId,
            input,
            workspaceRole: opts.workspaceRole,
            idempotencyKey: opts.idempotencyKey,
          }),
        syncBatch: (body, opts) =>
          syncBatchV1Mutation.mutateAsync({
            body,
            workspaceRole: opts.workspaceRole,
          }),
        workspaceRole: role,
        offlineDurationMs,
      });
      await refreshOfflineQueueState();
      if (result.unauthorized) {
        setOfflineSyncError({
          errorCode: result.errorCode || "UNAUTHORIZED",
          message:
            result.errorMessage ||
            "登入已過期，請重新登入後繼續同步（本機草稿已保留）。",
        });
        return;
      }
      if (result.errorCode && result.errorMessage) {
        setOfflineSyncError({
          errorCode: result.errorCode,
          message: result.errorMessage,
        });
        return;
      }
      offlineSinceRef.current = null;
      if (result.conflictCount > 0) {
        setConflictDrawerOpen(true);
        setOfflineSyncSuccess(
          t(
            `已同步 ${result.appliedCount} 項，另有 ${result.conflictCount} 項版本衝突待人工核對。`,
            `Synced ${result.appliedCount} item(s); ${result.conflictCount} conflict(s) require manual review.`,
          ),
        );
      } else if (
        result.appliedCount > 0 ||
        result.duplicateCount > 0 ||
        result.photosUploaded > 0
      ) {
        setOfflineSyncSuccess(
          t(
            `離線同步完成：上傳 ${result.photosUploaded} 張相片，已套用 ${result.appliedCount} 項操作。`,
            `Offline sync complete: ${result.photosUploaded} photo(s) uploaded, ${result.appliedCount} operation(s) applied.`,
          ),
        );
      }
      if (result.appliedCount > 0) {
        for (const itemRes of result.results || []) {
          if (itemRes.outcome === "applied" || itemRes.outcome === "duplicate") {
            clearDraftCache(account, itemRes.caseId);
          }
        }
        void v1QueryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
        void refreshWorkspace().catch(() => {});
      }
    } finally {
      setIsOfflineSyncing(false);
    }
  };
  const handleResubmitConflictV1 = async (conflict, choices) => {
    if (isResolvingConflict) return;
    setIsResolvingConflict(true);
    setConflictDrawerError(null);
    setConflictDrawerSuccess(null);
    try {
      const resolvedOp = buildResolvedConflictOperation(conflict, choices);
      await offlineDb.enqueueOperation(resolvedOp);
      await offlineDb.removeConflict(conflict.operationId);
      await handleSyncOfflineQueuesV1();
      setConflictDrawerSuccess(
        t(
          `已基於最新 v${conflict.conflictDetail.currentServerVersion} 重新提交裁決結果。`,
          `Resubmitted resolution based on latest v${conflict.conflictDetail.currentServerVersion}.`,
        ),
      );
    } catch (error) {
      setConflictDrawerError({
        errorCode: error?.errorCode || "CONFLICT_RESUBMIT_FAILED",
        message:
          error?.message ||
          t("重新提交衝突裁決失敗，請重試。", "Failed to resubmit conflict resolution. Please retry."),
      });
    } finally {
      setIsResolvingConflict(false);
    }
  };
  const handleDiscardLocalConflictV1 = async (conflict) => {
    setConflictDrawerError(null);
    await offlineDb.removeConflict(conflict.operationId);
    await refreshOfflineQueueState();
    setConflictDrawerSuccess(
      t(
        "已放棄本地離線修改並採用伺服器最新版本。",
        "Discarded local offline changes and adopted server version.",
      ),
    );
    void v1QueryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
  };
  const notificationUnreadCount = notificationsV1Query.data?.unreadCount ?? 0;
  const notificationActionRequiredUnreadCount =
    notificationsV1Query.data?.actionRequiredUnreadCount ?? 0;
  const v1CaseDetailQuery = useCaseDetailV1Query({
    caseId: record && !record.localOnly ? record.id : null,
    markReviewOpened: Boolean(!worker && record?.officeAssigneeCode === account?.id && record?.status === "submitted"),
    enabled: Boolean(account && record && !record.localOnly),
  });
  const caseBallState = r => resolveBallState(r);
  const structuredFeedbackItems = record
    ? normalizeFeedbackItems(record.feedbackItems?.length ? record.feedbackItems : record.feedback)
    : [];
  const unresolvedStructuredFeedback = structuredFeedbackItems.filter((f) => !f.resolved);
  const resolutionDrafts = { ...localResolutions };
  const priorSubmission = record?.serviceDocuments?.at(-1)?.snapshot;
  if (worker && record?.status==="needsInfo" && priorSubmission) {
    for (const fb of unresolvedStructuredFeedback) {
      const draft = localResolutions[fb.id] ?? {addressed:fb.addressed,workerReply:fb.workerReply || ""};
      resolutionDrafts[fb.id] = { ...draft, fieldChanged:hasReturnedFieldChanged(fb.fieldKey,fb.itemId,record,priorSubmission) };
    }
  }
  const canOfficeStageReturn = Boolean(
    !worker && canProcessOffice && record?.source === "worker" && !record.deletedAt && ["submitted", "draft"].includes(record.status),
  );
  const workerServiceSnapshot =
    record && record.source === "worker" ? extractWorkerSnapshot(record) : null;
  const pendingL1Corrections =
    !worker && record && record.source === "worker" && workerServiceSnapshot
      ? computePendingCorrections(workerServiceSnapshot, record, correctionReasonMap)
      : [];
  const pendingL1ByKey = new Map(
    pendingL1Corrections.map((entry) => [
      makeCorrectionKey(entry.fieldKey, entry.itemId),
      entry,
    ]),
  );
  const resolvedInPlaceCorrections =
    v1CaseDetailQuery.data?.inPlaceCorrections ?? record?.inPlaceCorrections ?? [];
  const resolvedIssuedDocuments =
    v1CaseDetailQuery.data?.versionMeta?.issuedDocuments ??
    record?.versionMeta?.issuedDocuments ??
    [];
  const workerCanResubmit =
    !record || record.status !== "needsInfo"
      ? true
      : canResubmitReturnedCase(structuredFeedbackItems, resolutionDrafts);
  const workerNeedsInfo = ownRecords.filter(r => r.status === "needsInfo");
  const workerDrafts = ownRecords.filter(r => r.status === "editing");
  const officeQueuePriority = { submitted: 0, revision: 1, approved: 2, draft: 3, needsInfo: 4 };
  const officeQueue = db.records
    .filter(r => !r.deletedAt && !(r.source === "worker" && r.status === "editing") && r.status !== "issued")
    .map((r, n) => [r, n])
    .sort((a, b) =>
      ((officeQueuePriority[a[0].status] ?? 9) - (officeQueuePriority[b[0].status] ?? 9)) ||
      (caseBallState(b[0]).waitingMinutes - caseBallState(a[0]).waitingMinutes) ||
      a[1] - b[1],
    )
    .map(([r]) => r);
  const publicQueue = officeQueue.filter(r => !r.officeAssigneeCode && !r.localOnly);
  const publicCount = publicQueue.length;
  const scopedOfficeQueue = officeQueue.filter(r => officeScope === "all" ||
    (officeScope === "mine" ? (r.officeAssigneeCode === account?.id || r.localOnly) : !r.officeAssigneeCode && !r.localOnly));
  const historyMatches = (r) => [r.serviceNo, r.ref, r.customer, r.address, r.date]
    .some(value => String(value || "").toLowerCase().includes(historyQuery.trim().toLowerCase()));
  const officeCounts = {
    submitted: scopedOfficeQueue.filter(r => r.status === "submitted").length,
    revision: scopedOfficeQueue.filter(r => r.status === "revision").length,
    approved: scopedOfficeQueue.filter(r => r.status === "approved").length,
    draft: scopedOfficeQueue.filter(r => r.status === "draft").length,
    needsInfo: scopedOfficeQueue.filter(r => r.status === "needsInfo").length,
  };
  const nextOfficeTask = record && officeQueue.find(r => r.id !== record.id && r.officeAssigneeCode === account?.id && ["submitted","revision","draft"].includes(r.status));
  const deletedDrafts = db.records.filter(r => r.deletedAt && (worker ? r.source === "worker" && r.owner === account?.email : r.status === "draft"));
  const editorScreens = ["worker-basic","worker-work","worker-photo","worker-review","office-quote","office-case"];
  const canLeave = () =>
    !officeDirty ||
    window.confirm(
      t(
        "有未儲存的項目或發票修改，確定放棄並離開？",
        "Discard unsaved project or invoice changes and leave?",
      ),
    );
  const go = (screen, id = "", force = false) => {
    screen=({"office-quotes":"office-inbox","office-archive":"office-index","worker-timeline":"worker-tasks"})[screen]||screen;
    if (!force && !canLeave()) return;
    const leavingDraft = record && (editorTouched || (!record.localOnly && [record.customer,record.address,record.notes,record.items?.length].some(Boolean))) && ["editing","draft","needsInfo","revision"].includes(record.status) && editorScreens.includes(route.screen) && (!editorScreens.includes(screen) || (id && id !== record.id));
    if (!force && leavingDraft && !window.confirm(t("內容尚未確認。是否儲存到草稿並離開？未確認報價不會進入 INDEX；取消可繼續填寫。","Content is not confirmed. Save as draft and leave? Unconfirmed quotes stay out of INDEX. Cancel to keep editing."))) return;
    setFeedbackTarget(null);
    setTransferCode("");
    if (!editorScreens.includes(screen) || id !== record?.id) setEditorTouched(false);
    if (record?.localOnly && !editorTouched && (!editorScreens.includes(screen) || id !== record.id)) {
      const next = {...readStore(), records: readStore().records.filter(r => r.id !== record.id)};
      setRuntimeStore(next); setDb(next); clearDraftCache(account, record.id);
    }
    setOfficeDirty(false);
    setOfficeStep(0);
    setRoute((r) => ({ ...r, screen, id }));
    setMenu(false);
    setModal("");
    setNotice("");
    setQuery(""); setSource("all"); setStatus(screen==="office-inbox"?"pending":"all"); setBulkIds([]); setProjectFilter("");
    setPreviewRev(null);
    window.scrollTo({ top: 0 });
  };
  const acceptWorkspace = (next, canonical = next) => {
    setRuntimeStore(next);
    serverRecords.current = new Map(canonical.records.filter(r=>!r.localOnly).map((r) => [r.id, r]));
    setDb(next);
  };
  const acceptRecord = (item) => {
    if(serverRecords.current.get(item.id)?.serverVersion>item.serverVersion)return;
    serverRecords.current.set(item.id, item);
    setDb((current) => {
      const next = { ...current, records: current.records.some(r=>r.id===item.id)?current.records.map((r) => r.id === item.id ? item : r):[...current.records,item] };
      setRuntimeStore(next);
      return next;
    });
  };
  const refreshWorkspace = async () => acceptWorkspace(await workspace());
  const queueSave = (item, draftAccount = account) => {
    const epoch = (saveEpochs.current.get(item.id) || 0) + 1;
    saveEpochs.current.set(item.id, epoch);
    const previous = pendingSaves.current.get(item.id) || Promise.resolve();
    const pending = previous.then(async () => {
      if (saveEpochs.current.get(item.id) !== epoch) return serverRecords.current.get(item.id) || null;
      await new Promise(resolve => setTimeout(resolve, 250));
      if (saveEpochs.current.get(item.id) !== epoch) return serverRecords.current.get(item.id) || null;
      const version = serverRecords.current.get(item.id)?.serverVersion;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const baseRecord = serverRecords.current.get(item.id);
        const existingOps = await offlineDb.listOutbox();
        if (version == null && item.localOnly) {
          const prevCreates = existingOps
            .filter((op) => op.caseId === item.id && op.kind === "createCase")
            .map((op) => op.operationId);
          if (prevCreates.length) await offlineDb.removeOutboxOperations(prevCreates);
          await offlineDb.enqueueOperation({
            operationId: generateClientIdV4(),
            kind: "createCase",
            caseId: item.id,
            baseServerVersion: null,
            queuedAt: new Date().toISOString(),
            retryCount: 0,
            createPayload: {
              date: item.date || today(),
              customerType: item.customerType || "property",
              address: item.address || "",
              tower: item.tower || "",
              floor: item.floor || "",
              flat: item.flat || "",
              customer: item.customer || "",
              contact: item.contact || "",
              occupant: item.occupant || "",
              phone: item.phone || "",
            },
            patchPayload: null,
            submitPayload: null,
          });
        } else {
          const allowedTextKeys = [
            "date", "address", "tower", "floor", "flat", "customerType", "customer",
            "contact", "occupant", "phone", "brand", "material", "notes",
            "serviceRemark1", "serviceRemark2", "serviceRemark3",
            ...(worker ? ["startedAt", "completedAt"] : [
              "projectCode", "projectName", "contractRef", "coverage", "coverageNotes",
              "remark", "remarkTemplate", "paymentTerms", "invoiceDate", "invoiceRef",
              "discountAmount", "chargeAmount",
            ]),
          ];
          const patchFields = {};
          for (const key of allowedTextKeys) {
            const nextVal = item[key];
            const prevVal = baseRecord ? baseRecord[key] : undefined;
            if (nextVal !== undefined && nextVal !== prevVal) {
              patchFields[key] = nextVal == null ? "" : String(nextVal);
            }
          }
          if (Object.keys(patchFields).length === 0 && item.notes !== undefined) {
            patchFields.notes = String(item.notes ?? "");
          }
          const prevPatches = existingOps
            .filter((op) => op.caseId === item.id && op.kind === "patchCase")
            .map((op) => op.operationId);
          if (prevPatches.length) await offlineDb.removeOutboxOperations(prevPatches);
          await offlineDb.enqueueOperation({
            operationId: generateClientIdV4(),
            kind: "patchCase",
            caseId: item.id,
            baseServerVersion: version ?? item.serverVersion ?? 0,
            queuedAt: new Date().toISOString(),
            retryCount: 0,
            createPayload: null,
            patchPayload: {
              fields: patchFields,
              correctionReasons: [],
            },
            submitPayload: null,
          });
        }
        await offlineDb.saveDraft({
          caseId: item.id,
          serverVersion: version ?? item.serverVersion ?? 0,
          updatedAt: new Date().toISOString(),
          record: item,
        });
        telemetryCollectorRef.current?.enqueue(createQueuedOfflineEvent(item.id));
        await refreshOfflineQueueState();
        setNotice(t("目前離線或連線不穩，修改已保存在本機草稿；恢復連線後會自動同步。", "You appear offline or the connection is unstable. Changes are saved in a local draft and will sync when connection returns."),true);
        return null;
      }
      const {photos, ...creation} = item;
      const saved = version == null && item.localOnly
        ? await apiCreateCase({...creation, clientId: item.id})
        : await apiSaveCase({ ...item, serverVersion: version });
      serverRecords.current.set(item.id, saved);
      if (saveEpochs.current.get(item.id) === epoch) { clearDraftCache(draftAccount, item.id); acceptRecord(saved); }
      else { const latest=readStore().records.find(r=>r.id===item.id); if(latest){const draft={...latest,localOnly:false,serverVersion:saved.serverVersion};cacheDraft(draftAccount,draft,saved.serverVersion);const state={...readStore(),records:readStore().records.map(r=>r.id===item.id?draft:r)};setRuntimeStore(state);setDb(state);} }
      return saved;
    }).catch(async (error) => {
      if (!error?.status || error.status >= 500) {
        setNotice(t("目前離線或連線不穩，修改已保存在本機草稿；恢復連線後會自動同步。", "You appear offline or the connection is unstable. Changes are saved in a local draft and will sync when connection returns."),true);
      } else if (error.status === 409) {
        setNotice(t("此任務有其他人同時修改。你的輸入仍保存在本機草稿，請核對最新資料後再儲存。", "This record changed elsewhere. The latest version was reloaded."),true);
        // Keep this editor intact; do not silently replace a conflicting draft.
      } else {
        setNotice(t("未能儲存，輸入已保留。請重試；如登入已過期，請重新登入。", "Could not save. Your input is retained. Retry, or sign in again if your session expired."),true);
      }
      return null;
    });
    pendingSaves.current.set(item.id, pending);
    return pending;
  };
  const runAction = async (item, action, payload) => {
    let pending = pendingSaves.current.get(item.id);
    while(pending) {
      await pending;
      const newest=pendingSaves.current.get(item.id);
      if(newest===pending)break;
      pending=newest;
    }
    if (pending && await pending === null) {
      const latest = readStore().records.find(r => r.id === item.id);
      if (!latest || await queueSave(latest) === null) throw new Error("save-failed");
    }
    if (item.localOnly && !serverRecords.current.get(item.id)?.serverVersion && !pending) await queueSave(item);
    const current = serverRecords.current.get(item.id);
    if (!current) throw new Error("not-found");
    const completed=["submit","return","confirm"].includes(action);
    if(completed){fieldStudy.finishTime();stepTelemetryRef.current?.();}
    const changed = await caseAction(current, action, payload);
    if (completed) {
      if (!worker) fieldStudy.ask(item.id, action, changed.serverVersion);
      void fieldStudy.flush();
    }
    clearDraftCache(account,item.id);
    acceptRecord(changed);
    return changed;
  };
  function openWorkspace(staff, data, goHome = false) {
    const merged = mergeDraftCache(data, staff);
    acceptWorkspace(merged.workspace, data);
    setAccount(staff);
    setChoosingWorkspace(false);
    merged.recovered.forEach(item => queueMicrotask(() => queueSave(item, staff)));
    const requested = getRoute();
    if (goHome || ["login", "forgot-password", "reset-sent", "mfa"].includes(requested.screen)) {
      go(staff.role === "worker" ? "worker-tasks" : "office-inbox", "", true);
      if (needsGuide(staff)) setModal("guide");
    } else {
      setRoute(routeForStaff(requested, staff));
    }
  }
  useEffect(() => {
    if (getRoute().screen === "login" && new URLSearchParams(location.search).get("switchAccount") === "1") {
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const staff = await currentAccount();
        if (cancelled) return;
        if (staff.canResearch && getRoute().screen === "login") return;
        if (staff.canWork && !selectedWorkspaceRole()) {
          setChoosingWorkspace(true);
          return;
        }
        const data = await workspace();
        if (cancelled) return;
        openWorkspace(staff, data);
      } catch (error) {
        if (!cancelled) {
          if (error.status === 401) { setAccount(null); go("login", "", true); }
          else setNotice(t("暫時無法連接伺服器，請重新整理。", "Cannot reach the server. Please refresh."));
        }
      } finally { if (!cancelled) setAuthLoading(false); }
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (route.screen !== "users" || !account?.canManage) return;
    staffDirectory().then(setStaffList).catch(() => setNotice(t("未能載入員工清單。", "Could not load staff directory.")));
  }, [route.screen, account?.canManage]);
  useEffect(()=>{
    if(!account)return;
    let cancelled=false,fetching=false;
    const refresh=async()=>{
      if(fetching || document.visibilityState!=="visible")return;
      fetching=true;
      const tokenAtStart = sessionToken();
      try{
        const requestedVersions=new Map([...serverRecords.current].map(([id,r])=>[id,r.serverVersion]));
        const next=await workspace({ conditional: true });
        if (!cancelled) setTaskRefreshFailed(false);
        if(!cancelled && next){
          const merged=mergeWorkspace(next,serverRecords.current,readStore(),new Set(readDraftCache(account).map(entry=>entry.record.id)),requestedVersions);
          setRuntimeStore(merged);setDb(merged);

        }
      }catch(error){
        if (!cancelled && error.status !== 401) setTaskRefreshFailed(true);
        if (!cancelled && error.status === 401 && tokenAtStart === sessionToken()) {
          setSessionToken(null);
          setWorkspaceRole(null);
          window.location.replace("/?screen=login&lang="+encodeURIComponent(route.lang));
        }
      }finally{fetching=false;}
    };
    taskRefresh.current = refresh;
    const timer=setInterval(refresh,5000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{cancelled=true;taskRefresh.current=null;clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[account?.id,route.screen]);
  const refreshNotice = taskRefreshFailed && (
    <div className="ux-callout" role="status">
      {t("未能更新任務，以下是上次載入的資料。","Tasks could not be refreshed. Showing the last loaded data.")}
      <Btn onClick={() => void taskRefresh.current?.()}>{t("重新載入","Reload")}</Btn>
    </div>
  );
  const jumpFeedback = (r,f) => {
    if(f.missing)setValidationAttempted(true);

    const { step } = resolveReturnAnchor({ fieldKey: f.field, itemId: f.itemId, photoId: f.photoId });
    go(f.screen || step, r.id);
    setActiveReturnAnchor(null);
    setFeedbackTarget({id:f.id,field:f.field,text:f.missing?t(f.text,f.en):f.text});
    setNotice(t("需要確認：","Please check: ")+(f.missing?t(f.text,f.en):f.text), true);
    if(["model","qty"].includes(f.field)){
      const item=r.items.find(i=>i.id===f.itemId)||(r.items.length===1?r.items[0]:null);
      if(item&&["needsInfo","editing"].includes(r.status)){setEditItem({...item});setModal("item");}
      else setNotice(t("請選擇需要修改的工作項目。問題：","Choose the work item to correct. Question: ")+f.text, true);
    }
  };
  const focusIssue = (issue,quiet=false) => {
    if(!quiet)setValidationAttempted(true);
    if(worker){go(["worker-basic","worker-work","worker-photo"][issue.step]||"worker-review",record.id);}
    else setOfficeStep(issue.step);
    if(!worker&&issue.field.startsWith("price-"))setPricingExpandedId(issue.itemId||issue.field.slice(6));
    setFeedbackTarget({field:issue.field,text:t(issue.hk,issue.en)});
    if(!quiet){
      const msg = ["project","discountAmount"].includes(issue.field) ? "" : t(issue.hk,issue.en);
      setNotice(msg, Boolean(msg));
    }
    if(["qty","model","brand"].includes(issue.field)&&issue.itemId){const item=record.items.find(i=>i.id===issue.itemId);if(item){setEditItem({...item});setModal("item")}}
  };
  const nextWorker = (step,screen) => {
    const issue=firstFormIssue(issues.filter(e=>e.step<=step),workerStepIndex);if(issue){fieldStudy.track("validation_error",issue.field);focusIssue(issue);return;}go(screen,record.id);
  };
  const moveOffice = step => {
    const discountError=issues.find(issue=>issue.field==="discountAmount");
    if(officeStep===1&&step>1&&discountError){
      fieldStudy.track("validation_error","discountAmount");focusIssue(discountError);return;
    }
    // Allow office staff to freely inspect all 5 steps (e.g. view site notes/photos or return to worker)
    // before filling Project Code or unit price. Full validation still runs on final confirmation.
    setFeedbackTarget(null);setOfficeStep(step);
    requestAnimationFrame(()=>document.querySelector(".service-steps")?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}));
  };
  const feedbackLink = (r,f) => {
    const addressed=!f.missing&&!f.resolved&&f.addressed;
    return <button key={f.id} className={"ux-feedback ux-feedback-link "+(addressed?"feedback-addressed":"important-feedback")} onClick={()=>addressed?go("worker-review",r.id):jumpFeedback(r,f)}><b>{addressed?t("已修改：","Updated: "):""}{feedbackLabel(f.field,t)}</b><p>{f.missing?t(f.text,f.en):f.text}</p><span>{addressed?t("前往重新提交","Go to resubmit"):t("前往查看／修改","Go to details / correct")} →</span></button>;
  };
  const commit = (next) => {
    const previous = readStore();
    const original = new Map(previous.records.map((r) => [r.id, r]));
    const changed = next.records.filter(r => original.get(r.id) !== r);
    if (next.records.some((r) => !original.has(r.id))) {
      setNotice(t("請使用建立任務入口。", "Use Create task to add a record."), true);
      return false;
    }
    setRuntimeStore(next);
    setDb(next);
    changed.forEach(item=>queueSave(item));
    return true;
  };
  const update = (patch) => {
    if (!record) return;
    const latest = readStore();
    setEditorTouched(true);
    const currentRecord=latest.records.find(r=>r.id===record.id)||record;
    const addressedFeedbackIds=(currentRecord.feedback||[])
      .filter(f=>!f.resolved && (f.addressed || feedbackTarget?.id===f.id ||
        (worker && Object.hasOwn(patch,f.field) && patch[f.field]!==currentRecord[f.field])))
      .map(f=>f.id);
    const changedRecord = { ...currentRecord, ...patch,
      feedback:(currentRecord.feedback||[]).map(f=>addressedFeedbackIds.includes(f.id)?{...f,addressed:true}:f),
      addressedFeedbackIds, technician:record.technician, lastEditedById:account.id,lastEditedByName:account.name };
    if (worker && currentRecord.status === "needsInfo" && unresolvedStructuredFeedback.length > 0) {
      const patchKeys = new Set(Object.keys(patch));
      setResolutionDrafts((prev) => {
        const next = { ...prev };
        for (const fb of unresolvedStructuredFeedback) {
          const target = fb.itemId ? "items" : fb.fieldKey;
          if (!patchKeys.has(target)) continue;
          const existing = next[fb.id] || { workerReply: fb.workerReply || "" };
          const before = { [target]: currentRecord[target] };
          if (!hasReturnedFieldChanged(fb.fieldKey,fb.itemId,patch,before)) continue;
          const initial = existing.initial || before;
          const fieldChanged = hasReturnedFieldChanged(fb.fieldKey,fb.itemId,patch,initial);
          next[fb.id] = { ...existing, initial, fieldChanged, addressed:false };
        }
        return next;
      });
    }
    if(feedbackTarget?.id)setFeedbackTarget(null);
    const remainingIssues=formIssues(changedRecord,worker,db.projects||[]);
    if(!remainingIssues.length || (feedbackTarget?.field&&!remainingIssues.some(issue=>issue.field===feedbackTarget.field)))setNotice("");
    cacheDraft(account, changedRecord, serverRecords.current.get(record.id)?.serverVersion);
    return commit({
      ...latest,
      records: latest.records.map((r) =>
        r.id === record.id ? changedRecord : r,
      ),
    });
  };
  const hydrateAndTrackCase = (r) => {
    if (!r || r.localOnly) return;
    const isOfficeReview = !worker && r.officeAssigneeCode === account?.id && r.source === "worker" && r.status === "submitted";
    const needsFullSnapshots = ["approved", "issued"].includes(r.status) || r.serviceDocuments?.some(d => !d.snapshot);
    if (isOfficeReview || needsFullSnapshots) {
      const epoch=saveEpochs.current.get(r.id);
      void getCaseDetail(r.id).then(full => {
        // Detail requests must not replace typing that started while they were in flight.
        if (full && epoch===saveEpochs.current.get(r.id) && !readDraftCache(account).some(d=>d.record.id===r.id)) acceptRecord(full);
      }).catch(() => {});
    }
  };
  const changeOfficeAssignment = async (r, target = "", review = false) => {
    if (busy) return;
    setBusy(true);
    setAssignmentAction(r.id);
    try {
      const current = await flushCaseSavesForV1(r);
      const assigned = await assignOfficeCase(current, target);
      acceptRecord(assigned);
      void directoryQuery.refetch();
      setTransferCode("");
      setModal("");
      void notificationsV1Query.refetch();
      if (!target) {
        setOfficeScope("mine");
        if (review) open(assigned);
        else if (route.id === r.id) hydrateAndTrackCase(assigned);
      }
      setNotice(target ? t("已轉交給 "+assigned.officeAssigneeName+" 跟進。", "Transferred to "+assigned.officeAssigneeName+".") : "");
    } catch (error) {
      void taskRefresh.current?.();
      void directoryQuery.refetch();
      setNotice(error.status === 409 || error.status === 403
        ? t("負責人或工單版本已更新，請查看最新資料。", "The assignee or task version changed. Check the latest details.")
        : t("未能更新負責人，請重試。", "Could not update the assignee. Try again."), true);
    } finally { setBusy(false); setAssignmentAction(""); }
  };
  const officeAssignmentControls = r => {
    if (r.localOnly) return null;
    const canTransfer = intakeMember && r.officeAssigneeCode && !otherOfficeHandler && r.status !== "issued";
    return <div className="office-assignment-controls">
      <div>
        <span>{t("跟進人","Reviewer")}</span>
        <strong>{r.officeAssigneeName || t("未領取","Unclaimed")}</strong>
        {!r.officeAssigneeCode && intakeMember && !mayClaim(r) &&
          <small>{t("本人提交，須由同事覆核","A colleague must review your submission")}</small>}
      </div>
      {!r.officeAssigneeCode && mayClaim(r) && <Btn primary disabled={busy} onClick={()=>void changeOfficeAssignment(r)}>
        {assignmentAction===r.id?t("領取中…","Claiming…"):t("領取任務","Claim task")}
      </Btn>}
      {canTransfer && <Btn disabled={busy || stagedReturnItems.length > 0 || !candidates(r).length} onClick={()=>{
        setTransferCode("");
        setNotice("");
        setModal("transfer");
        void directoryQuery.refetch();
      }}>{t("轉交同事","Transfer")}</Btn>}
    </div>;
  };
  const editRecord = async r => {
    try {
      if (["approved", "issued"].includes(r.status)) await runAction(r, "start-revision");
      hydrateAndTrackCase(r);
      go(r.source === "worker" && ["submitted", "needsInfo"].includes(r.status) ? "office-case" : "office-quote", r.id);
    } catch { setNotice(t("狀態已改變，請重新開啟任務。", "Status changed. Reopen the task."),true); }
  };
  const open = (r) => {
    hydrateAndTrackCase(r);
    if(["approved","issued"].includes(r.status)){go("office-confirmed",r.id);return;}
    if (route.screen === "office-index" || route.screen === "office-archive") { go("office-confirmed",r.id); return; }
    go(
      r.source === "worker" && ["submitted", "needsInfo"].includes(r.status)
        ? "office-case"
        : "office-quote",
      r.id,
    );
  };
  const create = () => {
    const r = {...makeRecord(worker ? "worker" : "office"), owner:account.email,
      technician:account.name, createdById:account.id, localOnly:true};
    const next = {...readStore(), records:[r,...readStore().records]};
    setRuntimeStore(next); setDb(next);
    go(worker ? "worker-basic" : "office-quote", r.id);
  };
  const logout = () => {
    if (!busy) { setMenu(false); setModal("signout"); }
  };
  const confirmLogout = async (rating) => {
    if (busy) return;
    setBusy(true);
    stepTelemetryRef.current?.();
    const saves = await Promise.allSettled(pendingSaves.current.values());
    if (saves.some(r=>r.status==="rejected" || r.value===null) && modal!=="signout-unsynced") {
      setBusy(false);
      setModal("signout-unsynced");
      return;
    }
    pendingSaves.current.clear();
    saveEpochs.current.clear();
    const ratingSaved = await finishDailyEffort(rating?.invitation,rating?.effort);
    let remoteFailed=false;
    try { await signOut(); } catch { remoteFailed=true; }
    setBusy(false);
    resetWorkspaceV1Cache();
    v1QueryClient.removeQueries({ queryKey: v1QueryKeys.all });
    setAccount(null);
    acceptWorkspace({ version: 4, records: [], projects: [], sheets: [], sampleRows: [], parts: [], counters: { worker: 0, office: 0 } });
    setEmail("");
    setPassword("");
    go("login", "", true);
    setNotice(remoteFailed ? t("本機已登出，未能確認伺服器已結束連線。","Signed out locally. Server sign-out could not be verified.") : ratingSaved===false ? t("已登出。評分未能送達。","Signed out. Rating could not be sent.") : t("已登出。","Signed out."),remoteFailed);
  };
  useEffect(() => {
    document.documentElement.lang = route.lang;
    const q = new URLSearchParams(location.search);
    q.set("screen",route.screen);q.set("lang",route.lang);q.delete("id");
    if (account) q.set("role", account.role);
    if (route.screen !== "login") q.delete("switchAccount");
    if (route.id) q.set("id", route.id);
    history.replaceState(null, "", "?" + q);
  }, [route, account]);
  useEffect(() => {
    const warn = (e) => {
      if (officeDirty || editorTouched) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [officeDirty,editorTouched]);
  useEffect(() => {
    const f = () => {
      const requested = getRoute();
      setRoute(account ? routeForStaff(requested, account) : requested);
    };
    const net = async () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && account) {
        const queuedCaseIds = new Set((await offlineDb.listOutbox()).map((op) => op.caseId));
        for (const entry of readDraftCache(account)) {
          if (queuedCaseIds.has(entry.record.id)) continue;
          const item=readStore().records.find(r=>r.id===entry.record.id);
          if(item) queueSave(item);
        }
      }
    };
    window.addEventListener("popstate", f);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      window.removeEventListener("popstate", f);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, [account]);
  useEffect(() => {
    if (modal || account) setNotice("");
  }, [modal]);
  useEffect(() => {
    const close = (e) => {
      if (
        e.type === "keydown"
          ? e.key === "Escape"
          : !e.target.closest(".ux-account-menu")
      )
        setMenu(false);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const langControl = (
    <select
      aria-label={t("語言", "Language")}
      className="ux-lang"
      value={route.lang}
      onChange={(e) => setRoute({ ...route, lang: e.target.value })}
    >
      <option value="zh-HK">繁體中文</option>
      <option value="zh-CN">简体中文</option>
      <option value="en">English</option>
    </select>
  );
  const toast = notice && (noticeImportant || !("showPopover" in HTMLElement.prototype)) ? (
    <div className={"ux-message"+(noticeImportant?" important-change":"")} role="status">
      {notice}
      <button aria-label={t("關閉", "Dismiss")} onClick={() => setNotice("")}>
        ×
      </button>
    </div>
  ) : null;
  const signIn = async (e) => {
    e.preventDefault();
    if (!online) {
      setNotice(
        t(
          "目前未有網絡連線，請保留輸入並於連線後重試。",
          "You are offline. Your input is retained. Reconnect and retry.",
        ),
      );
      return;
    }
    setBusy(true);
    try {
      setNotice("");
      await signInPhone(normalizeLoginPhone(email), password);
      setPassword("");
      const staff = await currentAccount();
      if (staff.canResearch && getRoute().screen === "login") { window.location.assign("/research"); return; }
      if (staff.canWork) {
        setChoosingWorkspace(true);
        return;
      }
      openWorkspace(staff, await workspace(), true);
    } catch (error) {
      setNotice(error.message==="invalid-phone" ? t("請輸入 8 位香港手機號碼，或連同國際區號輸入。","Enter an 8-digit Hong Kong number or include the country code.") :
        error.status===429 ? t("登入次數過多，請稍後再試。","Too many attempts. Try again later.") :
        error.message==="invalid-credentials" || [401,403].includes(error.status) ? t("帳戶或密碼不正確，或帳戶未獲授權。", "Invalid credentials or this account is not authorized.") :
        t("未能連接系統，請檢查網絡後重試。","Cannot connect. Check your network and retry."),true);
    } finally { setBusy(false); }
  };
  async function chooseWorkspace(role) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setWorkspaceRole(role);
    try {
      const [staff, data] = await Promise.all([currentAccount(), workspace()]);
      openWorkspace(staff, data, true);
    } catch {
      setWorkspaceRole(null);
      setNotice(t("暫時無法開啟工作台，請重試。", "Could not open the workspace. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  async function cancelWorkspaceChoice() {
    if (busy) return;
    try { await signOut(); } catch {}
    finally {
      setChoosingWorkspace(false);
      setNotice("");
      go("login", "", true);
    }
  }
  if (authLoading) return <div className="ux ux-auth" role="status"><OperationFeedback busy t={t}/>{t("正在載入…", "Loading…")}</div>;
  if (!account || ["login", "forgot-password"].includes(route.screen))
    return (
      <div className="ux ux-auth"><OperationFeedback busy={busy} message={noticeImportant?"":notice} t={t}/>
        <header>
          <div className="brand-lockup"><HeaderLogo /><b>{t("維修業務系統", "Maintenance Operations")}</b></div>
          {langControl}
        </header>
        <main className="ux-login">
          <section className="ux-login-card">
            <h1>
              {route.screen === "forgot-password" ? t("重設密碼", "Reset password") : t("員工登入", "Staff sign in")}
            </h1>
            {route.screen === "forgot-password" ? (
              <div>
                <p>
                  {t(
                    "請聯絡公司管理員核實身分並重設密碼。",
                    "Contact the company administrator to verify your identity and reset your password.",
                  )}
                </p>
                <Btn type="button" onClick={() => go("login")}>
                  {t("返回登入", "Back to sign in")}
                </Btn>
              </div>
            ) : (
              <form onSubmit={signIn} onInput={()=>{if(notice)setNotice("");}}>
                <Input
                  label={t("公司已登記的手機號碼", "Company-registered mobile number")}
                  type="tel"
                  inputMode="tel"
                  required
                  value={email}
                  onChange={setEmail}
                  autoComplete="username"
                />
                <Input
                  label={t("密碼", "Password")}
                  type="password"
                  required
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                />
                <Btn
                  type="button"
                  className="ux-link"
                  onClick={() => go("forgot-password")}
                >
                  {t("忘記密碼？", "Forgot password?")}
                </Btn>
                <Btn primary disabled={busy}>{busy ? t("正在登入…", "Signing in…") : t("登入", "Sign in")}</Btn>
              </form>
            )}
            {!choosingWorkspace && toast}
            <p className="workspace-internal-notice">{t("公司內部系統 · 僅限已授權員工使用。", "Internal company system · Authorized staff only.")}</p>
            <a className="ux-staff-admin-link" href="/staff-admin">{t("員工管理員登入", "Staff administrator sign in")}</a>
          </section>
        </main>
        {choosingWorkspace && <Modal title={t("選擇工作台", "Choose workspace")}
          close={cancelWorkspaceChoice} closeLabel={t("取消登入", "Cancel sign-in")} notice={notice}
          noticeImportant={noticeImportant}>
          <div className="ux-actions">
            <button type="button" disabled={busy} className="ux-btn workspace-choice" onClick={() => void chooseWorkspace("worker")}><b>{t("維修人員", "Maintenance personnel")}</b><small>{t("現場填報、補交維修部要求", "Field reports and corrections")}</small></button>
            <button type="button" disabled={busy} className="ux-btn workspace-choice" onClick={() => void chooseWorkspace("office")}><b>{t("維修部", "Office")}</b><small>{t("覆核修正服務單；辦公室在 INDEX 出報價及發票", "Review service orders; office issues quotes and invoices in INDEX")}</small></button>
          </div>
        </Modal>}
      </div>
    );
  const denied =
    (route.screen === "users" && !account.canManage) ||
    (route.screen.startsWith("office-") && worker) ||
    (route.screen.startsWith("worker-") && !worker) ||
    (record?.deletedAt) ||
    (record &&
      worker &&
      (record.source !== "worker" || record.owner !== account.email));
  const visible = db.records.filter(
    (r) =>
      !r.deletedAt && (!projectFilter || r.address===projectFilter) &&
      (source === "all" || r.source === source) &&
      (status === "all" ||
        (status === "pending"
          ? ["submitted", "draft", "revision", "needsInfo", "approved"].includes(r.status)
          : r.status === status)) &&
      [
        r.ref, r.entryNo, r.projectCode, r.contractRef,r.phone,r.contact,r.notes,r.remark,...(r.ledger||[]).flat(),
        r.date,r.tower,r.floor,r.flat,total(r),...r.items.map(i=>i.model||""),
        r.address,
        r.customer,
        r.projectName,
        r.brand,
        ...r.items.map(i=>i.brand||""),
        r.technician,
        ...r.items.map((i) => displayItem(i)),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const naFields = new Set(["tower", "floor", "flat", "contact", "occupant"]);
  const handleStageReturnItem = (itemInput, editingId = null) => {
    setReturnSubmitError(null);
    setReturnSuccessMessage("");
    setStagedReturnItems((prev) => {
      const duplicate = prev.find(entry => entry.fieldKey === itemInput.fieldKey && entry.itemId === itemInput.itemId && entry.photoId === itemInput.photoId);
      const replaceId = editingId || duplicate?.id;
      if (replaceId) {
        return prev.map((entry) =>
          entry.id === replaceId ? { ...itemInput, id: replaceId } : entry,
        );
      }
      return [...prev, { ...itemInput, id: uid() }];
    });
    setReturnDraftTarget(null);
  };
  const handleRemoveStagedReturn = (id) => {
    setStagedReturnItems((prev) => prev.filter((entry) => entry.id !== id));
  };
  const handleWorkerReplyChange = (feedbackId, workerReply) => {
    setWorkerSubmitError(null);
    setResolutionDrafts((prev) => {
      const fb = unresolvedStructuredFeedback.find((item) => item.id === feedbackId);
      const currentDraft = prev[feedbackId] || {
        addressed: Boolean(fb?.addressed),
        workerReply: fb?.workerReply || "",
        fieldChanged: false,
      };
      return {
        ...prev,
        [feedbackId]: { ...currentDraft, workerReply },
      };
    });
  };
  const handleWorkerToggleAddressed = (feedbackId, addressed) => {
    setWorkerSubmitError(null);
    setResolutionDrafts((prev) => {
      const fb = unresolvedStructuredFeedback.find((item) => item.id === feedbackId);
      const currentDraft = prev[feedbackId] || {
        addressed: Boolean(fb?.addressed),
        workerReply: fb?.workerReply || "",
        fieldChanged: false,
      };
      return {
        ...prev,
        [feedbackId]: { ...currentDraft, addressed },
      };
    });
  };
  const handleJumpStructuredReturn = (item, target) => {
    setActiveReturnFeedbackId(item.id);
    setActiveReturnAnchor({
      anchorId: target.anchorId,
      fallbackAnchorId: item.itemId ? makeItemReturnAnchor(item.itemId) : undefined,
    });
    if (route.screen !== target.step) {
      go(target.step, record.id);
    }
    if (item.itemId && isItemLevelReturnFieldKey(item.fieldKey)) {
      const matchedItem = record?.items?.find((i) => i.id === item.itemId);
      if (matchedItem && ["needsInfo", "editing"].includes(record.status)) {
        setEditItem({ ...matchedItem });
        setModal("item");
      }
    }
  };
  const flushCaseSavesForV1 = async (item) => {
    let pending = pendingSaves.current.get(item.id);
    while (pending) {
      await pending;
      const newest = pendingSaves.current.get(item.id);
      if (newest === pending) break;
      pending = newest;
    }
    if (pending && (await pending) === null) {
      const latest = readStore().records.find((r) => r.id === item.id);
      if (!latest || (await queueSave(latest)) === null) {
        throw new Error("save-failed");
      }
    }
    if (item.localOnly && !serverRecords.current.get(item.id)?.serverVersion && !pending) {
      await queueSave(item);
    }
    return serverRecords.current.get(item.id) || item;
  };
  const submitStructuredReturn = async () => {
    if (!record || !stagedReturnItems.length || returnCaseV1Mutation.isPending) return;
    setReturnSubmitError(null);
    setReturnSuccessMessage("");
    setBusy(true);
    try {
      const current = await flushCaseSavesForV1(record);
      fieldStudy.finishTime();
      const response = await returnCaseV1Mutation.mutateAsync({
        caseId: record.id,
        body: {
          serverVersion: current.serverVersion ?? record.serverVersion ?? 0,
          items: stagedReturnItems.map(
            ({ fieldKey, itemId, photoId, reasonCode, instruction }) => ({
              fieldKey,
              itemId,
              photoId,
              reasonCode,
              instruction,
            }),
          ),
        },
        idempotencyKey: generateClientIdV4(),
      });
      fieldStudy.ask(record.id, "return", response.serverVersion);
      void fieldStudy.flush();
      clearDraftCache(account, record.id);
      const mergedFeedback = response.feedbackItems.map((fb) => ({
        id: fb.id,
        field: fb.fieldKey === "photos" ? "photo" : fb.fieldKey,
        fieldKey: fb.fieldKey,
        itemId: fb.itemId,
        photoId: fb.photoId,
        reason: fb.reasonCode,
        reasonCode: fb.reasonCode,
        text: fb.instruction,
        instruction: fb.instruction,
        addressed: fb.addressed,
        workerReply: fb.workerReply,
        resolved: fb.resolved,
        resolvedAt: fb.resolvedAt,
        createdByName: fb.createdByName,
        createdAt: fb.createdAt,
        submissionRound: fb.submissionRound,
      }));
      acceptRecord({
        ...current,
        status: response.status,
        serverVersion: response.serverVersion,
        updatedAt: response.updatedAt,
        ballState: response.ballState,
        feedbackItems: response.feedbackItems,
        feedback: [...(current.feedback || []).filter((f) => f.resolved), ...mergedFeedback],
      });
      setStagedReturnItems([]);
      setReturnDraftTarget(null);
      const okMsg = t(
        `已標註 ${response.feedbackItems.length} 個欄位並退回師傅處理。`,
        `Returned ${response.feedbackItems.length} marked field(s) to the worker.`,
      );
      setReturnSuccessMessage(okMsg);
      go("office-inbox", "", true);
      setNotice(okMsg);
    } catch (error) {
      setReturnSubmitError(error);
      setNotice(
        error?.message ||
          t("退回失敗，請檢查欄位標註後重試。", "Return failed. Check annotations and retry."),
        true,
      );
    } finally {
      setBusy(false);
    }
  };
  const handleChangeCorrectionReason = (fieldKey, itemId, reasonCode) => {
    setPatchSyncError(null);
    setPatchSyncSuccess("");
    setCorrectionReasonMap((prev) => ({
      ...prev,
      [makeCorrectionKey(fieldKey, itemId)]: reasonCode,
    }));
  };
  const syncInPlaceCorrectionsV1 = async () => {
    if (!record || worker || patchCaseV1Mutation.isPending) return null;
    setPatchSyncError(null);
    setPatchSyncSuccess("");
    try {
      const current = await flushCaseSavesForV1(record);
      const patchFields = {
        date: current.date || "",
        address: current.address || "",
        tower: current.tower || "",
        floor: current.floor || "",
        flat: current.flat || "",
        customerType: current.customerType || "property",
        customer: current.customer || "",
        contact: current.contact || "",
        occupant: current.occupant || "",
        phone: current.phone || "",
        brand: current.brand || "",
        material: current.material || "",
        notes: current.notes || "",
        serviceRemark1: current.serviceRemark1 || "",
        serviceRemark2: current.serviceRemark2 || "",
        serviceRemark3: current.serviceRemark3 || "",
        projectId: current.projectId ?? null,
        projectCode: current.projectCode || "",
        projectName: current.projectName || "",
        contractRef: current.contractRef || "",
        coverage: current.coverage || "unknown",
        coverageNotes: current.coverageNotes || "",
        remark: current.remark || "",
        remarkTemplate: current.remarkTemplate || "",
        paymentTerms: current.paymentTerms || "",
        invoiceDate: current.invoiceDate || "",
        invoiceRef: current.invoiceRef || "",
        discountAmount: current.discountAmount ?? "0",
        chargeAmount: current.chargeAmount ?? "",
        priceDrafts: current.priceDrafts || {},
        items: (current.items || []).map((item) => ({
          id: item.id,
          preset: Number(item.preset ?? 0),
          description: item.description || "",
          model: item.model || "",
          brand: item.brand || "",
          unit: item.unit || "",
          reference: item.reference || "",
          qty: Number(item.qty ?? 0),
          price: item.price === "" || item.price == null ? null : String(item.price),
        })),
      };
      const response = await patchCaseV1Mutation.mutateAsync({
        caseId: record.id,
        body: {
          serverVersion: current.serverVersion ?? record.serverVersion ?? 0,
          fields: patchFields,
          correctionReasons: pendingL1Corrections.map((entry) => ({
            fieldKey: entry.fieldKey,
            itemId: entry.itemId,
            reasonCode: entry.reasonCode,
          })),
        },
        workspaceRole: role,
        idempotencyKey: generateClientIdV4(),
      });
      acceptRecord({
        ...current,
        status: response.status,
        serverVersion: response.serverVersion,
        updatedAt: response.updatedAt,
        lastEditedById: response.lastEditedById,
        lastEditedByName: response.lastEditedByName,
        ballState: response.ballState,
      });
      setPatchSyncSuccess(
        t(
          `已同步 ${response.pendingCorrections.length} 條 L1 就地修正原因。`,
          `Synced ${response.pendingCorrections.length} L1 in-place correction reason(s).`,
        ),
      );
      return response;
    } catch (error) {
      setPatchSyncError(error);
      setNotice(
        error?.message ||
          t("就地修正同步失敗，請稍後重試。", "Could not sync in-place corrections. Please retry."),
        true,
      );
      return null;
    }
  };
  const generateFormalDocumentV1 = async (kind, revision = null) => {
    if (!record || generateDocumentV1Mutation.isPending) return;
    setDocIssueError(null);
    setDocIssueLoadingKind(kind);
    try {
      const response = await generateDocumentV1Mutation.mutateAsync({
        caseId: record.id,
        body: { kind, revision },
        workspaceRole: role,
      });
      setLatestDocResult(response);
      const nextIssuedDocs = [
        ...resolvedIssuedDocuments.filter(
          (doc) => !(doc.kind === response.kind && doc.rev === response.revision),
        ),
        {
          kind: response.kind,
          rev: response.revision,
          fileName: response.fileName,
          assetUrl: response.downloadUrl,
          generatedAt: response.generatedAt,
        },
      ];
      acceptRecord({
        ...record,
        status: response.caseStatus,
        serverVersion: response.serverVersion,
        issuedAt:
          response.caseStatus === "issued"
            ? record.issuedAt ?? response.generatedAt
            : record.issuedAt,
        ballState: response.ballState,
        versionMeta: {
          ...(record.versionMeta || {
            serviceRevisions: [],
            confirmationRevisions: [],
            issuedDocuments: [],
          }),
          issuedDocuments: nextIssuedDocs,
        },
      });
      setNotice(
        response.caseStatus === "issued" && (kind === "quotation" || kind === "invoice")
          ? t(
              `已生成 ${response.fileName}，案件狀態已自動更新為「已簽發」。`,
              `Generated ${response.fileName}. Case status transitioned to Issued.`,
            )
          : t(`已生成 ${response.fileName}。`, `Generated ${response.fileName}.`),
      );
    } catch (error) {
      setDocIssueError(error);
      setNotice(
        error?.message ||
          t("未能生成正式單據 PDF，請檢查備註長度或權限後重試。", "Could not generate formal PDF document."),
        true,
      );
    } finally {
      setDocIssueLoadingKind(null);
    }
  };
  const field = (key, hk, en, extra = {}) => {
    const canMarkField =
      canOfficeStageReturn &&
      isReturnableFieldKey(key) &&
      (!isItemLevelReturnFieldKey(key) || (record?.items?.length || 0) > 0);
    const defaultItemId = isItemLevelReturnFieldKey(key)
      ? (record?.items?.[0]?.id ?? null)
      : null;
    const stagedForField = stagedReturnItems.filter(
      (item) => item.fieldKey === key && !item.photoId,
    ).length;
    const workerFieldFeedback =
      worker && record?.status === "needsInfo"
        ? unresolvedStructuredFeedback.filter(
            (fb) => fb.fieldKey === key && !fb.itemId && !fb.photoId,
          )
        : [];
    const fieldPerm = record
      ? getFieldPermissionState(role, record.source, record.status, key)
      : null;
    const isL0WorkerLocked = Boolean(
      !worker &&
        record?.source === "worker" &&
        fieldPerm &&
        !fieldPerm.editable &&
        fieldPerm.lockedReason === "workerFactLocked",
    );
    const l1Diff =
      !worker && fieldPerm?.tracksInPlaceCorrection
        ? pendingL1ByKey.get(makeCorrectionKey(key, null)) || null
        : null;

    const inputNode = (
      <Input
        key={key}
        data-feedback-target={key}
        data-return-anchor={makeFieldReturnAnchor(key)}
        data-field-tier={fieldPerm?.tier}
        error={activeIssues.find(e=>e.field===key)?t(activeIssues.find(e=>e.field===key).hk,activeIssues.find(e=>e.field===key).en):undefined}
        label={t(hk, en)}
        labelAction={
          canMarkField ? (
            <FieldReturnTriggerButton
              fieldKey={key}
              displayLabel={t(hk, en)}
              itemId={defaultItemId}
              stagedCount={stagedForField}
              active={
                returnDraftTarget?.fieldKey === key && !returnDraftTarget?.photoId
              }
              lang={route.lang}
              disabled={busy || returnCaseV1Mutation.isPending}
              onTrigger={(target) => setReturnDraftTarget(target)}
            />
          ) : undefined
        }
        value={record?.[key]}
        quickFill={naFields.has(key) ? t("不適用", "N/A") : undefined}
        onConfirm={worker&&["startedAt","completedAt"].includes(key)?()=>update({timeConfirmed:{...record.timeConfirmed,[key]:true}}):undefined}
        confirmRequired={worker&&["startedAt","completedAt"].includes(key)}
        confirmed={record?.timeConfirmed?.[key]}
        onChange={(v) => {
          if (isL0WorkerLocked) return;
          if(key!=="chargeAmount"||moneyInput(v)){
            const autoConfirmed = Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(String(v)));
            update({
              [key]:v,
              ...(worker&&["startedAt","completedAt"].includes(key)?{timeConfirmed:{...record.timeConfirmed,[key]:autoConfirmed}}:{}),
            });
          }
        }}
        disabled={!editAllowed || isL0WorkerLocked}
        {...extra}
        readOnly={Boolean(extra.readOnly || isL0WorkerLocked)}
      />
    );

    if (isL0WorkerLocked) {
      return (
        <div key={key} className="l0-field-locked-host">
          {inputNode}
          {isReturnableFieldKey(key) && (
            <L0LockedBanner
              fieldKey={key}
              canQuickReturn={false}
              lang={route.lang}
            />
          )}
        </div>
      );
    }

    if (l1Diff) {
      return (
        <div key={key} className="l1-field-modified">
          {inputNode}
          <L1CorrectionDiffInline
            fieldKey={l1Diff.fieldKey}
            itemId={l1Diff.itemId}
            workerOriginalValue={l1Diff.workerOriginalValue}
            currentDraftValue={l1Diff.currentDraftValue}
            reasonCode={l1Diff.reasonCode}
            disabled={!editAllowed || busy}
            lang={route.lang}
            onChangeReason={handleChangeCorrectionReason}
            onRevert={() => update({ [key]: l1Diff.workerOriginalValue })}
          />
        </div>
      );
    }

    if (!workerFieldFeedback.length) return inputNode;
    return (
      <div key={key} className="field-return-wrapper">
        {workerFieldFeedback.map((fb, index) => (
          <InlineReturnCallout
            key={fb.id}
            item={fb}
            draft={resolutionDrafts[fb.id]}
            highlighted={activeReturnFeedbackId === fb.id}
            disabled={!editAllowed || busy}
            lang={route.lang}
            onChangeReply={handleWorkerReplyChange}
            onToggleAddressed={handleWorkerToggleAddressed}
          >
            {index === 0 ? inputNode : null}
          </InlineReturnCallout>
        ))}
      </div>
    );
  };
  const createFromProject = async (p, refs) => {
    try {
      const r = await apiCreateCase({
      projectId: p.id,
      projectCode: p.code,
      projectName: p.name,
      address: p.property,
      brand: p.brand,
      contractRef: p.contractRef,
      coverage: p.coverage,
      coverageNotes: p.coverageNotes,
      remark: p.itemTerms,
      items: refs.map((i) => ({
        id: uid(),
        preset: 14,
        description: i.description,
        qty: 1,
        model: "",
        brand: p.brand,
        price: i.price,
        reference: i.remark,
      })),
      });
      const latest = readStore();
      acceptWorkspace({ ...latest, records: [r, ...latest.records] });
      go("office-quote", r.id);
    } catch { setNotice(t("未能建立任務，請重試。", "Could not create task. Please retry."), true); }
  };
  const validateReady = r => Boolean(r.customer.trim() && r.address.trim() && r.items.length && r.items.every(i=>validQuantity(i.qty) && i.price!=="" && Number.isFinite(Number(i.price)) && Number(i.price)>=0) && (!r.chargeAmount || /^\d+(?:\.\d{1,2})?$/.test(String(r.chargeAmount))) && !r.feedback.some(f=>!f.resolved));
  const showActionError = error => {
    const messages = {
      401: ["登入已過期，資料已保留；請重新登入。","Session expired. Your input is retained. Sign in again."],
      403: ["任務狀態或登入帳戶已改變，請返回任務查看最新狀態。","Task status or account changed. Reopen Tasks."],
      409: ["另一位同事已更新此任務。請返回任務重新開啟，再核對提交；本機草稿已保留。","Another colleague updated this task. Reopen it and review before submitting; your local draft is retained."],
    };
    const message=messages[error.status]||["暫時未能提交，輸入已保留。請檢查欄位及連線後重試。","Submission failed. Input is retained. Check fields and connection, then retry."];
    setNotice(t(...message),true);
    if(error.missingFields?.length){const issue=firstFormIssue(issues.filter(i=>error.missingFields.includes(i.field)),worker?workerStepIndex:officeStep);fieldStudy.track("validation_error",issue?.field||error.missingFields[0]);if(issue)focusIssue(issue);}
  };
  const approve = async () => {
    if(busy || confirmCaseV1Mutation.isPending)return;
    if(issues.length){const issue=firstFormIssue(issues,officeStep);fieldStudy.track("validation_error",issue.field);focusIssue(issue);return;}
    if(!record.projectCode?.trim()){setOfficeStep(0);setNotice(t("請先選擇地盤，或新增公司自訂的 Project Code。","Select a project or add its company-defined Project Code first."),true);return;}
    if(record.completedAt && record.startedAt && record.completedAt.slice(0,10)<record.startedAt.slice(0,10)){setOfficeStep(3);setNotice(t("完工時間不能早於開工時間。","Completion cannot be before commencement."),true);return;}
    if(!validateReady(record)){setOfficeStep(!record.customer.trim()||!record.address.trim()?0:record.feedback.some(f=>!f.resolved)?4:1);setNotice(t("請完成客戶、地址、有效數量及價錢，並解決所有標註。","Complete customer, address, quantities and prices, and resolve all requests."),true);return;}
    setConfirmV1Error(null);
    setConfirmV1Result(null);
    setBusy(true);
    try {
      const current = await flushCaseSavesForV1(record);
      let effectiveVersion = current.serverVersion ?? record.serverVersion ?? 0;
      if (pendingL1Corrections.length > 0) {
        const synced = await syncInPlaceCorrectionsV1();
        if (synced) effectiveVersion = synced.serverVersion;
      }
      fieldStudy.finishTime();
      const confirmed = await confirmCaseV1Mutation.mutateAsync({
        caseId: record.id,
        body: { serverVersion: effectiveVersion },
        workspaceRole: role,
        idempotencyKey: generateClientIdV4(),
      });
      fieldStudy.ask(record.id, "confirm", confirmed.serverVersion);
      void fieldStudy.flush();
      clearDraftCache(account, record.id);
      setConfirmV1Result(confirmed);
      acceptRecord({
        ...current,
        ref: confirmed.ref,
        invoiceRef: confirmed.invoiceRef,
        rev: confirmed.rev,
        status: confirmed.status,
        serverVersion: confirmed.serverVersion,
        approvedAt: confirmed.approvedAt,
        lastConfirmedByName: confirmed.confirmedByName,
        ballState: confirmed.ballState,
      });
      const remaining=officeQueue.filter(r=>r.id!==record.id&&["submitted","revision"].includes(r.status)).length;
      const correctionToast =
        confirmed.recordedCorrectionCount > 0
          ? t(
              ` 已自動歸檔 ${confirmed.recordedCorrectionCount} 條糾正三元組並向師傅發送免操作知會。`,
              ` Archived ${confirmed.recordedCorrectionCount} correction triple(s) and queued no-action notice.`,
            )
          : "";
      go("office-inbox", "", true);
      setStatus("pending");
      setNotice(
        t("已確認，INDEX 已更新。可在 INDEX 生成文件。","Confirmed. INDEX updated. Generate documents from INDEX.") +
          correctionToast +
          (remaining
            ? t(` 尚有 ${remaining} 宗待覆核／修改中。`,` ${remaining} more to review or in revision.`)
            : t(" 待覆核隊列已清空。"," The review queue is clear.")),
      );
    } catch (error) {
      setConfirmV1Error(error);
      if (error?.errorCode) {
        setNotice(error.message, true);
      } else {
        showActionError(error);
      }
    } finally {
      setBusy(false);
    }
  };
  const prepareQuotes = (rows,type="quotation") => {
    const eligible=rows.filter(r=>["approved","issued"].includes(r.status)&&!r.pendingRevision);
    if(!eligible.length)return;
    setBatchQuotes(eligible);setDocType(type);setDocumentResult(null);generateDocuments(eligible,type);
  };
  const generateDocuments = async (chosenRecords = batchQuotes, chosenType = docType) => {
    if(busy)return;setNotice("");setBusy(true);
    try {
      const suggested=chosenType==="both"?documentPackageName(chosenRecords):chosenRecords.length===1?safeName((chosenType==="invoice"?chosenRecords[0].invoiceRef:chosenRecords[0].ref)+"_Rev"+chosenRecords[0].rev)+".pdf":chosenType+"_"+today()+".zip";

      const target=await chooseSaveTarget(suggested);
      const files=[];
      for(const chosen of chosenRecords){
        for(const type of (chosenType==="both"?["confirmed-service","quotation","invoice"]:[chosenType])){
          const result=await generateCaseDocument(chosen.id,type,chosen.rev);
          acceptRecord(result.record);
          const blob=await getAsset(result.assetKey);
          const folder=chosenType==="both"?safeName(chosen.ref)+"_Rev"+chosen.rev+"/":"";
          files.push({name:folder+safeName((type==="confirmed-service"?(chosen.serviceNo||chosen.ref)+"_服務單":type==="invoice"?chosen.invoiceRef:chosen.ref)+"_Rev"+chosen.rev)+".pdf",blob});
        }
      }
      let blob,name;
      if(files.length===1){({blob,name}=files[0]);}
      else {blob=await documentArchive(files);name=chosenType==="both"?documentPackageName(chosenRecords):chosenType+"_"+today()+".zip";}
      name=suggested;if(!blob.size)throw Error("Empty package");setDocumentResult({blob,name});
      await saveBlob(blob,name,target);
      setNotice(target?t("文件已儲存成功。","Files saved successfully."):t("文件已交給瀏覽器下載，請查看下載清單。","Download started. Check your browser downloads."));
    }catch(error){if(error.name==="AbortError")return;setNotice(error.message==="invalid-quotation-remarks-too-long"?t("報價備註超出一頁可容納的範圍，請精簡備註後重試。","Quotation remarks exceed one page. Shorten them and retry."):t("未能生成或儲存文件，資料仍然保留，請重試。","Could not generate or save documents. Your data is retained. Please retry."),true);}
    finally{setBusy(false);}
  };
  const addPhotos = async (files) => {
    const selected=Array.from(files||[]);
    if(!selected.length||busy)return;
    const latest=readStore().records.find(r=>r.id===record.id)||record;
    if(latest.photos.length+selected.length>20){setNotice(t("每個任務最多 20 張。","Up to 20 photos per task."),true);return;}
    const previews=selected.map(file=>({url:URL.createObjectURL(file),name:file.name,caseId:record.id}));
    setUploadPreviews(previews);setBusy(true);setNotice("");
    try{
      if(record.localOnly&&!await queueSave(latest))throw new Error("save-failed");
      for(const file of selected){
        const asset=await uploadCasePhoto(record.id,file);
        rememberPhoto(asset.key,file);
        const current=readStore().records.find(r=>r.id===record.id)||latest;
        update({photos:[...current.photos,{id:uid(),assetKey:asset.key,name:file.name,url:asset.url,caption:""}]});
        if(!await pendingSaves.current.get(record.id))throw new Error("save-failed");
      }
      setNotice(t("相片已儲存。","Photos saved."));
    }catch{setNotice(t("相片未能全部儲存，請重試。已成功儲存的相片會保留。","Some photos could not be saved. Retry; saved photos are retained."),true);}
    finally{setUploadPreviews([]);previews.forEach(p=>URL.revokeObjectURL(p.url));setBusy(false);}
  };
  const exportCompact = async(rows,year) => {
    setBusy(true);
    try{const {default:ExcelJS}=await import("exceljs");const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet("INDEX_"+(year||today().slice(0,4)));ws.addRow(INDEX_COLUMNS);
    rows.forEach((r,n)=>ws.addRow(compactRow(r,n,route.lang)));ws.views=[{state:"frozen",ySplit:1}];ws.autoFilter="A1:L"+Math.max(1,rows.length+1);ws.columns.forEach((c,i)=>{c.width=[8,15,26,9,10,10,10,28,45,18,28,24][i]});ws.getColumn(10).numFmt='#,##0.00';
    downloadBlob(new Blob([await wb.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"INDEX_"+(year||"ALL")+"_"+today()+".xlsx");
    setNotice(t("已匯出 12 欄 INDEX。","The 12-column INDEX has been exported."));
    }catch{setNotice(t("未能匯出，請重試。","Export failed. Please retry."));}finally{setBusy(false);}
  };
  const bulkReview = async () => {
    let count = 0;
    for (const r of db.records.filter(r => bulkIds.includes(r.id) && r.status === "submitted")) {
      try { await runAction(r, "review"); count++; } catch {}
    }
    setNotice(
        t("已完成覆核：", "Reviewed: ") +
          count +
          t(
            "；其餘選取記錄未符合條件，保持不變。",
            "; other selected records did not meet the requirements and remain unchanged.",
          ),
      );
    setBulkIds([]);
  };
  const addressField = record && field("address", "地址／屋苑", "Address / Property", {
    placeholder: t("輸入屋苑或地點", "Enter a property or location"),
    suggestionLabel: t("已登記地點", "Registered locations"),
    suggestions: [...ADDRESSES, ...(db.projects || []).filter(p => p.active !== false).map(p => p.property)],
  });
  const basics = record && <div>

    <h3>{t("01 日期及工作地點","01 Date and site")}</h3>{!worker && <p>{t("除標示補充／如有的資料外，所有欄位均須填寫。不適用的座數、樓層、單位或型號請填「不適用」。","Complete every field except optional supplements. Enter N/A for inapplicable tower, floor, flat or model.")}</p>}
    <div className="ux-fields">
      {field("date","日期","Date",{type:"date"})}
      {worker&&addressField}
    {!worker&&<ProjectPicker onSelected={()=>{setFeedbackTarget(null);setNotice("")}} db={db} record={record} update={update} commit={commit} t={t} disabled={!editAllowed} error={activeIssues.find(e=>e.field==="project")?t(activeIssues.find(e=>e.field==="project").hk,activeIssues.find(e=>e.field==="project").en):""}>{addressField}</ProjectPicker>}
      {field("tower","座數","Tower",{placeholder:t("例如：1座（或填不適用）","e.g. Tower 1 or N/A")})}{field("floor","樓層","Floor",{placeholder:t("例如：12樓","e.g. 12/F")})}{field("flat","單位","Flat",{placeholder:t("例如：A室","e.g. Flat A")})}
    </div>
    <h3>{t("02 客戶及負責人","02 Customer and person in charge")}</h3>
    <div className="ux-fields">
      {field("customerType","客戶類型","Customer type",{options:[["property",t("物業","Property management")],["owner",t("業主","Owner")]]})}
      {field("customer","客戶名稱","Customer name",{placeholder:t("例如：嘉享灣管理處","e.g. Grand Promenade Mgmt")})}{field("contact","聯絡人","Contact person",{placeholder:t("例如：陳先生","e.g. Mr. Chan")})}
      {field("occupant","住戶資料","Occupant details",{placeholder:t("例如：李太（或填不適用）","e.g. Mrs. Lee or N/A")})}{field("phone","客戶聯絡電話","Customer phone",{type:"tel",placeholder:t("例如：9123 4567","e.g. 9123 4567")})}
      {field("technician","填報負責人（帳戶綁定）","Report owner (account-bound)",{disabled:true})}
    </div>
    {!worker && <details><summary>{t("合約及項目補充資料（有需要才填）","Contract and project details (optional)")}</summary><div className="ux-fields">
      {field("projectName","地盤名稱（由所選地盤帶入）","Project name (from selected project)",{disabled:true})}
      {field("contractRef","合約／報價參考","Contract / quote reference")}
      {field("brand","預設空調品牌（項目可另選）","Default AC brand (overridable per item)",{suggestions:["Daikin","Mitsubishi Electric","Panasonic","Hitachi","Carrier","Toshiba","LG","Samsung"]})}
      {field("coverage","保養狀態","Maintenance coverage",{options:[["unknown",t("未指定","Unspecified")],["contract",t("有合約／保養","Under contract")],["none",t("無保養","No maintenance")],["expired",t("合約已完","Expired")]]})}
      {field("coverageNotes","保養及服務條件","Maintenance and service notes")}
    </div></details>}
  </div>;
  const saveItem = () => {
    if(!editItem)return;
    const issue=firstItemIssue(editItem,worker,record.brand);
    if (issue) {
      setFeedbackTarget({field:issue.field,text:t(issue.hk,issue.en)});
      setNotice(t(issue.hk,issue.en),true);
      return;
    }
    const safeItem=worker?{...editItem,price:record.items.find(i=>i.id===editItem.id)?.price??""}:{...editItem,priceConfirmed:editItem.price!==""&&editItem.price!=null,priceDraft:undefined};
    const items = record.items.some((i) => i.id === editItem.id)
      ? record.items.map((i) => (i.id === editItem.id ? safeItem : i))
      : [...record.items, safeItem];
    if (update({ items, ...(!worker?{priceDrafts:Object.fromEntries(Object.entries(record.priceDrafts||{}).filter(([id])=>id!==editItem.id))}:{}) })) {
      setModal("");
      go(worker ? "worker-work" : route.screen, record.id);
      if(!worker)setOfficeStep(1);
      setNotice(
        t(
          "項目已儲存。可繼續新增或進行下一步。",
          "Item saved. Add another item or continue.",
        ),
      );
    }
  };
  const itemsPanel = record && (
    <>
      <div className="ux-section-title">
        <div className="return-section-title">
          <h2>{worker?t("工作內容","Work items"):t("工作項目","Work items")}</h2>
          {canOfficeStageReturn && (
              <FieldReturnTriggerButton
                fieldKey="items"
                stagedCount={stagedReturnItems.filter((entry) => entry.fieldKey === "items").length}
                active={returnDraftTarget?.fieldKey === "items"}
                lang={route.lang}
                disabled={busy || returnCaseV1Mutation.isPending}
                onTrigger={(target) => setReturnDraftTarget(target)}
              />
          )}
        </div>
        {editAllowed && (
          <Btn
            onClick={() => {
              setCategory("all");
              setModal("picker");
            }}
          >
            ＋ {t("新增一行", "Add row")}
          </Btn>
        )}
      </div>
      <div className={"ux-work-items"+(activeIssues.some(e=>e.field==="items")?" field-invalid":"")} data-feedback-target="items" data-return-anchor={makeFieldReturnAnchor("items")} tabIndex="-1">{activeIssues.filter(e=>e.field==="items").map((e,n)=><p role="alert" className="field-error" key={n}>{t(e.hk,e.en)}</p>)}
        {record.items.map((i, n) => {
          const stagedForItem = stagedReturnItems.filter((entry) => entry.itemId === i.id).length;
          const workerItemFeedback =
            worker && record?.status === "needsInfo"
              ? unresolvedStructuredFeedback.filter((fb) => fb.itemId === i.id)
              : [];
          return (
          <div key={i.id} className="work-item-accordion" data-return-anchor={makeItemReturnAnchor(i.id)}>
            {canOfficeStageReturn && (
              <div className="work-item-return-head">
                <span>{t(`第 ${n+1} 項型號`, `Model for item ${n+1}`)}</span>
                <FieldReturnTriggerButton
                  fieldKey="model"
                  displayLabel={t(`第 ${n+1} 項型號`, `Model for item ${n+1}`)}
                  itemId={i.id}
                  stagedCount={stagedForItem}
                  active={returnDraftTarget?.itemId === i.id}
                  lang={route.lang}
                  disabled={busy || returnCaseV1Mutation.isPending}
                  onTrigger={(target) => setReturnDraftTarget(target)}
                />
              </div>
            )}
            <button
            aria-expanded={!worker ? pricingExpandedId===i.id : undefined}
            disabled={worker&&!editAllowed}
            className="ux-work-item"
            key={i.id}
            onClick={() => {
              if (worker) {
                setEditItem({ ...i });
                setModal("item");
              } else {
                setPricingExpandedId(current => current === i.id ? "" : i.id);
              }
            }}
          >
            <span className="work-item-number">{String(n + 1).padStart(2, "0")}</span>
            <span className="work-item-copy">
              <b>{displayItem(i)}</b>
              <small>
                {t("數量", "Quantity")}: {i.qty} · {t("型號", "Model")}:{" "}
                {i.model || "—"} · {t('品牌','Brand')}: {i.brand||record.brand||'—'}
              </small>
            </span>
            {!worker&&<span className="work-item-price">
              {i.price===""||i.price==null?t("待定價","To price"):<><small>{t("單價","Unit price")}</small><strong>{money(i.price)}</strong></>}
            </span>}
            <span className="work-item-disclosure">{worker ? (editAllowed ? t("編輯", "Edit") : t("檢視", "View")) : pricingExpandedId===i.id ? t("收起定價", "Hide pricing") : t("查看定價", "View pricing")} {worker?"›":<CaretDown aria-hidden="true"/>}</span>
          </button>
          {workerItemFeedback.map((fb) => (
            <InlineReturnCallout
              key={fb.id}
              item={fb}
              draft={resolutionDrafts[fb.id]}
              highlighted={activeReturnFeedbackId === fb.id}
              disabled={!editAllowed || busy}
              lang={route.lang}
              onChangeReply={handleWorkerReplyChange}
              onToggleAddressed={handleWorkerToggleAddressed}
            />
          ))}
        {!worker&&pricingExpandedId===i.id&&<PricingPanel
          record={record}
          update={update}
          t={t}
          editAllowed={editAllowed}
          displayItem={displayItem}
          money={money}
          issues={activeIssues}
          expandedId={pricingExpandedId}
          onEdit={i=>{setEditItem({...i});setModal("item")}}
          onRemove={i=>{
            if(window.confirm(t("確定刪除此工作項目？","Delete this work item?"))){
              setPricingExpandedId("");
              update({items:record.items.filter(item=>item.id!==i.id),priceDrafts:Object.fromEntries(Object.entries(record.priceDrafts||{}).filter(([id])=>id!==i.id))});
            }
          }}
        />}
          </div>
          );
        })}
        {worker &&
          record?.status === "needsInfo" &&
          unresolvedStructuredFeedback
            .filter((fb) => fb.fieldKey === "items" && !fb.itemId)
            .map((fb) => (
              <InlineReturnCallout
                key={fb.id}
                item={fb}
                draft={resolutionDrafts[fb.id]}
                highlighted={activeReturnFeedbackId === fb.id}
                disabled={!editAllowed || busy}
                lang={route.lang}
                onChangeReply={handleWorkerReplyChange}
                onToggleAddressed={handleWorkerToggleAddressed}
              />
            ))}
      </div>
      {!record.items.length && (
        <p className="ux-empty">
          {t(
            "尚未新增項目。按「新增一行」選擇項目並填寫詳情。",
            "No items yet. Select Add row, choose an item and complete its details.",
          )}
        </p>
      )}
      {!worker && (
        <>
          <L2CommercialSectionHeader
            title={t("商務定價與優惠核定", "Commercial pricing & discount")}
            lang={route.lang}
          />
          <section className="ux-discount" aria-label={t("優惠金額","Less discount")}>
            <div>
              <label className="ux-field ux-discount-field" data-feedback-target="discountAmount">
                <span>{t("優惠金額","Less discount")}</span>
                <div className="ux-discount-input">
                  <span aria-hidden="true">HK$</span>
                  <input aria-label="Less discount HK$" type="text" inputMode="decimal" disabled={!editAllowed}
                    aria-invalid={!!discountIssue} aria-describedby={discountHintId}
                    value={record.discountAmount ?? "0"}
                    onChange={e=>{if(moneyInput(e.target.value))update({discountAmount:e.target.value});}} />
                </div>
              </label>
              {discountIssue
                ? <p id={discountHintId} className="field-error" role="alert">{t(discountIssue.hk,discountIssue.en)}</p>
                : <p id={discountHintId}>{t("沒有優惠填 0。折扣從整單扣減，原單價不變。", "Enter 0 for no discount. The discount applies to the order total; unit prices stay the same.")}</p>}
            </div>
            <CommercialTotals record={record} money={money}/>
          </section>
        </>
      )}
    </>
  );
  const searchbar = (
    <div className="task-search">
      <Input
        type="search"
        label={t(
          "搜尋編號、地址或客戶",
          "Search reference, address or customer",
        )}
        value={query}
        onChange={v=>{setQuery(v);setBulkIds([])}}
      />
      {officeScope!=="public" && <details className="task-filter-options">
        <summary>
          {t("篩選", "Filters")}
          {(source !== "all" || status !== "pending") && <span>{Number(source !== "all") + Number(status !== "pending")}</span>}
          <CaretDown aria-hidden="true" />
        </summary>
        <div className="task-filter-fields">
          <Input
            label={t("建單來源", "Created by")}
            value={source}
            onChange={v=>{setSource(v);setBulkIds([])}}
            options={[
              ["all", t("全部來源", "All sources")],
              ["worker", t("維修人員", "Maintenance personnel")],
              ["office", t("維修部", "Office")],
            ]}
          />
          <Input
            label={t("狀態", "Status")}
            value={status}
            onChange={v=>{setStatus(v);setBulkIds([])}}
            options={[
              ["all", t("全部狀態", "All statuses")],
              ["pending", t("全部待處理", "All to process")],
              ["submitted", t("待覆核（維修人員提交）", "To review (worker submissions)")],
              ["revision", t("修改中（已確認後重開）", "In revision")],
              ["draft",t("草稿 · 未完成","Draft · Incomplete")],
              ["needsInfo", t("待維修人員確認", "Awaiting worker")],
            ]}
          />
        </div>
      </details>}
      {(query || source!=="all" || status!=="pending" || projectFilter) && <Btn
        onClick={() => {
          setQuery("");
          setSource("all");
          setStatus("pending");
          setProjectFilter("");
        }}
      >
        {t("清除篩選", "Clear filters")}
      </Btn>}
    </div>
  );
  const recordTable = (rows, pickup = false) => {
    const eligibleIds = rows.filter(record => record.status === "draft" && (!record.officeAssigneeCode || record.officeAssigneeCode === account?.id)).map(record => record.id);
    const selectedIds = eligibleIds.filter(id => draftIds.includes(id));
    const allSelected = eligibleIds.length > 0 && eligibleIds.length === selectedIds.length;

    return <>
      <OfficeDraftBulkActions selectedCount={selectedIds.length} allSelected={allSelected} t={t}
        onToggleAll={() => setDraftIds(allSelected ? [] : eligibleIds)}
        onDelete={() => {
          setDraftIds(selectedIds);
          setModal("delete-drafts");
        }} />
      <div className="ux-grid-scroll" role="region" tabIndex={0} aria-label={t("維修部任務列表", "Office task list")}>
      <table className="ux-grid office-task-table" data-pickup={pickup || undefined}>
        <thead>
          <tr>
            <th>{eligibleIds.length > 0
              ? <input type="checkbox" checked={allSelected}
                  aria-label={t("切換全部可刪除任務", "Toggle all deletable tasks")}
                  title={allSelected ? t("取消全選", "Deselect all") : t("全選可刪除任務", "Select all deletable tasks")}
                  onChange={(event) => setDraftIds(event.target.checked ? eligibleIds : [])} />
              : t("選取","Select")}</th>{[
              t("記錄／報價編號", "Record / Quote reference"),
              t("建單來源", "Created by"),
              t("地址／屋苑", "Property"),
              t("客戶", "Customer"),
              t("跟進人","Reviewer"),
              t("工作內容", "Work items"),
              t("狀態", "Status"),
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}<th aria-label={t("操作","Actions")} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={r.id}><td>{eligibleIds.includes(r.id)&&<input type="checkbox" aria-label={t("選取任務 ","Select task ")+(r.customer||r.entryNo||r.id)} checked={draftIds.includes(r.id)} onChange={e=>setDraftIds(e.target.checked?[...draftIds,r.id]:draftIds.filter(id=>id!==r.id))}/>}</td>
              <td>
                <button className="ux-link" onClick={() => open(r)}>
                  {r.serviceNo || r.entryNo || t("尚未編號","Not numbered")}
                </button>
              </td>
              <td>
                <span className={"source-tag source-"+r.source}>
                  {r.source === "worker"
                    ? t("維修人員", "Maintenance personnel")
                    : t("維修部", "Office")}
                </span>
              </td>
              <td>{r.address || "—"}</td>
              <td>{r.customer || "—"}</td>
              <td>{r.officeAssigneeName || t("待領取", "Unassigned")}</td>
              <td>{r.items.map((i) => displayItem(i)).join("; ") || "—"}</td>
              <td>
                <span className={"ux-status state-"+statusTone(r)}>{statusTone(r)==="resubmitted"?t("已補交","Resubmitted"):sLabel(r.status)}{r.status==="revision"?" · Rev "+(Number(r.rev||0)+1):r.rev>0?" · Rev "+r.rev:""}</span>
                {r.history.length>0 && <small> · {r.rev ? "Rev "+r.rev : t("原版","Original")} · {r.history.length} {t("個已生成版本","generated versions")}</small>}
              </td>
              <td>
                <div className="office-followup-cell">
                  <div className="ux-actions">{pickup && intakeMember && !mayClaim(r) ? <small className="intake-self">{t("由同事覆核","Review by colleague")}</small> : !r.officeAssigneeCode && mayClaim(r) && r.status!=="issued" ? <Btn primary disabled={busy} onClick={()=>void changeOfficeAssignment(r,"",true)}>{assignmentAction===r.id?t("領取中…","Claiming…"):t("領取並覆核","Claim and review")}</Btn> : <Btn onClick={() => open(r)}>
                    {r.status === "submitted" && r.officeAssigneeCode !== account?.id ? t("查看資料","View details")
                      : r.status === "approved" ? t("前往出單","Open issuing") : r.status === "issued" ? t("查看已完成工單","View completed case") : ["submitted", "needsInfo"].includes(r.status)
                      ? t("覆核資料", "Review details")
                      : t("開啟報價", "Open quote")}
                  </Btn>}{["approved","issued"].includes(r.status)&&<Btn onClick={()=>go("office-index")}>{t("查看 INDEX","View INDEX")}</Btn>}{eligibleIds.includes(r.id)&&<Btn className="ux-btn danger-text" onClick={()=>{setDraftIds([r.id]);setModal("delete-drafts")}}>{t("刪除","Delete")}</Btn>}</div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <p className="ux-empty">
          {t("沒有符合條件的記錄。", "No matching records.")}
        </p>
      )}
      </div>
    </>;
  };
  async function loadWorkbook(file) {
    if (!file) return;
    setUpload(null);
    setImportResult(null);
    if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
      setNotice(
        t(
          "請選擇不超過 10 MB 的 .xlsx 檔案。舊 .xls 請先於 Excel 另存為 .xlsx。",
          "Choose an .xlsx file up to 10 MB. Save legacy .xls as .xlsx in Excel first.",
        ),
        true,
      );
      return;
    }
    setBusy(true);
    try {
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      if (
        wb.worksheets.some((s) => s.rowCount > 10000 || s.columnCount > 100)
      ) {
        throw Error("limit");
      }
      const sheets = wb.worksheets.map((s) => ({
        name: s.name,
        rows: Array.from({ length: s.rowCount }, (_, r) =>
          Array.from({ length: s.columnCount }, (_, c) =>
            normalizeCell(s.getCell(r + 1, c + 1).value),
          ),
        ),
      }));
      const idx = sheets.find((s) => /^INDEX_\d{4}$/.test(s.name));
      if (!idx) {
        setNotice(
          t(
            "找不到 INDEX_年份 分頁。請選擇含首 12 欄的 INDEX 格式。",
            "No INDEX_year worksheet found. Select an INDEX workbook with the first 12 columns.",
          ),
          true,
        );
        return;
      }
      setUpload({
        name: file.name,
        file,
        sheets: [{...idx,rows:idx.rows.map(r=>r.slice(0,12))}],
        projects: [],
        ...parseIndex(idx, db.records),
      });
    } catch {
      setNotice(
        t(
          "未能讀取檔案。請檢查是否已加密、損壞或超過 10,000 行／100 欄。",
          "Could not read the file. Check for encryption, damage, or more than 10,000 rows / 100 columns.",
        ),
        true,
      );
    } finally {
      setBusy(false);
    }
  }
  async function exportWorkbook() {
    setBusy(true);
    try {
      await downloadOfficeWorkbook(db, route.lang);
      setNotice(
        t(
          "已匯出總表、明細、即時彙總及項目參考。Excel 巨集與原樞紐分析物件不包含在內。",
          "Register, details, live totals and project references exported. Macros and original pivot objects are not included.",
        ),
      );
    } catch {
      setNotice(t("匯出失敗，請重試。", "Export failed. Please retry."), true);
    } finally {
      setBusy(false);
    }
  }
  const confirmImport = async () => {
    if (
      !upload ||
      upload.errors.length ||
      (!upload.records.length && !upload.projects.length)
    )
      return;
    setBusy(true);
    try {
      const result = await importIndexWorkbook(upload.file);
      await refreshWorkspace();
      setImportResult({
        count: result.count,
        rows: result.rowCount,
        skipped: result.duplicates,
      });
      setUpload(null);
    } catch { setNotice(t("匯入失敗，資料未變更。請檢查檔案或聯絡管理員。", "Import failed; no data was changed. Check the file or contact an administrator."), true); }
    finally { setBusy(false); }
  };
  const submitWorker = async (checked=false) => {
    if(busy || submitCaseV1Mutation.isPending)return;
    if(issues.length){const issue=firstFormIssue(issues,workerStepIndex);fieldStudy.track("validation_error",issue.field);focusIssue(issue);return;}
    if (record.status === "needsInfo" && !workerCanResubmit) {
      setNotice(
        t(
          "尚有退回標註項目未處理，請逐項核對並點擊「已核對處理」後再重新提交。",
          "Complete and mark all returned annotations as handled before resubmitting.",
        ),
        true,
      );
      return;
    }
    if (!online) {
      setNotice(
        t(
          "未連線，無法提交；恢復連線後請重新開啟任務並重試。",
          "Offline. Reconnect, reopen the task, and try submitting again.",
        ),
        true,
      );
      return;
    }
    if (
      !record.customer.trim() ||
      !record.address.trim() ||
      !record.items.length
    ) {
      setNotice(
        t(
          "請先填寫客戶、地址及至少一個工作項目。",
          "Enter a customer, address and at least one work item.",
        ),
        true,
      );
      return;
    }
    const problem=serviceError(record);
    if(problem){fieldStudy.track("validation_error",problem[0]);telemetryCollectorRef.current?.enqueue(createValidationBlockEvent(record.id,problem[0]==="phone"?"worker-basic":"worker-photo",problem[0]));go(problem[0]==="phone"?"worker-basic":"worker-photo",record.id);setNotice(t(problem[1],problem[2]),true);return;}
    if(!checked)return fieldStudy.gate(record,()=>submitRef.current(true));
    setWorkerSubmitError(null);
    setWorkerSubmitSuccess("");
    setBusy(true);
    try{
      const current = await flushCaseSavesForV1(record);
      fieldStudy.finishTime();
      stepTelemetryRef.current?.();
      const resolutions =
        record.status === "needsInfo"
          ? buildSubmitResolutions(structuredFeedbackItems, resolutionDrafts)
          : [];
      const res = await submitCaseV1Mutation.mutateAsync({
        caseId: record.id,
        body: {
          serverVersion: current.serverVersion ?? record.serverVersion ?? 0,
          resolutions,
        },
        idempotencyKey: generateClientIdV4(),
      });
      fieldStudy.submitted(res.submissionRound);
      if (res.submissionRound === 1) void fieldStudy.flush();
      clearDraftCache(account, record.id);
      const resolutionReplyMap = new Map(
        resolutions.map((entry) => [entry.feedbackId, entry.workerReply]),
      );
      acceptRecord({
        ...current,
        status: res.status,
        serverVersion: res.serverVersion,
        updatedAt: res.submittedAt,
        submittedAt: res.submittedAt,
        ballState: res.ballState,
        feedbackItems: structuredFeedbackItems.map((fb) =>
          fb.resolved
            ? fb
            : {
                ...fb,
                addressed: true,
                workerReply: resolutionReplyMap.get(fb.id) ?? fb.workerReply,
                resolved: true,
                resolvedAt: res.submittedAt,
              },
        ),
        feedback: (current.feedback || []).map((fb) => ({
          ...fb,
          addressed: true,
          resolved: true,
        })),
      });
      setWorkerSubmitSuccess(
        t("服務單已重新提交至維修部覆核。", "Service order resubmitted for office review."),
      );
      go("worker-success", record.id, true);
    }catch(error){
      setWorkerSubmitError(error);
      showActionError(error);
    }
    finally{setBusy(false);}
  };
  submitRef.current=submitWorker;

  const issue = async () => {
    try {
      await runAction(record, "confirm");
        setModal("");
        setNotice(
          t(
            "報價已確認，已保留內容快照。",
            "Quotation confirmed. A content snapshot has been retained.",
          ),
        );
    } catch {
      setModal("");
      setNotice(
        t(
          "請先填寫客戶、地址、工作項目、有效數量及所有價錢。",
          "Complete the customer, address, work items, valid quantities and all prices first.",
        ),
        true,
      );
    }
  };
  const isWorkerDetail = worker && [
    "worker-task-detail", "worker-basic", "worker-work", "worker-photo", "worker-review", "worker-needs-info",
  ].includes(route.screen);
  const hasOfficeReview = !worker && Boolean(record) &&
    ["office-case", "office-quote", "office-new", "office-pdf", "office-versions", "office-issue", "office-send"].includes(route.screen);
  let content;
  if (denied)
    content = (
      <>
        <h1>{t("沒有存取權限", "Access denied")}</h1>
        <p>
          {t(
            "此帳戶不能開啟其他崗位或其他維修人員的記錄。",
            "This account cannot open another role or maintenance personnel’s records.",
          )}
        </p>
        <Btn onClick={() => go(home)}>
          {t("返回工作台", "Back to workspace")}
        </Btn>
      </>
    );
  else if (route.screen === "office-inbox") content=<>
    <div className="ux-heading workspace-page-title"><h1>{t("任務","Tasks")}</h1><div className="ux-actions"><Btn onClick={()=>{setUpload(null);setImportResult(null);go("office-import")}}>{t("匯入 Excel","Import Excel")}</Btn><Btn primary onClick={create}>{t("建立任務","Create task")}</Btn></div></div>
    {refreshNotice}
    <div className="ux-actions office-scope" role="group" aria-label={t("負責範圍","Assignment scope")}>
      {[["mine","我的任務","My tasks"],["public","待領單","Unclaimed"],["all","全部任務","All tasks"]].map(([key,h,e])=>
        <Btn key={key} primary={officeScope===key} aria-pressed={officeScope===key} onClick={()=>{
          setOfficeScope(key);setStatus("pending");setDraftIds([]);setSource("all");setQuery("");setProjectFilter("");
          if (key==="public" && Date.now()-directoryQuery.dataUpdatedAt>5000) void directoryQuery.refetch();
        }}>
          {t(h,e)}{key==="public" && <span className="scope-total">{publicCount}</span>}
        </Btn>)}
    </div>
    {directoryQuery.isError && <Btn onClick={()=>void directoryQuery.refetch()}>{t("重試載入接單名單","Retry loading team")}</Btn>}
    {officeScope!=="public" && <div className="office-queue" role="group" aria-label={t("工作隊列","Work queues")}>
      {[
        ["submitted","待覆核","To review","維修人員已提交，請先處理","Submitted by workers — handle first"],
        ["revision","修改中","In revision","已確認後重開，需重新確認","Reopened after confirmation — reconfirm"],
        ["approved","待出單","Awaiting documents","已確認，可生成正式單據","Confirmed, ready to issue"],
        ["draft","草稿","Drafts","維修部自建，尚未填妥","Office-created, incomplete"],
        ["needsInfo","待維修人員回覆","Awaiting worker","已退回，等待補交","Returned, awaiting resubmission"],
      ].map(([key,h,e,dh,de])=><button type="button" key={key} className={"queue-card workspace-sheen queue-"+key+(status===key?" active":"")} title={t(dh,de)} aria-pressed={status===key} onClick={()=>{setStatus(status===key?"pending":key);setSource("all");setBulkIds([]);setDraftIds([]);}}>
        <b>{t(h,e)}</b><strong>{officeCounts[key]}</strong>
      </button>)}
    </div>}
    {(officeScope!=="public" || publicCount>5 || query) && searchbar}
    {recordTable(scopedOfficeQueue.filter(r=>visible.includes(r)),officeScope==="public")}
    {officeScope!=="public" && db.records.some(r=>!r.deletedAt && r.status==="issued") && <details className="task-history">
      <summary>{t("歷史記錄", "History")} ({db.records.filter(r=>!r.deletedAt && r.status==="issued").length})</summary>
      <Input label={t("搜尋已完成工單", "Search completed tasks")} value={historyQuery} onChange={setHistoryQuery}/>
      {recordTable(db.records.filter(r=>!r.deletedAt && r.status==="issued" && historyMatches(r)))}
    </details>}
    {officeScope!=="public" && deletedDrafts.length>0 && <RecycleBin records={deletedDrafts} t={t} lang={route.lang} onChanged={refreshWorkspace}/>}
  </>;
  else if (route.screen === "office-index")
    content=<CompactIndex records={db.records} t={t} lang={route.lang} open={async q=>{let current=readStore().records.find(r=>r.id===q.id);if(!current){setBusy(true);try{current=(await workspace()).records.find(r=>r.id===q.id);if(current)acceptRecord(current);}catch{setNotice(t("未能載入資料，請重試。","Could not load the record. Please retry."),true);return;}finally{setBusy(false);}}if(current&&!current.deletedAt)open(current);else setNotice(t("此記錄已移除，請重新選取。","This record was removed. Please select another."),true);}} generate={prepareQuotes} exportExcel={exportCompact} busy={busy}/>;
  else if (route.screen === "office-confirmed" && record) content=<><div className="ux-actions"><Btn onClick={()=>go("office-index")}>{t("返回 INDEX","Back to INDEX")}</Btn></div><h1>{record.ref} · {t("已確認內容（唯讀）","Confirmed details (read only)")}</h1>{officeAssignmentControls(record)}<HandoverBallBadge ballState={caseBallState(record)} lang={route.lang} showNextAction /><section className="document-center" aria-label={t("報價及發票下載","Quotation and invoice downloads")}><h2>{t("生成報價及發票","Generate quotation and invoice")}</h2><div className="ux-actions"><Btn primary disabled={record.status!=="issued" && !canProcessOffice} onClick={()=>prepareQuotes([record],"both")}>{t("生成服務單、報價單＆發票","Generate quotation & invoice")}</Btn></div></section><FormalDocumentIssuePanel caseId={record.id} caseStatus={record.status} role={role} revision={record.rev ?? null} issuedDocuments={resolvedIssuedDocuments} latestGenerated={latestDocResult} isLoading={generateDocumentV1Mutation.isPending} loadingKind={docIssueLoadingKind} error={docIssueError} lang={route.lang} onGenerate={(kind,rev)=>void generateFormalDocumentV1(kind,rev)} onRetry={()=>void generateFormalDocumentV1(docIssueLoadingKind||"invoice",record.rev??null)} /><div className="ux-actions"><Btn disabled={!canProcessOffice} onClick={()=>editRecord(record)}>{t("建立新修訂","Start a new revision")}</Btn></div><details className="ux-panel"><summary>{t("全部已確認資料及相片（唯讀）","All confirmed details and photos (read only)")}</summary><dl>{[["projectName","項目名稱","Project name"],["contractRef","合約參考","Contract reference"],["address","屋苑","Property"],["tower","座數","Tower"],["floor","樓層","Floor"],["flat","單位","Flat"],["customer","客戶","Customer"],["contact","聯絡人","Contact"],["phone","電話","Phone"],["occupant","住戶","Occupant"],["technician","負責人","Technician"],["brand","預設品牌","Default brand"],["coverageNotes","服務條件","Service notes"],["notes","現場描述","Site description"],["remark","報價備註","Quote remarks"]].map(([k,h,e])=><React.Fragment key={k}><dt>{t(h,e)}</dt><dd>{effectiveQuote(record)[k]||"—"}</dd></React.Fragment>)}</dl><PhotoList record={effectiveQuote(record)} t={t}/></details><DocumentHistory record={record} t={t}/></>;
  else if (route.screen === "office-import")
    content = (
      <>
        <div className="ux-heading">
          <div>
            <h1>{t("匯入 Excel", "Import Excel")}</h1>
            <p>
              {t(
                "選擇檔案 → 核對預覽 → 確認匯入 → 查看 INDEX",
                "Select file → Review preview → Confirm import → Open INDEX",
              )}
            </p>
          </div>
          <Btn onClick={() => go("office-inbox")}>
            {t("返回任務", "Back to tasks")}
          </Btn>
        </div>
        <section className="ux-panel">
          <label className="ux-upload">
            ↓ {t("選擇 .xlsx 檔案", "Choose .xlsx file")}
            <input
              type="file"
              accept=".xlsx"
              disabled={busy}
              onChange={(e) => { const file=e.target.files[0]; e.target.value=""; loadWorkbook(file); }}
            />
          </label>
          <p>
            {t(
               "先在此瀏覽器預覽；確認後上載首 12 欄 INDEX 到公司伺服器。不執行巨集或重算 Excel 公式。",
               "Preview the workbook, then import the 12-column INDEX into the company system after confirmation. Macros are not run and formulas are not recalculated.",
            )}
          </p>
          {busy && (
            <p role="status">
              {t("正在讀取及核對欄位…", "Reading and validating columns…")}
            </p>
          )}
          {upload && (
            <>
              <h2>{upload.name}</h2>
              <p>
                {t("分頁", "Worksheets")}:{" "}
                {upload.sheets.map((s) => s.name).join(" · ")}
              </p>
              <p>
                {t("可新增案件", "New records")}: {upload.records.length} ·{" "}
                {t("新增項目參考", "New project references")}:{" "}
                {upload.projects.length} ·{" "}
                {t("重複行（略過）", "Duplicate rows (skip)")}:{" "}
                {upload.duplicates} · {t("錯誤", "Errors")}:{" "}
                {upload.errors.length}
              </p>
              {!upload.errors.length && !upload.records.length && !upload.projects.length && <div className="ux-panel" role="status"><h3>{upload.duplicates ? t("資料已存在，毋須重複匯入","Records already exist — no import needed") : t("沒有可匯入的資料","No records available to import")}</h3><p>{upload.duplicates ? t("檔案已成功讀取，但所有報價編號均已存在。為免重複計算及覆蓋修改，系統不會再次新增。請到 INDEX 查看；如需修改，開啟已有報價後選擇「修改此任務」。","The file was read successfully, but all quotation references already exist. Nothing is added or overwritten, preventing duplicate totals. View INDEX; to amend a quotation, open it and choose Edit this task.") : t("請檢查 INDEX_2026 是否包含報價編號及資料行。","Check that INDEX_2026 contains quotation references and data rows.")}</p>{upload.duplicates > 0 && <Btn primary onClick={()=>{setQuery("");setSource("all");setStatus("all");setProjectFilter("");setSheet(0);go("office-index")}}>{t("查看已有資料（INDEX）","View existing records (INDEX)")}</Btn>}</div>}
              {upload.errors.length > 0 && (
                <div role="alert">
                  <p>
                    {t(
                      "尚未匯入。請修正以下欄位或金額後重試。",
                      "Nothing imported. Correct these columns or amounts and retry.",
                    )}
                  </p>
                  <ul>
                    {upload.errors.slice(0, 20).map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="ux-grid-scroll">
                <table className="ux-grid">
                  <thead>
                    <tr>
                      <th>QUO ref. no.</th>
                      <th>Location</th>
                      <th>CUS.</th>
                      <th>QUO. Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upload.records.slice(0, 8).map((r) => (
                      <tr key={r.id}>
                        <td>{r.ref}</td>
                        <td>{r.address}</td>
                        <td>{r.customer}</td>
                        <td>{money(total(r))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {t(
                  "預覽首八宗案件。同一報價的分期發票行會保留；已存在的報價不會被覆蓋。",
                  "Preview of the first eight records. Instalment invoice rows are retained; existing quotations are not overwritten.",
                )}
              </p>
              <Btn
                primary
                disabled={
                  !!upload.errors.length ||
                  (!upload.records.length && !upload.projects.length)
                }
                onClick={confirmImport}
              >
                {t("確認匯入", "Confirm import")}
              </Btn>
            </>
          )}
          {importResult && (
            <div role="status">
              <h2>{t("匯入完成", "Import complete")}</h2>
              <p>
                {t("已新增案件", "Records added")}: {importResult.count} ·{" "}
                {t("略過重複行", "Duplicate rows skipped")}:{" "}
                {importResult.skipped}
              </p>
              <Btn
                primary
                onClick={() => {
                  setQuery("");
                  setSource("all");
                  setStatus("all");
                  setSheet(0);
                  go("office-index");
                }}
              >
                {t("查看 INDEX 總表", "Open INDEX register")}
              </Btn>
            </div>
          )}
        </section>
      </>
    );
  else if (
    [
      "office-case",
      "office-quote",
      "office-new",
      "office-pdf",
      "office-versions",
      "office-issue",
      "office-send",
    ].includes(route.screen)
  )
    content = !record ? (
      <>
        <h1>{t("請先選擇記錄", "Select a record first")}</h1>
        <Btn onClick={() => go("office-inbox")}>
          {t("返回任務", "Back to tasks")}
        </Btn>
      </>
    ) : (
      <>
        <CaseReviewHeader
          caseNumber={(record.serviceNo || record.ref || record.entryNo || t("任務報價", "Task quotation")) +
            (record.rev > 0 ? ` / Rev ${record.rev}` : "")}
          title={route.screen === "office-case" ? t("覆核提交資料", "Review submission") : t("任務報價", "Task quotation")}
          statusDescription={(record.source === "worker" ? t("維修人員來源", "Maintenance personnel submission")
            : t("維修部建立", "Created in office")) + " · " + sLabel(record.status)}
          ballState={caseBallState(record)}
          completeness={completeness(record).percent}
          completenessLabel={t("維修人員資料完整度", "Maintenance personnel detail completeness")}
          saveStatus={patchSyncError ? t("儲存未完成", "Save incomplete")
            : patchCaseV1Mutation.isPending || busy ? t("儲存中", "Saving")
            : officeDirty ? t("有待儲存", "Unsaved changes") : t("草稿同步", "Draft sync")}
          saveHint={t("輸入會嘗試自動儲存。細節可直接修改。只有必須由維修人員確認的現場資訊才退回。", "Edits are saved automatically when possible. Edit details directly, and return only site information that requires the worker’s confirmation.")}
          confirmLabel={t("確認並更新 INDEX", "Confirm and update INDEX")}
          assignment={officeAssignmentControls(record)}
          disabled={busy || patchCaseV1Mutation.isPending || confirmCaseV1Mutation.isPending}
          confirmDisabled={!canProcessOffice || stagedReturnItems.length > 0 || record.feedback.some((entry) => !entry.resolved)}
          onConfirm={record.status === "issued" || !canProcessOffice ? undefined : () => void approve()}
          lang={route.lang}
        />
        <div className="ux-actions case-review-links">
          <Btn onClick={() => go(["approved","issued"].includes(record.status) ? "office-index" : "office-inbox")}>
            {t("返回任務列表", "Back to task list")}
          </Btn>
          {nextOfficeTask && <Btn onClick={() => open(nextOfficeTask)}>
            {t("下一宗待處理", "Next task")}
          </Btn>}
          {issues.length > 0 && (
            <details className="case-review-missing">
              <summary>{t("待補欄位", "Missing fields")} ({issues.length})</summary>
              <div className="missing-fields">{issues.map((issue,n)=><button type="button" className="missing-tag" key={issue.field+n} onClick={()=>focusIssue(issue)}>{t(issue.hk,issue.en)}</button>)}</div>
            </details>
          )}
        </div>
        {record.status === "issued" && (
          <div className="ux-callout">
            {t(
              "已簽發版本唯讀。正式內容需要修改時，修改已簽發報價；原版本不會被覆蓋。",
              "Issued versions are read-only. Create a revision to change formal content; the previous version remains intact.",
            )}{" "}
            <Btn
              onClick={() => editRecord(record)}
            >
              {t("修改已簽發報價", "Modify issued quote")} · Rev{" "}
              {record.rev + 1}
            </Btn>
          </div>
        )}
        {record.status === "revision" && (
          <div className="ux-callout important-change" role="alert">
            {t(
              "目前正在修改；重新確認後才返回 INDEX。金額彙總暫時保留上次已確認金額，不重複加總版本。",
              "Editing in progress. Reconfirm to return to INDEX. Financial summaries retain the last confirmed amount without adding historical versions.",
            )}
            <Btn
              onClick={async () => {
                try { await runAction(record, "discard-revision"); go("office-confirmed", record.id); }
                catch { setNotice(t("未能取消修改，請重新載入。", "Could not discard changes. Reload and retry."),true); }
              }}
            >
              {t("取消本次修改", "Discard pending changes")}
            </Btn>
          </div>
        )}
        <ol className="service-steps office-review-steps" aria-label={t("填寫進度","Entry progress")}>{[t("客戶及物業","Customer and property"),t("工作項目及定價","Work items and pricing"),t("相片及現場描述","Photos and site notes"),t("服務資料及報價備註","Service details and quote remarks"),t("核對及確認","Review and confirm")].map((name,i)=><li key={i} className={officeStep===i?"step-current":i<officeStep?"step-visited":""} aria-current={officeStep===i?"step":undefined}><button type="button" className="step-jump" disabled={busy||officeStep===i} onClick={()=>moveOffice(i)}><span>{i+1}</span> {name}</button></li>)}</ol>

        <div className="ux-edit-layout">
          <div>
            <section className="ux-panel" hidden={officeStep!==0}>
              <h2>{t("客戶及地點", "Customer and location")}</h2>
              {basics}
            </section>
            <section className="ux-panel" hidden={officeStep!==1}>{itemsPanel}</section>
            <section className="ux-panel" hidden={officeStep!==2}>
              <h2>{t("現場資料", "Site details")}</h2>
              {field("notes", "現場描述（內部）", "Site notes (internal)", {
                type: "textarea",
              })}
              <div className="ux-section-title return-section-title">
                <h3>{t("相片", "Photos")}</h3>
                {canOfficeStageReturn && (
                  <FieldReturnTriggerButton
                    fieldKey="photos"
                    stagedCount={stagedReturnItems.filter((entry) => entry.fieldKey === "photos" && !entry.photoId).length}
                    active={returnDraftTarget?.fieldKey === "photos" && !returnDraftTarget?.photoId}
                    lang={route.lang}
                    disabled={busy || returnCaseV1Mutation.isPending}
                    onTrigger={(target) => setReturnDraftTarget(target)}
                  />
                )}
              </div>
              {editAllowed && record.source !== "worker" && <label className="ux-upload">{t("從電腦上載相片","Upload photos from computer")}<input aria-label="Office photo upload" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e=>{addPhotos(e.target.files);e.target.value=""}}/></label>}
              <AttachmentDownloads record={record} t={t}/>

              <div className="ux-photos">{uploadPreviews.filter(p=>p.caseId===record.id).map(p=><figure key={p.url}><img src={p.url} alt={p.name}/><figcaption>{t("正在儲存相片…","Saving photo…")}</figcaption></figure>)}</div><PhotoList record={record} t={t} caption={editAllowed?(id,caption)=>update({photos:record.photos.map(p=>p.id===id?{...p,caption}:p)}):null} remove={editAllowed && record.source !== "worker" ? id=>update({photos:record.photos.filter(p=>p.id!==id)}):null} renderPhotoOverlay={canOfficeStageReturn ? (photo) => (
                <FieldReturnTriggerButton
                  fieldKey="photos"
                  photoId={photo.id}
                  variant="photo"
                  stagedCount={stagedReturnItems.filter((entry) => entry.photoId === photo.id).length}
                  active={returnDraftTarget?.photoId === photo.id}
                  lang={route.lang}
                  disabled={busy || returnCaseV1Mutation.isPending}
                  onTrigger={(target) => setReturnDraftTarget(target)}
                />
              ) : null}/>
            </section>
          </div>
          <section className="ux-panel" hidden={officeStep!==3}>
            <h2>{t("服務資料及報價備註","Service details and quote remarks")}</h2>
            <div className="ux-fields">{serviceFields.map(([key,h,e,type])=>field(key,h,e,{type,
              ...(key==="completedAt" && record.source==="worker" && record.serviceDocuments?.at(-1)?.snapshot?.completedAt
                ? {value:record.serviceDocuments.at(-1).snapshot.completedAt,readOnly:true} : {})}))}
            </div>
            <L2CommercialSectionHeader
              title={t("商務收費、備註與付款條款", "Commercial charges, remarks & payment terms")}
              lang={route.lang}
            />
            <div className="ux-fields">
              {field("chargeAmount","工程收費 HK$（如適用）","Service charge HK$ (if applicable)",{type:"text",inputMode:"decimal",pattern:"\\d*(?:\\.\\d{0,2})?",placeholder:"0.00"})}
            </div>
            <RemarkPicker record={record} update={update} t={t} disabled={!editAllowed}/>
            {field("paymentTerms","付款條件（補充）","Payment terms (optional)",{type:"textarea"})}
          </section>
          <aside className="ux-panel ux-check" data-feedback-target="feedback" tabIndex="-1" hidden={officeStep!==4}>
            <h2>{t("核對後提交", "Review before confirming")}</h2><dl className="ux-confirm-summary"><dt>{t("客戶","Customer")}</dt><dd>{record.customer||t("未填寫","Missing")}</dd><dt>{t("工作地點","Work location")}</dt><dd>{[record.address,record.tower,record.floor,record.flat].filter(Boolean).join(" · ")||t("未填寫","Missing")}</dd><dt>{t("工作項目","Work items")}</dt><dd>{record.items.map(i=>displayItem(i)+" × "+i.qty).join("; ")||t("未填寫","Missing")}</dd><dt>{t("報價總額","Quote total")}</dt><dd>{money(total(record))}</dd><dt>{t("現場相片","Site photos")}</dt><dd>{record.photos.length}</dd></dl>
            {record.source === "worker" && (
              <L1PendingCorrectionsSummary
                pendingCorrections={pendingL1Corrections}
                isLoading={patchCaseV1Mutation.isPending}
                error={patchSyncError}
                successMessage={patchSyncSuccess}
                disabled={!editAllowed || busy}
                lang={route.lang}
                onChangeReason={handleChangeCorrectionReason}
                onSaveDraft={() => void syncInPlaceCorrectionsV1()}
                onRetry={() => void syncInPlaceCorrectionsV1()}
              />
            )}
            {record.status !== "issued" && (
              <ConfirmCaseDialog
                caseId={record.id}
                serverVersion={record.serverVersion ?? 0}
                pendingCorrections={pendingL1Corrections}
                isLoading={busy || confirmCaseV1Mutation.isPending}
                error={confirmV1Error}
                confirmResult={confirmV1Result}
                disabled={
                  busy ||
                  record.feedback.some((f) => !f.resolved)
                }
                lang={route.lang}
                onConfirm={canProcessOffice ? () => void approve() : undefined}
                onRetry={() => void approve()}
              />
            )}
            {["submitted", "needsInfo"].includes(record.status) ? (
              <>
                {record.feedback.some((f) => !f.resolved) && (
                  <p>
                    {t(
                      "仍有未確認的標註；維修人員補交後才可完成覆核。",
                      "Unresolved requests remain. Finish review after the maintenance employee responds.",
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <Btn
                  onClick={() => {
                    setPreviewRev(null);
                    setModal("preview");
                  }}
                >
                  {t("預覽報價單", "Preview quotation")}
                </Btn>
                <Btn
                  disabled={!record.history.length}
                  onClick={() => setModal("history")}
                >
                  {t("已簽發修改記錄", "Issued change history")} (
                  {record.history.length})
                </Btn>
              </>
            )}
            <h3>{t("已發送的修改請求", "Sent revision requests")}</h3>
            {structuredFeedbackItems.length ? (
              structuredFeedbackItems.map((f) => (
                <div className={"ux-feedback"+(!f.resolved?" important-feedback":"")} key={f.id}>
                  <b>{feedbackLabel(f.fieldKey, t)}</b>
                  <p>{f.instruction}</p>
                  <small>
                    {f.resolved
                      ? t("師傅已補交", "Worker resubmitted")
                      : t("已發送 · 待師傅補交", "Sent · awaiting resubmission")}
                  </small>
                </div>
              ))
            ) : (
              <p>{t("此單尚未發送修改請求。", "No revision requests have been sent for this case.")}</p>
            )}
          </aside>
        </div>
        <div className="ux-actions office-step-actions"><Btn disabled={officeStep===0||busy} onClick={()=>moveOffice(officeStep-1)}>{t("上一步","Previous step")}</Btn>{officeStep<4?<Btn primary disabled={busy} onClick={()=>moveOffice(officeStep+1)}>{t("下一步","Next step")}</Btn>:null}<span role="status">{t("步驟","Step")} {officeStep+1} / 5</span><Btn disabled={!(record.approvalHistory?.length||record.history.length)} onClick={()=>setModal("approval-history")}>{t("確認歷史溯源","Confirmation history")}</Btn></div>
        {canOfficeStageReturn && (
          <OfficeReturnDrawer
            caseId={record.id}
            stagedItems={stagedReturnItems}
            draftTarget={returnDraftTarget}
            workItems={record.items}
            photos={record.photos}
            isLoading={returnCaseV1Mutation.isPending}
            error={returnSubmitError}
            successMessage={returnSuccessMessage}
            lang={route.lang}
            onStageItem={handleStageReturnItem}
            onRemoveStagedItem={handleRemoveStagedReturn}
            onEditStagedItem={(item) =>
              setReturnDraftTarget({
                fieldKey: item.fieldKey,
                itemId: item.itemId,
                photoId: item.photoId,
                editingId: item.id,
              })
            }
            onCloseDraft={() => setReturnDraftTarget(null)}
            onSubmitReturn={() => void submitStructuredReturn()}
            onRetry={() => void submitStructuredReturn()}
            onClearAll={() => setStagedReturnItems([])}
          />
        )}
      </>
    );
  else if (
    [
      "worker-tasks",
      "worker-drafts",
      "worker-timeline",
      "worker-offline",
    ].includes(route.screen)
  ) {
    const isDraftPage=["worker-drafts","worker-offline"].includes(route.screen);
    const rows = ownRecords.filter(r=>isDraftPage?r.status==="editing":r.status!=="editing").sort((a,b)=>{
      if(isDraftPage)return caseBallState(b).waitingMinutes-caseBallState(a).waitingMinutes;
      return ((a.status==="needsInfo"?0:1)-(b.status==="needsInfo"?0:1)) || (caseBallState(b).waitingMinutes-caseBallState(a).waitingMinutes);
    });
    const taskCard = (r) => {
      const ball = caseBallState(r);
      const unresolvedCount = (r.feedbackItems?.length ? r.feedbackItems : (r.feedback || [])).filter(f => !f.resolved).length;
      const firstFeedback = r.feedback?.find((entry) => !entry.resolved);
      const location = r.address || t("現場記錄", "Site report");
      const needsInfo = r.status === "needsInfo";
      return (
        <article className="ux-task-wrap case-card-shell" key={r.id} aria-label={location} data-case-id={r.id}>
          {isDraftPage && (
            <label className="draft-select">
              <input type="checkbox" checked={draftIds.includes(r.id)} onChange={e=>setDraftIds(e.target.checked?[...draftIds,r.id]:draftIds.filter(id=>id!==r.id))}/>
              {t("選取草稿","Select draft")}
            </label>
          )}
          <button
            type="button"
            className={"ux-note-card case-card-3row" + (needsInfo ? " needs-info-card" : "")}
            onClick={() => go(needsInfo ? "worker-needs-info" : "worker-task-detail", r.id)}
          >
            <span className="case-card-row-1">
              <span className="case-card-service-no">{r.serviceNo || r.entryNo || t("草稿", "Draft")}</span>
              <HandoverBallBadge ballState={ball} caseTone={statusTone(r)} viewerRole="worker" lang={route.lang} />
            </span>
            <span className="worker-task-location"><span title={location}>{location}</span><CaretRight aria-hidden="true" /></span>
            {r.officeAssigneeName && r.status !== "issued" && <small>{t("跟進人", "Assignee")} · {r.officeAssigneeName}</small>}
            <span className="worker-task-customer" title={r.customer}>{r.customer || t("客戶待填寫", "Customer not entered")}</span>
            {needsInfo && unresolvedCount > 0 && (
              <>
                <span className="case-card-row-3">
                <span className="worker-feedback-count-pill">
                  {t(`待改欄位：${unresolvedCount} 項`, `${unresolvedCount} field(s) to fix`)}
                </span>
                </span>
                <span className="worker-return-summary" title={firstFeedback?.text || firstFeedback?.instruction}>
                  <b>{t("維修部要求修改", "The office requested changes")}</b>
                  <span>{firstFeedback?.text || firstFeedback?.instruction ||
                    (firstFeedback ? feedbackLabel(firstFeedback.field || firstFeedback.fieldKey, t) : t("開啟查看退回內容", "Open return details"))}</span>
                </span>
              </>
            )}
          </button>
        </article>
      );
    };
    const groups = isDraftPage
      ? [["drafts", null, null, rows]]
      : [
          ["needs", "需您補交", "Needs your revision", rows.filter(r=>r.status==="needsInfo")],
          ["active", "等待維修部處理", "Awaiting office", rows.filter(r=>!["needsInfo","issued"].includes(r.status))],
        ].filter(g=>g[3].length);
    content = (
      <div className="worker-task-list" data-testid="worker-task-list">
        <div className="ux-heading workspace-page-title">
          <div>
            <h1>
              {isDraftPage ? t("我的草稿", "My drafts") : t("我的任務", "My tasks")}
            </h1>
          </div>
          <Btn primary onClick={create}>
            ＋ {t("新增現場記錄", "New site report")}
          </Btn>
        </div>
        {refreshNotice}
        {!isDraftPage && workerNeedsInfo.length > 0 && (
          <button type="button" className="worker-urgent-strip" data-testid="worker-urgent-strip" onClick={() => {
            const firstCard = document.querySelector('[data-worker-section="needsInfo"] .ux-note-card');
            firstCard?.scrollIntoView({ block: "center" });
            firstCard?.focus({ preventScroll: true });
          }}>
            <span aria-hidden="true">⚠</span>
            {t(`${workerNeedsInfo.length} 宗需修改`, `${workerNeedsInfo.length} task(s) to correct`)}
            <span aria-hidden="true">›</span>
          </button>
        )}
        {!isDraftPage && workerDrafts.length > 0 && (
          <button type="button" className="ux-callout worker-draft-hint" onClick={() => go("worker-drafts")}>
            {t(`繼續填寫草稿（${workerDrafts.length}）`, `Continue drafts (${workerDrafts.length})`)}
          </button>
        )}
        {isDraftPage&&rows.length>0&&<div className="ux-actions task-bulk-actions"><Btn disabled={!rows.length} onClick={()=>setDraftIds(rows.every(r=>draftIds.includes(r.id))?[]:rows.map(r=>r.id))}>{rows.length&&rows.every(r=>draftIds.includes(r.id))?t("取消全選","Deselect all"):t("全選草稿","Select all drafts")}</Btn><Btn className="ux-btn danger-text" disabled={!draftIds.length} onClick={()=>setModal("delete-drafts")}>{t("刪除所選草稿","Delete selected drafts")} ({draftIds.length})</Btn></div>}
        {groups.map(([key,h,e,list])=><section key={key} className="worker-task-group" data-worker-section={key === "needs" ? "needsInfo" : key} aria-label={h?t(h,e):undefined}>
          {h&&<h2 className={key === "needs" ? "worker-group-title sr-only" : "worker-group-title"}>{t(h,e)} <span>{list.length}</span></h2>}
          <div className="ux-task-grid">{list.map(taskCard)}</div>
        </section>)}
        {!isDraftPage && rows.some(r=>r.status==="issued") && (
          <details className="task-history">
            <summary>{t("歷史記錄","History")} ({rows.filter(r=>r.status==="issued").length})</summary>
            <Input label={t("搜尋已完成工單","Search completed tasks")} value={historyQuery} onChange={setHistoryQuery}/>
            <div className="ux-task-grid">{rows.filter(r=>r.status==="issued" && historyMatches(r)).map(taskCard)}</div>
          </details>
        )}
        {!rows.length && (
          <div className="ux-empty">
            <p>{isDraftPage ? t("沒有未提交的草稿。", "No unsubmitted drafts.") : t("暫無已提交任務", "No submitted tasks yet.")}</p>
          </div>
        )}
        {isDraftPage&&<RecycleBin records={deletedDrafts} t={t} lang={route.lang} onChanged={refreshWorkspace}/>}
      </div>
    );
  } else if (
    [
      "worker-task-detail",
      "worker-basic",
      "worker-work",
      "worker-photo",
      "worker-review",
      "worker-needs-info",
      "worker-success",
    ].includes(route.screen)
  ) {
    content = !record ? (
      <>
        <p>{t("請先選擇任務。", "Select a task first.")}</p>
        <Btn onClick={() => go(home)}>{t("返回任務", "Back to tasks")}</Btn>
      </>
    ) : route.screen === "worker-success" ? (
      <section className="ux-panel">
        <h1>{t("已提交至維修部", "Submitted to the maintenance office")}</h1>
        <div className="worker-handoff">
          <strong>{record.serviceNo}</strong>
          <span>{record.officeAssigneeName ? t("已交回","Returned to")+" · "+record.officeAssigneeName : t("等候維修部領取","Awaiting office pickup")}</span>
        </div>
        <p>
          {t(
            "維修部可在系統中覆核。請在任務頁查看最新狀態及退回提示。",
            "The office can review this task in the system. Check Tasks for its latest status or return requests.",
          )}
        </p>
        <WorkerServiceOrder record={record} t={t} />
        <div className="ux-actions">
          <Btn primary onClick={() => go("worker-timeline")}>
            {t("返回任務查看狀態", "Back to tasks and status")}
          </Btn>
          <Btn onClick={create}>
            ＋ {t("新增下一份現場記錄", "Start next site report")}
          </Btn>
        </div>
      </section>
    ) : (
      <>
        <Btn onClick={() => {
          if (record.status === "needsInfo" && workerStepIndex >= 0) {
            go("worker-needs-info", record.id, true);
          } else if (["worker-task-detail", "worker-needs-info"].includes(route.screen)) {
            go("worker-tasks");
          } else {
            go("worker-task-detail", record.id);
          }
        }}>
          ← {record.status === "needsInfo" && workerStepIndex >= 0
            ? t("返回修改清單", "Back to requested changes")
            : t("返回", "Back")}
        </Btn>
        <OfflineDraftRecoveryBar count={queuedChangesByCase[record.id] || 0} online={online} syncing={isOfflineSyncing} t={t} onSync={() => void handleSyncOfflineQueuesV1()} />
        <div className="worker-handoff">
          {record.serviceNo && <strong>{record.serviceNo}</strong>}
          {record.officeAssigneeName && <span>{t("維修部跟進","Reviewer")} · {record.officeAssigneeName}</span>}
        </div>
        <h1>{record.address || t("現場記錄", "Site report")}</h1>
        <HandoverBallBadge ballState={caseBallState(record)} viewerRole="worker" lang={route.lang} showNextAction />
        {record.status === "needsInfo" && workerStepIndex < 0 && (
          <WorkerReturnNavigator
            feedbackItems={structuredFeedbackItems}
            resolutionDrafts={resolutionDrafts}
            activeFeedbackId={activeReturnFeedbackId}
            isSubmitting={busy || submitCaseV1Mutation.isPending}
            error={workerSubmitError}
            successMessage={workerSubmitSuccess}
            lang={route.lang}
            onJumpToItem={handleJumpStructuredReturn}
            onResubmit={() => void submitWorker()}
            onRetry={() => void submitWorker()}
          />
        )}
        {workerStepIndex >= 0 && record.status !== "needsInfo" && (
          <ol className="service-steps worker-steps" aria-label={t("填報進度", "Report progress")}>
            {workerSteps.map(([s, h, e], i) => (
              <li key={s} className={i === workerStepIndex ? "step-current" : i < workerStepIndex ? "step-visited" : ""} aria-current={i === workerStepIndex ? "step" : undefined}>
                <button type="button" className="step-jump" disabled={busy || i === workerStepIndex}
                  onClick={() => i > workerStepIndex && ["editing","needsInfo"].includes(record.status) ? nextWorker(i - 1, s) : go(s, record.id)}>
                  <span>{i + 1}</span> {t(h, e)}
                </button>
              </li>
            ))}
          </ol>
        )}
        {["worker-task-detail","worker-needs-info"].includes(route.screen)&&record.status==="editing"&&missingDetails(record).length>0&&<section className="ux-missing"><h2>{t("尚待填寫（點擊前往）","Missing details (tap to complete)")}</h2>{missingDetails(record).map(f=>feedbackLink(record,f))}</section>}
        {record.status==="editing"&&<div className="ux-actions"><Btn onClick={()=>go("worker-drafts","",true)}>{t("儲存並返回草稿","Save and return to drafts")}</Btn><Btn onClick={()=>{setDraftIds([record.id]);setModal("delete-drafts")}}>{t("刪除此草稿","Delete this draft")}</Btn></div>}
        {record.status==="submitted"&&<Btn onClick={()=>setModal("withdraw-submission")}>{t("撤回至草稿","Withdraw to drafts")}</Btn>}
        {record.status === "editing" && (
          <div className="worker-report-status">
            <div className="worker-report-progress">
              <b>{t("資料完成度", "Details completed")}</b>
              <span className="case-tabular-num">{completeness(record).percent}%</span>
              <progress aria-label={t("資料完成度", "Details completed")} value={completeness(record).percent} max="100" />
            </div>
          </div>
        )}
        {record.status !== "needsInfo" && route.screen!=="worker-review" && record.feedback
          .filter((f) => !f.resolved)
          .filter((f) => ["worker-task-detail","worker-needs-info"].includes(route.screen)||f.addressed)
          .map((f) => (
            feedbackLink(record,f)
          ))}
        {route.screen === "worker-task-detail" ||
        route.screen === "worker-needs-info" ? (
          <>
            {(["approved", "issued"].includes(record.status) ||
              resolvedInPlaceCorrections.length > 0) && (
              <WorkerCorrectionNoticeCard
                inPlaceCorrections={resolvedInPlaceCorrections}
                isLoading={v1CaseDetailQuery.isLoading}
                error={v1CaseDetailQuery.error}
                lang={route.lang}
                onRetry={() => void v1CaseDetailQuery.refetch()}
              />
            )}
            <WorkerServiceOrder record={record} t={t} />
            {record.status !== "needsInfo" && (
              <div className="ux-step-cards">
                {workerSteps.map(([s, h, e], i) => (
                  <button key={s} onClick={() => ["editing","needsInfo"].includes(record.status)&&i>0?nextWorker(i-1,s):go(s,record.id)}>
                    <b>0{i + 1}</b>
                    <span>
                      {t(h, e)}
                      <small>
                        {i === 3
                          ? t(
                              "檢查所有資料後提交",
                              "Check all details before submitting",
                            )
                          : completeness(record).flags[i]
                            ? t("已填寫，可查看", "Filled in · View")
                            : t("尚未完成", "Incomplete")}
                      </small>
                    </span>
                    <span>›</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : route.screen === "worker-basic" ? (
          <section className="ux-panel">
            <h2>01 {t("基本資料", "Basic details")}</h2>
            {basics}
            <Btn primary onClick={() => nextWorker(0,"worker-work")}>
              {t("下一步：工作內容", "Next: Work items")}
            </Btn>
          </section>
        ) : route.screen === "worker-work" ? (
          <section className="ux-panel">
            {itemsPanel}
            <div className="ux-actions worker-step-actions">
              <Btn onClick={() => go("worker-basic", record.id)}>← {t("上一步：基本資料", "Back: Basic details")}</Btn>
              <Btn primary onClick={() => nextWorker(1,"worker-photo")}>
                {t("下一步：相片及描述", "Next: Photos and notes")}
              </Btn>
            </div>
          </section>
        ) : route.screen === "worker-photo" ? (
          <section className="ux-panel">
            <h2 tabIndex="-1" data-feedback-target="photo" data-return-anchor={makeFieldReturnAnchor("photos")}>03 {t("相片及描述", "Photos and notes")}</h2>
            {editAllowed && <><div className="ux-actions">{[true,false].map(camera=><label className="ux-upload" key={String(camera)} title={t("最多 20 張，提交時自動保留原檔","Up to 20 original photos")}>{camera?t("拍攝相片","Take photo"):t("從相簿選取","Choose from gallery")}<input aria-label={camera?"Take photo":"Choose from gallery"} type="file" accept="image/jpeg,image/png,image/webp" capture={camera?"environment":undefined} multiple={!camera} disabled={busy} onChange={e=>{addPhotos(e.target.files);e.target.value=""}}/></label>)}</div>{busy && <p role="status">{t("正在保留原相片及建立預覽…","Saving originals and creating previews…")}</p>}</>}

            <div className="ux-photos">{uploadPreviews.filter(p=>p.caseId===record.id).map(p=><figure key={p.url}><img src={p.url} alt={p.name}/><figcaption>{t("正在儲存相片…","Saving photo…")}</figcaption></figure>)}</div>
            <PhotoList
              record={record}
              t={t}
              caption={editAllowed ? (id,caption)=>update({photos:record.photos.map(p=>p.id===id?{...p,caption}:p)}) : null}
              remove={
                editAllowed
                  ? (id) =>
                      update({
                        photos: record.photos.filter((p) => p.id !== id),
                      })
                  : null
              }
              renderPhotoFooter={
                worker && record.status === "needsInfo"
                  ? (photo) =>
                      unresolvedStructuredFeedback
                        .filter((fb) => fb.photoId === photo.id)
                        .map((fb) => (
                          <InlineReturnCallout
                            key={fb.id}
                            item={fb}
                            draft={resolutionDrafts[fb.id]}
                            highlighted={activeReturnFeedbackId === fb.id}
                            disabled={!editAllowed || busy}
                            lang={route.lang}
                            onChangeReply={handleWorkerReplyChange}
                            onToggleAddressed={handleWorkerToggleAddressed}
                          />
                        ))
                  : null
              }
            />
            {worker &&
              record.status === "needsInfo" &&
              unresolvedStructuredFeedback
                .filter((fb) => fb.fieldKey === "photos" && !fb.photoId)
                .map((fb) => (
                  <InlineReturnCallout
                    key={fb.id}
                    item={fb}
                    draft={resolutionDrafts[fb.id]}
                    highlighted={activeReturnFeedbackId === fb.id}
                    disabled={!editAllowed || busy}
                    lang={route.lang}
                    onChangeReply={handleWorkerReplyChange}
                    onToggleAddressed={handleWorkerToggleAddressed}
                  />
                ))}
            {field("notes", "現場描述", "Site description", {
              type: "textarea",
              placeholder: t("例如：室內機水盤淤塞，已拆洗水泵及試水正常", "e.g. Cleared drain pan blockage, tested pump normal"),
            })}
            <h3>{t("工程／維修服務資料","Project / service details")}</h3>
            <div className="ux-fields">{serviceFields.map(([key,h,e,type])=>field(key,h,e,{type}))}</div>
            {(!record.timeConfirmed?.startedAt||!record.timeConfirmed?.completedAt)&&<p className="field-error" role="status">{t("請先確認開工及完工時間，才可進入下一步。","Confirm commencement and completion times before continuing.")}</p>}
            <div className="ux-actions worker-step-actions">
              <Btn onClick={() => go("worker-work", record.id)}>← {t("上一步：工作內容", "Back: Work items")}</Btn>
              <Btn primary disabled={busy||(editAllowed&&(!record.timeConfirmed?.startedAt||!record.timeConfirmed?.completedAt))} onClick={() => editAllowed ? nextWorker(2,"worker-review") : go("worker-review", record.id)}>
                {t("下一步：確認提交", "Next: Review and submit")}
              </Btn>
            </div>
          </section>
        ) : (
          <section className="ux-panel">
            <h2>04 {t("確認提交", "Review and submit")}</h2>
            <WorkerServiceOrder record={record} t={t} />
            {editAllowed ? (
              <div className="ux-actions worker-step-actions">
                <Btn onClick={() => go("worker-photo", record.id)}>← {t("上一步：相片及描述", "Back: Photos and notes")}</Btn>
                <Btn primary disabled={busy || submitCaseV1Mutation.isPending || !workerCanResubmit} onClick={()=>submitWorker()}>
                  {busy || submitCaseV1Mutation.isPending
                    ? t("正在儲存並提交…","Saving and submitting…")
                    : record.status==="needsInfo"
                      ? t("重新提交服務單","Resubmit service order")
                      : t("確認服務單並提交", "Confirm service order and submit")}
                </Btn>
              </div>
            ) : (
              <p>
                {t(
                  "已提交的資料暫時唯讀；如有問題，維修部會標註需要確認的部分。",
                  "Submitted details are read-only. The office will mark any information requiring confirmation.",
                )}
              </p>
            )}
          </section>
        )}
        {editAllowed && record.status !== "needsInfo" && (
          <div className="worker-thumb-action-bar" role="region" aria-label={t("快捷操作列", "Quick actions")}>
            <Btn disabled={busy} onClick={() => go("worker-drafts", "", true)}>
              {t("儲存草稿", "Save draft")}
            </Btn>
            <Btn
              primary
              disabled={busy || submitCaseV1Mutation.isPending || (route.screen === "worker-review" && !workerCanResubmit)}
              onClick={() => {
                if (route.screen === "worker-review") {
                  void submitWorker();
                } else {
                  go("worker-review", record.id);
                }
              }}
            >
              {busy || submitCaseV1Mutation.isPending
                ? t("提交中…", "Submitting…")
                : t("提交覆核", "Submit for review")}
            </Btn>
          </div>
        )}
      </>
    );
  } else if (["worker-notifications", "notifications"].includes(route.screen))
    content = (
      <>
        <h1>{t("我的通知", "My notifications")}</h1>
        <p>
          {t(
            "只顯示此帳戶可處理的資料。",
            "Only information within this account’s scope is shown.",
          )}
        </p>
        {(worker
          ? ownRecords
          : db.records.filter((r) => r.status === "submitted")
        ).map((r) => (
          <article className="ux-notification" key={r.id}><Btn onClick={() => (worker ? go("worker-task-detail", r.id) : open(r))}>{t("開啟任務","Open task")}</Btn>
            <b>{r.address || t("現場記錄", "Site record")}</b>
            <span>{sLabel(r.status)}</span>
            {r.feedback
              .filter((f) => !f.resolved)
              .map((f) => (
                worker ? feedbackLink(r,f) : <p key={f.id}>{feedbackLabel(f.field,t)}: {f.text}</p>
              ))}
          </article>
        ))}
      </>
    );
  else if (["worker-profile", "account", "users"].includes(route.screen))
    content = (
      <section className={route.screen === "users" ? "ux-panel" : "account-hub"}>
        <h1>
          {route.screen === "users"
            ? t("員工名冊", "Staff directory")
            : t("我的帳戶", "My account")}
        </h1>
        {route.screen === "users" && account.canManage ? (
          <>
            <p>
              {t(
                "員工帳戶由公司管理員預先授權；此頁顯示目前登記狀態。",
                "Staff accounts are preauthorized by a company administrator. This page shows their current registration status.",
              )}
            </p>
            {staffList.map((a) => (
              <p key={a.staff_code}>
                {a.name} · {a.phone} · {a.staff_code} ·{" "}
                {a.role === "worker"
                  ? t("維修人員", "Maintenance personnel")
                  : a.role === "manager" ? t("管理員", "Manager") : t("維修部", "Office")}
                {a.active ? "" : " · " + t("已停用", "Inactive")}
              </p>
            ))}
          </>
        ) : (
          <>
            <div className="account-identity">
              <span aria-hidden="true">{Array.from(account.name.trim())[0]?.toUpperCase()}</span>
              <div><h2 className="account-name">{account.name}</h2><p>{account.phone}</p></div>
              <strong>{worker?t("維修人員","Technician"):t("維修部","Office")}</strong>
            </div>
            <div className="account-options">
              <button type="button" onClick={()=>setModal("guide")}>{t("查看使用指引","View quick guide")}<CaretRight aria-hidden="true"/></button>
              <AppInstallControl state={appInstall} t={t} />
            </div>
          </>
        )}
        <Btn onClick={logout}>{t("登出／切換帳戶", "Sign out / switch account")}</Btn>
      </section>
    );
  else
    content = (
      <>
        <h1>{t("請選擇工作項目", "Choose a workspace")}</h1>
        <Btn primary onClick={() => go(home)}>
          {t("返回工作台", "Back to workspace")}
        </Btn>
      </>
    );
  const navigation = worker
    ? [
        ["worker-tasks", "任務", "Tasks", ClipboardText, workerNeedsInfo.length],
        ["worker-drafts", "草稿", "Drafts", PencilSimple, workerDrafts.length],
        ["worker-profile", "我的", "Me", UserCircle],
      ]
    : [
        ["office-inbox", "服務單覆核", "Order review", ClipboardText, officeCounts.submitted + officeCounts.revision + (officeScope === "public" ? 0 : publicCount)],
        ["office-index", "INDEX 報價發票", "INDEX · Quotes", Table],
      ];
  const inWorkerForm = isWorkerDetail;
  const nav = (
    <nav
      className={worker ? "ux-worker-nav"+((hideWorkerNav||inWorkerForm)?" is-typing":"") : "ux-office-nav"}
      inert={worker&&(hideWorkerNav||inWorkerForm)?true:undefined}
      aria-hidden={worker&&(hideWorkerNav||inWorkerForm)?true:undefined}
      aria-label={t("主要導覽", "Main navigation")}
    >
      {navigation.map(([s, h, e, Icon, count]) => (
        <button
          key={s}
          className={
            route.screen === s ||
            (s === "worker-tasks" && ["worker-task-detail","worker-needs-info","worker-success"].includes(route.screen) && record?.status !== "editing") ||
            (s === "worker-drafts" && (workerStepIndex >= 0 || route.screen === "worker-task-detail") && record?.status === "editing") ||
            (s === "office-inbox" && ["office-quote","office-case","office-import"].includes(route.screen)) || (s === "office-index" && route.screen === "office-confirmed")
              ? "active"
              : ""
          }
          aria-current={route.screen === s ? "page" : undefined}
          onClick={() => go(s)}
        >
          <Icon className="workspace-nav-icon" aria-hidden="true" />
          <span>{t(h, e)}</span>
          {count > 0 && <span className="nav-badge" aria-label={t(`${count} 項待處理`, `${count} to handle`)}>{count}</span>}
        </button>
      ))}
      {!worker&&<button className="office-logout" onClick={logout}><span>{t("登出帳戶","Sign out")}</span></button>}
    </nav>
  );
  const deleteSelectedDrafts = async () => {
    if (busy) return;
    setBusy(true);
    const selected = db.records.filter(r => draftIds.includes(r.id) && ["editing", "draft"].includes(r.status) && !r.deletedAt);
    let moved = 0;
    try {
      for (const item of selected) {
        try { await runAction(item, "delete-draft"); clearDraftCache(account, item.id); moved += 1; }
        catch { /* keep failed items visible so the user can retry */ }
      }
      setDraftIds([]);
      setModal("");
      go(worker ? "worker-drafts" : "office-inbox", "", true);
      setNotice(t(`已移至回收站：${moved} 項。`, `Moved ${moved} draft(s) to the recycle bin.`), moved < selected.length);
    } finally { setBusy(false); }
  };
  return (
    <div className={"ux " + (worker ? "ux-worker" : "ux-office")}>
      <OperationFeedback busy={busy} message={notice} important={!!notice&&noticeImportant} t={t}/>
      <a className="workspace-skip" href="#work-area">{t("跳至工作內容", "Skip to workspace")}</a>
      <header className="ux-top ux-top-slim">
        <button className="ux-brand" onClick={() => go(home)}>
          <HeaderLogo compact />
          <b>
            {worker
              ? t("現場助手", "Field Assistant")
              : t("維修業務系統", "Maintenance Operations")}
          </b>
        </button>
        <div className="ux-top-actions">
          <OfflineSyncBar
            compact
            isOnline={online}
            isSyncing={isOfflineSyncing}
            pendingOutboxCount={offlineQueueCounts.outboxCount}
            pendingPhotoCount={offlineQueueCounts.pendingPhotoCount}
            conflictCount={offlineQueueCounts.conflictCount}
            error={offlineSyncError}
            successMessage={offlineSyncSuccess}
            onSyncNow={() => void handleSyncOfflineQueuesV1()}
            onOpenConflicts={() => setConflictDrawerOpen(true)}
            onDismissMessage={() => setOfflineSyncSuccess(null)}
          />
          <NotificationBellButton
            unreadCount={notificationUnreadCount}
            actionRequiredUnreadCount={notificationActionRequiredUnreadCount}
            isOpen={notifDrawerOpen}
            isLoading={notificationsV1Query.isLoading}
            hasError={Boolean(notificationsV1Query.error)}
            lang={route.lang}
            onClick={() => setNotifDrawerOpen((prev) => !prev)}
          />
          {langControl}
          <div className="ux-account-menu">
            <button
              className="ux-avatar"
              aria-label={t("帳戶選單", "Account menu")}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {account.name[0]}
            </button>
            {menu && (
              <div className="ux-menu">
                <strong className="account-menu-name">{account.name}</strong>
                <small>{account.phone}</small>
                <button
                  onClick={() => go(worker ? "worker-profile" : "account")}
                >
                  {t("我的帳戶", "My account")}
                </button>
                {account.canManage && (
                  <button onClick={() => go("users")}>
                    {t("員工名冊", "Staff directory")}
                  </button>
                )}
                {worker && <button onClick={logout}>{t("登出／切換帳戶", "Sign out / switch account")}</button>}
              </div>
            )}
          </div>
        </div>
      </header>
      {!online && (
        <div className="ux-callout" role="status">
          {t(
            "目前離線；修改已保存在本機草稿，恢復連線後會自動同步。",
            "Offline: changes are saved locally and will sync after reconnecting.",
          )}
        </div>
      )}
      <div className="ux-body">
        {!worker && nav}
        <main id="work-area" className={"ux-main" + (isWorkerDetail && editAllowed ? " worker-detail-main" : "") + (hasOfficeReview ? " office-review-main" : "")} tabIndex={-1}>
          {toast}
          {(route.screen===home || route.screen==="worker-profile" || route.screen==="account") &&
            <StudyParticipation key={[account.id,fieldStudy.config?.labId,fieldStudy.config?.scope,fieldStudy.config?.invitation?.notice].join(":")}
              settings={route.screen!==home} probe={fieldStudy} t={t}/>}
          <ResearchProbeLayer probe={fieldStudy} t={t} onFocus={issue=>focusIssue(issue,true)}/>
          {content}
        </main>
      </div>
      {worker && !isWorkerDetail && nav}

      {modal==="guide" && <WorkspaceGuide account={account} t={t} onClose={()=>setModal("")}/>}
      {["signout","signout-unsynced"].includes(modal) && <SignOutSheet invitation={effortInvite} t={t} name={account.name} busy={busy}
        warning={modal==="signout-unsynced" ? t("仍有修改未同步。請先檢查本機草稿，或確認繼續登出。","Unsynced changes remain. Check local drafts or confirm to sign out anyway.") : officeDirty ? t("登出會放棄尚未儲存的項目或發票修改。","Signing out discards unsaved project or invoice changes.") :
          editorTouched ? t("目前的記錄尚未提交。登出後請在原裝置同一帳戶檢查草稿。","This record has not been submitted. Check drafts on this device with the same account.") : ""}
        onClose={()=>setModal("")} onConfirm={confirmLogout}/>}
      {modal === "picker" && record && (
        <Modal
          notice={notice} noticeImportant={noticeImportant}
          title={t("選擇工作項目", "Choose work item")}
          close={() => setModal("")}
          closeLabel={t("關閉", "Close")}
        >
          <div className="ux-chips">
            {[
              ["all", "全部", "All"],
              ["inspect", "檢查", "Inspect"],
              ["replace", "更換", "Replace"],
              ["purchase", "購買", "Purchase"],
              ["clean", "清洗", "Clean"],
              ["other", "其他", "Other"],
            ].map(([v, h, e]) => (
              <button
                className={category === v ? "active" : ""}
                key={v}
                onClick={() => setCategory(v)}
              >
                {t(h, e)}
              </button>
            ))}
          </div>
          <div className="ux-picker">
            {ITEMS.map(
              ([cat, h, e], i) =>
                (category === "all" || cat === category) && (
                  <button
                    key={i}
                    onClick={() => {
                      setEditItem({
                        id: uid(),
                        preset: i,
                        qty: 1,
                        model: "",
                        price: "",
                        description: "",
                      });
                      setModal("item");
                    }}
                  >
                    {t(h, e)} <span>＋</span>
                  </button>
                ),
            )}
          </div>
        </Modal>
      )}
      {modal === "item" && editItem && record && (
        <Modal
          notice={notice} noticeImportant={noticeImportant}
          title={t("工作項目詳情", "Work item details")}
          close={() => setModal("")}
          closeLabel={t("關閉", "Close")}
        >
          <h3>{t(ITEMS[editItem.preset][1], ITEMS[editItem.preset][2])}</h3>
          {feedbackTarget&&<p className="ux-feedback" role="status">{feedbackTarget.id?t("維修部問題：","Office question: "):t("請檢查：","Please check: ")}{feedbackTarget.text}</p>}
          <Input
            data-feedback-target="brand"
            data-return-anchor={makeItemReturnAnchor(editItem.id, "brand")}
            error={feedbackTarget?.field==="brand"?feedbackTarget.text:undefined}
            label={t("空調品牌", "AC brand")}
            suggestions={["Daikin","Mitsubishi Electric","Panasonic","Hitachi","Carrier","Toshiba","LG","Samsung"]}
            value={editItem.brand || record.brand || ""}
            onChange={(v) => setEditItem({ ...editItem, brand: v })}
          />
          <Input
            data-feedback-target="qty"
            data-return-anchor={makeItemReturnAnchor(editItem.id, "qty")}
            error={feedbackTarget?.field==="qty"?feedbackTarget.text:undefined}
            label={t("數量", "Quantity")}
            type="text"
            inputMode="numeric"
            value={editItem.qty}
            onChange={(v) => {if(quantityInput(v))setEditItem({ ...editItem, qty: v });}}
          />
          <Input
            data-feedback-target="model"
            data-return-anchor={makeItemReturnAnchor(editItem.id, "model")}
            error={feedbackTarget?.field==="model"?feedbackTarget.text:undefined}
            label={t("型號（按銘牌填寫）", "Model (check equipment label)")}
            suggestionHint={t("僅列出已有型號；請核對銘牌，不適用時手動輸入。","Previously entered models only. Check the equipment label or enter manually.")}
            suggestions={db.records.flatMap(r=>r.items).filter(i=>i.model && (!editItem.brand||i.brand===editItem.brand)).map(i=>i.model)}
            value={editItem.model}
            onChange={(v) => setEditItem({ ...editItem, model: v })}
          />
          {!worker && <Input
            data-feedback-target="price" error={feedbackTarget?.field==="price"?feedbackTarget.text:undefined}
            label={
              worker
                ? t("參考價錢（可留空）", "Reference price (optional)")
                : t("單價 HKD", "Unit price HKD")
            }
            type="text"
            inputMode="decimal"
            value={editItem.price}
            onChange={(v) => {if(moneyInput(v))setEditItem({ ...editItem, price: v });}}
          />}
          {editItem.preset===14 && <Input
            data-feedback-target="description"
            data-return-anchor={makeItemReturnAnchor(editItem.id, "description")}
            error={feedbackTarget?.field==="description"?feedbackTarget.text:undefined}
            label={t(
              "項目說明（「其他」必填）",
              "Item description (required for Other)",
            )}
            type="textarea"
            value={editItem.description}
            onChange={(v) => setEditItem({ ...editItem, description: v })}
          />}
          {worker &&
            record.status === "needsInfo" &&
            unresolvedStructuredFeedback
              .filter((fb) => fb.itemId === editItem.id)
              .map((fb) => (
                <InlineReturnCallout
                  key={fb.id}
                  item={fb}
                  draft={resolutionDrafts[fb.id]}
                  highlighted={activeReturnFeedbackId === fb.id}
                  disabled={!editAllowed || busy}
                  lang={route.lang}
                  onChangeReply={handleWorkerReplyChange}
                  onToggleAddressed={handleWorkerToggleAddressed}
                />
              ))}
          <div className="ux-actions">
            <Btn primary onClick={saveItem}>
              {t("儲存並返回工作內容", "Save and return to work items")}
            </Btn>
            {record.items.some((i) => i.id === editItem.id) && (
              <Btn
                onClick={() => {
                  update({ items: record.items.filter((i) => i.id !== editItem.id) });
                  setModal("");
                }}
              >
                {t("移除此項目", "Remove item")}
              </Btn>
            )}
          </div>
        </Modal>
      )}
      {modal === "delete-drafts" && (
        <Modal confirmation title={t("確認移至回收站？", "Move selected drafts to the recycle bin?")}
          close={() => { if (!busy) setModal(""); }}>
          <p>{t(`已選取 ${draftIds.length} 份草稿，移動後可在回收站復原。`, `Selected drafts: ${draftIds.length}. You can restore them from the recycle bin.`)}</p>
          <div className="ux-actions confirm-actions">
            <Btn autoFocus disabled={busy} onClick={() => setModal("")}>{t("保留草稿", "Keep drafts")}</Btn>
            <Btn className="ux-btn danger-action" disabled={busy} onClick={deleteSelectedDrafts}>
              {busy ? t("處理中…", "Working…") : t("確認移至回收站", "Move to recycle bin")}
            </Btn>
          </div>
        </Modal>
      )}
      {modal==="withdraw-submission"&&<Modal title={t("撤回提交？","Withdraw submission?")} close={()=>setModal("")} closeLabel={t("取消","Cancel")}><p>{t("只可撤回尚未完成覆核的提交；資料會保留於草稿，修改後須重新提交。","Only submissions not yet reviewed can be withdrawn. Details remain in Drafts and must be resubmitted after editing.")}</p><Btn primary onClick={async()=>{try{await runAction(record,"withdraw");go("worker-drafts")}catch{setNotice(t("狀態已改變，請重新查看任務。","Status changed. Reopen the task."))}}}>{t("確認撤回","Confirm withdrawal")}</Btn></Modal>}
      {modal === "transfer" && record && (
        <Modal hideDismiss notice={notice} noticeImportant={noticeImportant} title={t("轉交工單","Transfer task")} close={()=>{if(!busy)setModal("")}} closeLabel={t("關閉","Close")}>
          <div className="transfer-sheet">
            <strong>{record.serviceNo || record.ref} · {record.address}</strong>
            <fieldset disabled={busy || otherOfficeHandler}>
              <legend className="l0-sr-only">{t("選擇接手人","Choose a reviewer")}</legend>
              {candidates(record).map(person=>
                <label key={person.code}>
                  <input type="radio" name="reviewer" value={person.code}
                    checked={transferCode===person.code} onChange={()=>setTransferCode(person.code)}/>
                  <strong>{person.name}</strong>
                  <span>{person.pending} {t("宗待覆核","to review")}</span>
                </label>)}
            </fieldset>
            <div className="ux-actions">
              <Btn disabled={busy} onClick={()=>setModal("")}>{t("取消","Cancel")}</Btn>
              <Btn primary disabled={busy || otherOfficeHandler || !candidates(record).some(p=>p.code===transferCode)}
                onClick={()=>void changeOfficeAssignment(record,transferCode)}>
                {busy?t("轉交中…","Transferring…"):t("確認轉交","Confirm transfer")}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {modal === "issue" && (
        <Modal
          notice={notice} noticeImportant={noticeImportant}
          title={t("簽發報價", "Issue quotation")}
          close={() => setModal("")}
          closeLabel={t("關閉", "Close")}
        >
          <p>
            {t(
              "簽發後會凍結目前內容。再次修改須修改已簽發報價，不會每次儲存便新增 Rev。",
              "Issuing freezes the current content. Later changes require a revision; ordinary draft saves do not create Rev numbers.",
            )}
          </p>
          <p>{money(total(record))}</p>
          <Btn primary onClick={issue}>
            {t("確認簽發", "Confirm issue")}
          </Btn>
        </Modal>
      )}
      {modal==="approval-history" && record && <Modal title={t("確認歷史溯源","Confirmation history")} close={()=>setModal("")} closeLabel={t("關閉","Close")}><p>{t("同一編號，只有內容改動後再次確認才增加版本；歷史價錢不相加。","Same reference. Reconfirmation adds a version only when content changes; historical prices are not summed.")}</p>{(record.approvalHistory||record.history).map((h,i)=><Btn key={i} onClick={()=>{setPreviewRev(h.snapshot);setModal("preview")}}>{record.ref} / Rev {h.rev} · {money(total(h.snapshot))} · {new Date(h.at).toLocaleString(route.lang)}</Btn>)}</Modal>}
      {modal === "history" && record && (
        <Modal
          notice={notice} noticeImportant={noticeImportant}
          title={t("已簽發版本", "Issued versions")}
          close={() => setModal("")}
          closeLabel={t("關閉", "Close")}
        >
          {record.history.map((h, i) => (
            <button
              className="ux-notification"
              key={i}
              onClick={() => {
                setPreviewRev(h.snapshot);
                setModal("preview");
              }}
            >
              <b>
                {record.ref} / {h.rev ? `Rev ${h.rev}` : t("原版", "Original")}
              </b>
              <span>{new Date(h.at).toLocaleString(route.lang)}</span>
              <span>{money(total(h.snapshot))} ›</span>
            </button>
          ))}
        </Modal>
      )}
      {modal === "preview" && record && (
        <Modal
          notice={notice} noticeImportant={noticeImportant}
          title={t("報價單預覽", "Quotation preview")}
          close={() => setModal("")}
          closeLabel={t("關閉", "Close")}
        >
          <p>{t("僅供核對內容；請在 02 INDEX 選取報價後生成正式列印版本。","Preview only. Generate the formal print version from 02 INDEX.")}</p>
          <QuotePreview record={previewRev || record} t={t} lang={route.lang} />
        </Modal>
      )}
      <SyncConflictDrawer
        open={conflictDrawerOpen}
        conflicts={offlineConflicts}
        isResolving={isResolvingConflict}
        error={conflictDrawerError}
        successMessage={conflictDrawerSuccess}
        onClose={() => setConflictDrawerOpen(false)}
        onResubmitConflict={(conflict, choices) =>
          void handleResubmitConflictV1(conflict, choices)
        }
        onDiscardLocalConflict={(conflict) =>
          void handleDiscardLocalConflictV1(conflict)
        }
        onRetry={() => void handleSyncOfflineQueuesV1()}
      />
      <NotificationCenterDrawer
        open={notifDrawerOpen}
        role={role}
        items={notificationsV1Query.data?.items ?? []}
        unreadCount={notificationUnreadCount}
        actionRequiredUnreadCount={notificationActionRequiredUnreadCount}
        isLoading={notificationsV1Query.isLoading}
        error={notificationsV1Query.error ?? null}
        isMarkingRead={markNotificationsReadV1Mutation.isPending}
        lang={route.lang}
        pushBannerProps={{
          isLoading: pushMetaLoading,
          isPending: managePushSubscriptionV1Mutation.isPending,
          subscribed: pushMeta.subscribed,
          dailyDigestEnabled: role === "worker" ? false : pushMeta.dailyDigestEnabled,
          iosAddToHomeScreenRequired: pushMeta.iosAddToHomeScreenRequired,
          error: pushBannerError,
          successMessage: pushBannerSuccess,
          onToggleSubscribe: () => void handleTogglePushSubscriptionV1(),
          onToggleDailyDigest: (next) => void handleToggleDailyDigestV1(next),
          onRetry: () => void loadPushSubscriptionStatusV1(),
        }}
        onClose={() => setNotifDrawerOpen(false)}
        onRetry={() => void notificationsV1Query.refetch()}
        onMarkAllRead={() => void handleMarkAllNotificationsReadV1()}
        onSelectNotification={handleSelectNotificationV1}
      />
    </div>
  );
}
function feedbackLabel(f, t) {
  return t(
    ...({
      date:["日期","Date"], customer:["客戶名稱","Customer name"], phone:["聯絡電話","Phone"], items:["工作項目","Work items"], startedAt:["開工時間","Commencement"], completedAt:["完工時間","Completion"],
      address: ["地址／單位", "Address / Unit"],
      model: ["工作項目型號", "Work item model"],
      qty: ["數量", "Quantity"],
      photo: ["現場相片", "Site photos"],
      notes: ["現場描述", "Site notes"],
    }[f] || [RETURNABLE_FIELD_LABELS[f]?.zh ?? f, RETURNABLE_FIELD_LABELS[f]?.en ?? f]),
  );
}
function PhotoList({record,t,remove,caption,renderPhotoOverlay,renderPhotoFooter}) {
 const [view,setView]=useState(null),[error,setError]=useState("");
 useEffect(()=>()=>{if(view?.url?.startsWith("blob:"))URL.revokeObjectURL(view.url)},[view]);
 const show=async p=>{try{const blob=await photoBlob(p);setView({...p,url:URL.createObjectURL(blob)});setError("");}catch{setError(t("原相片未能讀取，請重新加入。","Original photo unavailable. Add it again."));}};
 const discard=p=>{if(window.confirm(t("確定移除此相片？提交前可重新上載。","Remove this photo? You can upload it again before submission."))){remove(p.id);setView(null);}};
 return <><div className="ux-photos">{record.photos.map(p=><figure key={p.id} className="photo-return-host" data-return-anchor={makePhotoReturnAnchor(p.id)}>{renderPhotoOverlay?.(p)}<button className="photo-open" aria-label={t("查看相片 ","View photo ")+p.name} onClick={()=>show(p)}><PrivatePhoto photo={p}/></button><figcaption>{p.name}</figcaption>{caption?<Input label={t("相片說明（補充）","Photo caption (optional)")} value={p.caption||""} onChange={v=>caption(p.id,v)} type="textarea"/>:<p>{p.caption}</p>}{remove&&<Btn onClick={()=>discard(p)}>{t("移除相片","Remove photo")}</Btn>}{renderPhotoFooter?.(p)}</figure>)}</div>{!record.photos.length&&<p>{t("尚未附加相片。","No photos attached.")}</p>}{error&&<p role="alert">{error}</p>}{view&&<Modal title={t("查看相片","View photo")} close={()=>setView(null)} closeLabel={t("關閉","Close")}><img className="photo-full" src={view.url} alt={view.name}/><p>{view.caption}</p>{remove&&<Btn onClick={()=>discard(view)}>{t("移除此相片","Remove this photo")}</Btn>}</Modal>}</>;
}
function RemarkPicker({record,update,t,disabled}) {
 return <div><Input label={t("報價備註範本","Quotation remark template")} value={record.remarkTemplate||""} disabled={disabled} options={[["",t("選擇範本","Choose template")],...REMARK_TEMPLATES.map(v=>[v.id,t(v.name,v.en)]),["other",t("其他／自行編輯","Other / write your own")]]} onChange={v=>{
 const value=REMARK_TEMPLATES.find(x=>x.id===v);
 if(value && record.remark && !window.confirm(t("套用範本將取代目前報價備註，是否繼續？","Replace the current quotation remarks with this template?")))return;
 update({remarkTemplate:v,...(value?{remark:value.text}:{})});
 }}/><p>{t("範本沿用公司提供文字，請核對適用品牌、保養及額外收費，可在下方調整。","Templates retain the supplied company wording. Check brands, warranty and extras; edit below as needed.")}</p><Input label={t("報價備註（補充，列印於報價單）","Quotation remarks (optional, printed on quotation)")} type="textarea" disabled={disabled} value={record.remark} onChange={v=>update({remark:v})}/></div>;
}
async function downloadServicePhotoGroup(record) {
  const snapshot = record.serviceDocuments?.at(-1)?.snapshot
    || (await getCaseDetail(record.id)).serviceDocuments?.at(-1)?.snapshot;
  if (!snapshot) throw new Error("missing-service-snapshot");
  const group = assetGroup(snapshot) || "Photos";
  downloadBlob(await photoArchive(snapshot, group), group + ".zip");
}

function WorkerServiceOrder({record, t}) {
  const [downloading, setDownloading] = useState("");
  const [error, setError] = useState("");
  const confirmed = ["approved", "issued"].includes(record.status);
  async function download(kind) {
    setError("");
    setDownloading(kind);
    try {
      if (kind === "photos") {
        await downloadServicePhotoGroup(record);
        return;
      }
      const name = safeName(record.serviceNo || record.entryNo) + "_服務單.pdf";
      const target = await chooseSaveTarget(name);
      const {assetKey} = await generateCaseDocument(record.id, "confirmed-service", record.rev ?? 0);
      await saveBlob(await getAsset(assetKey), name, target);
    } catch (failure) {
      if (failure.name !== "AbortError") {
        setError(failure.status === 403
          ? t("工單狀態已更新，請重新查看任務。", "The task status has changed. Reopen the task.")
          : t("未能下載檔案，請重試。", "Could not download the file. Try again."));
      }
    } finally {
      setDownloading("");
    }
  }
  return (
    <section className="attachment-group">
      <h3>{t("維修服務單", "Maintenance service order")}</h3>
      {confirmed ? (
        <Btn primary disabled={Boolean(downloading)} onClick={() => void download("pdf")}>
          {downloading === "pdf" ? t("準備服務單…","Preparing PDF…") : t("下載服務單 PDF","Download service order PDF")}
        </Btn>
      ) : <p>{t("維修部正式確認後，即可在這裡下載服務單 PDF。","Download the service order PDF here after the office confirms the task.")}</p>}
      {record.serviceDocuments?.length>0 && record.photos?.length>0 && (
        <Btn disabled={Boolean(downloading)} onClick={() => void download("photos")}>
          {downloading === "photos" ? t("準備相片…","Preparing photos…") : t("下載相片組 ZIP","Download photo group ZIP")}
        </Btn>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function AttachmentDownloads({record:r,t}) {
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[show,setShow]=useState(false),[ready,setReady]=useState(null);
  const docs=r.serviceDocuments||[];
  const dl=async(name,kind,revision)=>{
    setBusy(true);setError("");
    try {
      const target=await chooseSaveTarget(name);
      const actual=(await generateCaseDocument(r.id,kind,revision)).assetKey;
      const blob=await getAsset(actual);await saveBlob(blob,name,target);
      setReady({blob,name});
    } catch(error) { if(error.name==="AbortError")return;setError(t("未能下載附件，請檢查權限及網絡後重試。","Could not download the attachment. Check access and connection, then retry.")); }
    finally { setBusy(false); }
  };
  const zipPhotos=async()=>{
    setBusy(true);setError("");
    try {
      await downloadServicePhotoGroup(r);
    }
    catch { setError(t("相片組下載失敗，請重試。","Photo group download failed. Retry.")); }
    finally { setBusy(false); }
  };
  return <section className="attachment-group"><OperationFeedback busy={busy} message={error||(ready?t("文件已完成儲存／交由瀏覽器下載。","File saved / handed to browser downloads."):"")} important={!!error} t={t}/><h3>{t("服務單及相片組","Service order and photo group")}</h3><p>{r.photoGroup||assetGroup(r)} · {r.photos.length} {t("張相片","photos")}</p>
  {docs.length?<><Btn disabled={busy} onClick={()=>dl(safeName(r.serviceNo)+"_服務單.pdf","service",docs.at(-1).rev)}>{t("下載服務單 PDF","Download service order PDF")}</Btn>{(docs.at(-1).snapshot?.photos?.length || r.photos.length)>0&&<Btn disabled={busy} onClick={zipPhotos}>{t("下載相片組 ZIP","Download photo group ZIP")}</Btn>}<Btn onClick={()=>setShow(!show)}>{t("查看已提交服務單","View submitted service order")}</Btn>{show&&<PdfPreview record={r} kind="service" revision={docs.at(-1).rev} t={t}/>}
  {docs.length>1&&<details><summary>{t("歷次提交附件","Previous submission attachments")} ({docs.length})</summary>{docs.map((d,n)=><Btn key={n} onClick={()=>dl(safeName(r.serviceNo)+"_"+n+".pdf","service",d.rev)}>{t("提交","Submission")} {n+1}</Btn>)}</details>}</>:<p>{t("首次提交時自動建立；維修部自建任務毋須服務單附件。","Created on first field submission. Office-created tasks do not require a service-order attachment.")}</p>}
  {(r.invoiceHistory||[]).length>0&&<details><summary>{t("已生成發票","Generated invoices")} ({r.invoiceHistory.length})</summary>{r.invoiceHistory.map((h,n)=><Btn key={n} onClick={()=>dl(safeName(r.invoiceRef)+"_Rev"+h.rev+".pdf","invoice",h.rev)}>{r.invoiceRef} / Rev {h.rev} · {t("對應報價版本","Quote revision")} {h.quoteRev}</Btn>)}</details>}
 {ready&&<div className="ux-callout"><p>{t("文件已準備完成。","File ready.")}</p><Btn disabled={busy} primary onClick={async()=>{setBusy(true);try{await saveBlob(ready.blob,ready.name,await chooseSaveTarget(ready.name));setReady(null);}catch(e){if(e.name!=="AbortError")setError(t("儲存失敗，請重試。","Save failed. Retry."),true);}finally{setBusy(false);}}}>{t("選擇位置並儲存","Choose location and save")}</Btn></div>}{error&&<p role="alert">{error}</p>}</section>;
}
function IndexSheet({
  sheet,
  db,
  rows,
  t,
  lang,
  open,
  commit,
  onCreate,
  onDirty,
}) {
  if (sheet === 1) return <SampleGuide db={db} t={t} />;
  if (sheet === 2)
    return <LedgerView db={db} commit={commit} t={t} onDirty={onDirty} />;
  if (sheet === 3)
    return (
      <ProjectsView
        db={db}
        commit={commit}
        t={t}
        onCreate={onCreate}
        onDirty={onDirty}
      />
    );
  if (sheet === 4) return <SummaryView db={db} t={t} open={open} />;
  if (sheet === 0) {
    const data = currentQuotes(rows).flatMap(({ record: r, quote }, n) =>
      toIndexRows({ ...quote, ledger: r.ledger }, lang, n + 1).map((v) => ({
        r,
        v,
      })),
    );
    return (
      <>
        <p className="ux-sheet-note">
          {t(
            "A–AA：案件欄位；AB–AG：原檔摘要／日期區，並非逐行必填。只顯示已確認內容；未確認或待修改內容請返回任務。",
            "A–AA: record fields. AB–AG: original summary/date area, not per-record inputs. Confirmed details only; pending work remains in Inbox.",
          )}{" "}
          {data.length} {t("行", "rows")}
        </p>
        <div
          className="ux-grid-scroll ux-index"
          tabIndex="0"
          aria-label={t("INDEX 全部三十三欄", "All 33 INDEX columns")}
        >
          <table className="ux-grid">
            <thead>
              <tr>
                {HEADERS.map((h, i) => (
                  <th key={i}>
                    <small>
                      {i < 26
                        ? String.fromCharCode(65 + i)
                        : "A" + String.fromCharCode(65 + i - 26)}
                    </small>
                    {i === 32
                      ? today()
                      : i === 30
                        ? "—"
                        : h === "負責人"
                          ? t(h, "Person in charge")
                          : h === "舊QUO / INV."
                            ? t(h, "Previous QUO / INV.")
                            : h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map(({ r, v }, n) => (
                <tr key={r.id + "-" + n}>
                  {v.map((c, i) => (
                    <td key={i}>
                      {i === 2 ? (
                        <button className="ux-link" onClick={() => open(r)}>
                          {c}
                        </button>
                      ) : (
                        String(c ?? "")
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!data.length && (
            <p className="ux-empty">
              {t(
                "沒有符合條件的已確認內容。",
                "No matching confirmed details.",
              )}
            </p>
          )}
        </div>
      </>
    );
  }
  return null;
}
function LegacyQuotePreview({ record: r, t, lang, type="quotation" }) {
  const invoice=type==="invoice";
  return (
    <article className="ux-print">
      <header>
        <span className="brand-logo print"><img src="/brand-logo.png" alt="Chit Tat Electrical Engineering Ltd." /></span>
      </header>
      <div className="ux-quote-meta">
        <div>
          <p>To: {r.customer}</p>
          <p>Attn.: {r.contact || "—"}</p>
          <p>
            Project:{" "}
            {[r.address, r.tower, r.floor, r.flat].filter(Boolean).join(" ")}
          </p>
        </div>
        <div>
          <p>
            {invoice?"Invoice No.: ":"QUO Ref. No.: "}{(invoice?(r.invoiceRef||r.ref?.replace("-Q-","-I-")):r.ref) || t("草稿，尚未編號", "Draft — unassigned")}
            {(invoice?r.invoiceRev:r.rev)>0 && ` / Rev ${invoice?r.invoiceRev:r.rev}`}
          </p>
          <p>{invoice?"QUO No.: "+r.ref+" / Rev "+(r.rev||0):"From: "+(r.lastConfirmedByName||t("維修部","Maintenance office"))}</p>
          {invoice&&<p>Project Code.: {r.projectCode||"—"}</p>}
          <p>Date: {invoice?(r.invoiceDate||today()):r.date}</p>
        </div>
      </div>
      <h2 className="ux-quotation">{invoice?"INVOICE 發票":"Quotation 報價單"}</h2>
      <table>
        <thead>
          <tr>
            {["Item", "Description", "Quantity", "Unit Price", "Amount"].map(
              (h) => (
                <th key={h}>{h}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {r.items.map((i, n) => (
            <tr key={i.id}>
              <td>{n + 1}</td>
              <td>
                {itemName(i, lang)}
                <br />
                {i.model} · {i.brand||r.brand||'—'}
              </td>
              <td>{i.qty} no.</td>
              <td>{money(i.price)}</td>
              <td>{money(Number(i.qty) * Number(i.price))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <CommercialTotals record={r} money={money}/>
      {!invoice&&<><h3>Remark</h3>
      <p className="ux-prewrap">
        {r.remark ||
          t(
            "報價有效期為發出日期起三十天。其他正式條款須由公司確認。",
            "Quotation valid for 30 days from issue. Other formal terms require company confirmation.",
          )}
      </p>
      </>}
      <h3>{t("付款方式", "Payment details")}</h3>
      <p>{r.paymentTerms}</p>
      <p>
        {t(
          "付款資料按公司設定顯示於正式 PDF。",
          "Payment details appear in the formal PDF when configured by the company.",
        )}
      </p>
      <div className="ux-signatures">
        <p>
          For and on behalf of
          <br />
          CHIT TAT ELECTRICAL ENG. LTD.
          <br />
          <br />
          ________________________
        </p>
        {!invoice&&<p>
          Confirmed and Accepted by
          <br />
          <br />
          <br />
          ________________________
          <br />
          Authorized Signature
        </p>}
      </div>
    </article>
  );
}

function QuotePreview({record,t,type="quotation"}) {return <PdfPreview record={record} kind={type} revision={record.ref ? record.rev||0 : undefined} t={t}/>;}
