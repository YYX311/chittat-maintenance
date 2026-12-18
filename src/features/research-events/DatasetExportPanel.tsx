"use client";

import React, { useState, useMemo } from "react";
import { getFieldDisplayLabel } from "../in-place-correction/permissionMatrix";
import { workflowExamples } from "./workflowExamples";
import {
  ApiV1Error,
  exportResearchDatasetV1,
  type V1Transport,
} from "../../api/v1/client";
import type {
  DatasetDatasheetV1,
  DatasetExportQueryV1,
  ResearchDatasetExportV1Response,
  ResearchDatasetKind,
} from "../../api/v1/types";

const readable: Record<string,string> = {
  "case.created":"建立工單","case.submitted":"提交","case.returned":"退回","case.confirmed":"確認","document.generated":"生成文件",
  return:"退回",confirm:"確認",interpretation:"理解偏差",missing:"缺漏",coordination:"協調",other:"其他",
  inferredFromPhoto:"根據相片補齊",typoCleanup:"文字格式",customerMasterAligned:"核對客戶資料",
  unitQuantityNormalized:"統一數量單位",wordingRefined:"調整用詞",
};
function describeInput(input:Record<string,unknown>){
  if(input.previous) return readable[String(input.previous)] ?? String(input.previous);
  if(input.fieldKey) return getFieldDisplayLabel(String(input.fieldKey))+" · "+(readable[String(input.reasonCode)] ?? input.reasonCode);
  return "第 "+input.submissionRound+" 次提交 · "+(input.isLateShift?"下午四時後":"下午四時前")+" · 操作 "+input.fillActiveMinutes+" 分鐘";
}

export const DATASET_KIND_OPTIONS: ReadonlyArray<{
  value: ResearchDatasetKind;
  label: string;
  description: string;
}> = [
  {
    value: "ocel2",
    label: "預測下一步",
    description:
      "輸入同一工單的上一個業務動作，預測下一個不同的動作。可測試何時提示跟進。",
  },
  {
    value: "correctionTriples",
    label: "分類修正原因",
    description:
      "用被改的欄位和修正原因，學習人手核對過的問題類別。可找出表格要改善的地方。",
  },
  {
    value: "episodes",
    label: "提交前防錯",
    description:
      "用提交輪次、時段和操作分鐘，對照該輪覆核結果。待覆核、撤回及缺少新版計時的回合不作訓練。",
  },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateExportRange(
  from: string,
  to: string,
): { valid: true; days: number } | { valid: false; message: string } {
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to)) {
    return { valid: false, message: "請選擇 1 至 366 日的有效匯出期間。" };
  }
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    return { valid: false, message: "請選擇 1 至 366 日的有效匯出期間。" };
  }
  const days = Math.floor((toMs - fromMs) / 86_400_000) + 1;
  if (days < 1 || days > 366) {
    return { valid: false, message: "請選擇 1 至 366 日的有效匯出期間。" };
  }
  return { valid: true, days };
}

export function formatDatasheetMarkdown(datasheet: DatasetDatasheetV1): string {
  const lines = [
    `# Dataset Datasheet — ${datasheet.datasetKind}`,
    "",
    `- **Dataset Kind**: \`${datasheet.datasetKind}\``,
    `- **Schema Version**: \`${datasheet.schemaVersion}\``,
    `- **Generated At**: ${datasheet.generatedAt}`,
    `- **Date Range**: ${datasheet.rangeFrom} to ${datasheet.rangeTo}`,
    `- **Exclude Test Records**: ${datasheet.excludeTest ? "Yes" : "No"}`,
    `- **Record Count**: ${datasheet.recordCount}`,
    `- **Pseudonymization Method**: ${datasheet.pseudonymizationMethod}`,
    `- **Double-Coded Count**: ${datasheet.doubleCodedCount}`,
    `- **Cohen's Kappa**: ${
      datasheet.cohensKappa === null ? "N/A" : datasheet.cohensKappa.toFixed(4)
    }`,
    "",
    "## Excluded Personal Fields",
    ...datasheet.excludedPersonalFields.map((field) => `- \`${field}\``),
    "",
    "## Known Limitations",
    ...datasheet.knownLimitations.map((item) => `- ${item}`),
    "",
  ];
  return lines.join("\n");
}

function triggerFileDownload(
  fileName: string,
  content: string,
  mimeType: string,
): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export interface DatasetExportPanelProps {
  embedded?:boolean;
  periodId?:string;
  defaultFrom?: string;
  defaultTo?: string;
  defaultDatasetKind?: ResearchDatasetKind;
  defaultExcludeTest?: "0" | "1";
  initialResult?: ResearchDatasetExportV1Response | null;
  isLoading?: boolean;
  error?: { errorCode?: string; message: string } | ApiV1Error | null;
  onExport?: (
    query: DatasetExportQueryV1,
  ) => Promise<ResearchDatasetExportV1Response>;
  transport?: V1Transport;
}

export function DatasetExportPanel({
  embedded=false,
  periodId,
  defaultFrom = "2026-10-29",
  defaultTo = "2026-11-27",
  defaultDatasetKind = "correctionTriples",
  defaultExcludeTest = "1",
  initialResult = null,
  isLoading: externalLoading = false,
  error: externalError = null,
  onExport,
  transport,
}: DatasetExportPanelProps) {
  const [datasetKind, setDatasetKind] =
    useState<ResearchDatasetKind>(defaultDatasetKind);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [excludeTest, setExcludeTest] = useState<"0" | "1">(defaultExcludeTest);
  const [result, setResult] = useState<ResearchDatasetExportV1Response | null>(
    initialResult,
  );
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<{
    errorCode?: string;
    message: string;
  } | null>(null);

  const examples = useMemo(()=>result ? workflowExamples(result) : [],[result]);
  const isBusy = externalLoading || loading;
  const activeError = externalError ?? localError;

  const uiState: "loading" | "empty" | "error" | "success" = isBusy
    ? "loading"
    : activeError
      ? "error"
      : result === null || result.datasheet.recordCount === 0
        ? "empty"
        : "success";

  async function runExport() {
    const check = validateExportRange(from, to);
    if (!check.valid) {
      setLocalError({
        errorCode: "INVALID_EXPORT_RANGE",
        message: check.message,
      });
      return;
    }

    setLoading(true);
    setLocalError(null);
    const query: DatasetExportQueryV1 = {
      datasetKind,
      ...(periodId && {periodId}),
      from,
      to,
      excludeTest,
    };
    try {
      const data = onExport
        ? await onExport(query)
        : await exportResearchDatasetV1(query, { transport });
      setResult(data);
    } catch (err) {
      if (err instanceof ApiV1Error) {
        setLocalError({ errorCode: err.errorCode, message: err.message });
      } else {
        setLocalError({
          errorCode: "DATASET_EXPORT_FAILED",
          message:
            err instanceof Error ? err.message : "匯出研究數據集失敗，請重試。",
        });
      }
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadDatasetJson() {
    if (!result) return;
    const baseName = `${result.datasheet.datasetKind}-${result.datasheet.rangeFrom}_${result.datasheet.rangeTo}`;
    triggerFileDownload(
      `${baseName}.json`,
      JSON.stringify(result, null, 2),
      "application/json;charset=utf-8",
    );
  }

  function handleDownloadDatasheetMarkdown() {
    if (!result) return;
    const baseName = `${result.datasheet.datasetKind}-${result.datasheet.rangeFrom}_${result.datasheet.rangeTo}-datasheet`;
    triggerFileDownload(
      `${baseName}.md`,
      formatDatasheetMarkdown(result.datasheet),
      "text/markdown;charset=utf-8",
    );
  }

  function handleDownloadDatasheetJson() {
    if (!result) return;
    const baseName = `${result.datasheet.datasetKind}-${result.datasheet.rangeFrom}_${result.datasheet.rangeTo}-datasheet`;
    triggerFileDownload(
      `${baseName}.json`,
      JSON.stringify(result.datasheet, null, 2),
      "application/json;charset=utf-8",
    );
  }

  return (
    <section
      className="re-panel"
      data-testid="dataset-export-panel"
      data-ui-state={uiState}
    >
      <div className="re-panel-head">
        <div>
          <h2>想讓 AI 學會甚麼？</h2>
          <p>選擇工作場景，預覽可用樣本。資料只供匯出，不會自動訓練或處理工單。</p>
        </div>
      </div>
      <div className="re-scenarios" role="group" aria-label="訓練場景">
        {DATASET_KIND_OPTIONS.map(opt=><button type="button" key={opt.value} disabled={isBusy}
          aria-pressed={opt.value===datasetKind}
          onClick={()=>{if(opt.value!==datasetKind){setDatasetKind(opt.value);setResult(null);setLocalError(null);}}}>
          <strong>{opt.label}</strong><span>{opt.description}</span>
        </button>)}
      </div>
      {!embedded && <div className="re-form-grid">
        <label className="re-field">
          <span>開始日期</span>
          <input
            type="date"
            aria-label="開始日期"
            value={from}
            onChange={(e) => {setResult(null);setFrom(e.target.value);}}
          />
        </label>

        <label className="re-field">
          <span>結束日期</span>
          <input
            type="date"
            aria-label="結束日期"
            value={to}
            onChange={(e) => {setResult(null);setTo(e.target.value);}}
          />
        </label>

        <label className="re-field">
          <span>排除測試資料</span>
          <select
            aria-label="排除測試資料"
            value={excludeTest}
            onChange={(e) => {setResult(null);setExcludeTest(e.target.value as "0" | "1");}}
          >
            <option value="1">排除測試資料 (1)</option>
            <option value="0">包含測試資料 (0)</option>
          </select>
        </label>
      </div>}

      <div className="re-actions" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="re-btn-primary"
          disabled={isBusy}
          onClick={() => void runExport()}
        >
          {isBusy ? "正在生成脫敏數據包…" : "生成並預覽數據包"}
        </button>
      </div>

      {uiState === "loading" && (
        <div
          className="re-state-box re-state-loading"
          role="status"
          style={{ marginTop: 14 }}
        >
          正在整理資料並移除識別欄位…
        </div>
      )}

      {uiState === "error" && activeError && (
        <div
          className="re-state-box re-state-error"
          role="alert"
          style={{ marginTop: 14 }}
        >
          <div>
            <strong>{activeError.errorCode ?? "EXPORT_ERROR"}</strong>：
            {activeError.message}
          </div>
          <div className="re-actions">
            <button
              type="button"
              className="re-btn-secondary"
              onClick={() => void runExport()}
            >
              重試匯出
            </button>
          </div>
        </div>
      )}

      {uiState==="empty" && result && <p role="status">所選期間沒有這類記錄，請更改日期或場景。</p>}

      {uiState === "success" && result && (
        <div className="re-datasheet-card" data-testid="export-datasheet-card">
          <div className="re-ready">
            <strong>可用訓練樣本 · {examples.length} 筆</strong>
            {examples.length>0 ? <>
              <p>預覽前 3 筆。按工單代號 group 分開訓練與測試，避免同一宗出現在兩邊。</p>
              {examples.slice(0,3).map((row,i)=><div className="re-example" key={i}>
                <span>{describeInput(row.input)}</span><b>→ {readable[row.target] ?? row.target}</b>
              </div>)}
              <button type="button" className="re-btn-primary" onClick={()=>
                triggerFileDownload(datasetKind+"-"+from+"-"+to+".jsonl", examples.map(e=>JSON.stringify(e)).join("\n")+"\n","application/x-ndjson")
              }>下載訓練樣本 JSONL</button>
            </> : <p>{!result.datasheet.excludeTest?"勾選排除測試記錄後才可匯出訓練樣本。":"沒有可配對的輸入與結果。下方仍可下載原始研究資料包。"}</p>}
          </div>
          <div className="re-panel-head" style={{ marginBottom: 0 }}>
            <div>
              <strong>
                研究資料包 · {result.datasheet.datasetKind} (v
                {result.datasheet.schemaVersion})
              </strong>
              <p>
                期間：{result.datasheet.rangeFrom} 至 {result.datasheet.rangeTo} ·
                化名方式：{result.datasheet.pseudonymizationMethod}
              </p>
            </div>
            <div className="re-actions">
              <button
                type="button"
                className="re-btn-primary"
                onClick={handleDownloadDatasetJson}
              >
                下載 JSON 數據包
              </button>
              <button
                type="button"
                className="re-btn-secondary"
                onClick={handleDownloadDatasheetMarkdown}
              >
                下載 Markdown Datasheet
              </button>
              <button
                type="button"
                className="re-btn-secondary"
                onClick={handleDownloadDatasheetJson}
              >
                下載 JSON Datasheet
              </button>
            </div>
          </div>

          <div className="re-datasheet-grid">
            <div>
              記錄數：
              <strong data-testid="export-record-count">
                {result.datasheet.recordCount}
              </strong>
            </div>
            <div>
              全期核對量：<strong>{result.datasheet.doubleCodedCount}</strong>
            </div>
            <div>
              Cohen&apos;s κ：
              <strong>
                {result.datasheet.cohensKappa === null
                  ? "—"
                  : result.datasheet.cohensKappa.toFixed(4)}
              </strong>
            </div>
            <div>
              排除測試：
              <strong>{result.datasheet.excludeTest ? "是" : "否"}</strong>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>
              已剔除之個人識別欄位 ({result.datasheet.excludedPersonalFields.length})：
            </div>
            <div className="re-tag-list">
              {result.datasheet.excludedPersonalFields.map((field) => (
                <span key={field} className="re-tag">
                  {field}
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>
              已知限制與使用說明：
            </div>
            <ul className="re-limitations">
              {result.datasheet.knownLimitations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
