import React, { useMemo, useState } from "react";
import { useDrawerFocus } from "../useDrawerFocus";
import type { CaseStatus, FieldKey } from "../../api/v1/types";
import type { SyncConflictRecord } from "./offlineDb";
import type { ConflictFieldChoice } from "./syncOrchestrator";
import type { OfflineSyncErrorInfo } from "./OfflineSyncBar";

export const CONFLICT_FIELD_LABELS: Partial<Record<FieldKey, string>> = {
  date: "服務日期",
  address: "大廈／地點",
  tower: "座數",
  floor: "樓層",
  flat: "單位",
  customerType: "客戶類型",
  customer: "客戶／管理處",
  contact: "聯絡人",
  occupant: "住戶／使用人",
  phone: "聯絡電話",
  brand: "設備品牌",
  material: "更換材料",
  notes: "現場備註",
  startedAt: "開工時間",
  completedAt: "完工時間",
  serviceRemark1: "服務備註 1",
  serviceRemark2: "服務備註 2",
  serviceRemark3: "服務備註 3",
  items: "工作明細",
  photos: "現場相片",
  remark: "報價備註",
  paymentTerms: "付款條款",
};

const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  editing: "草稿填寫中",
  submitted: "已提交待覆核",
  needsInfo: "待補充資料",
  draft: "維修部草稿",
  revision: "修訂中",
  approved: "已確認",
  issued: "已簽發單據",
};

export interface SyncConflictDrawerProps {
  open: boolean;
  conflicts: SyncConflictRecord[];
  isResolving?: boolean;
  error?: OfflineSyncErrorInfo | null;
  successMessage?: string | null;
  onClose: () => void;
  onResubmitConflict: (
    conflict: SyncConflictRecord,
    choices: Record<string, ConflictFieldChoice>,
  ) => void;
  onDiscardLocalConflict: (conflict: SyncConflictRecord) => void;
  onRetry?: () => void;
}

export type ConflictDrawerUiState = "loading" | "error" | "success" | "empty";

export function resolveConflictDrawerState(
  props: Pick<
    SyncConflictDrawerProps,
    "isResolving" | "error" | "successMessage" | "conflicts"
  >,
): ConflictDrawerUiState {
  if (props.isResolving) return "loading";
  if (props.error) return "error";
  if (props.conflicts.length === 0) {
    return props.successMessage ? "success" : "empty";
  }
  return "success";
}

export function SyncConflictDrawer(props: SyncConflictDrawerProps) {
  const {
    open,
    conflicts,
    isResolving = false,
    error = null,
    successMessage = null,
    onClose,
    onResubmitConflict,
    onDiscardLocalConflict,
    onRetry,
  } = props;

  const [selectedIndex, setSelectedIndex] = useState(0);
  const drawer = useDrawerFocus(open, onClose);
  const [choicesByOp, setChoicesByOp] = useState<
    Record<string, Record<string, ConflictFieldChoice>>
  >({});

  const activeConflict = conflicts[selectedIndex] ?? conflicts[0] ?? null;

  const activeChoices = useMemo(() => {
    if (!activeConflict) return {};
    const saved = choicesByOp[activeConflict.operationId] ?? {};
    const merged: Record<string, ConflictFieldChoice> = {};
    for (const field of activeConflict.conflictDetail.conflictingFields) {
      const key = `${field.fieldKey}:${field.itemId ?? ""}`;
      merged[key] = saved[key] ?? "keepLocal";
    }
    return merged;
  }, [activeConflict, choicesByOp]);

  if (!open) return null;

  const uiState = resolveConflictDrawerState(props);

  const handleFieldChoice = (
    operationId: string,
    fieldCompositeKey: string,
    choice: ConflictFieldChoice,
  ) => {
    setChoicesByOp((prev) => ({
      ...prev,
      [operationId]: {
        ...(prev[operationId] ?? {}),
        [fieldCompositeKey]: choice,
      },
    }));
  };

  return (
    <div
      className="v1-conflict-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="離線同步版本衝突核對"
      data-testid="sync-conflict-drawer"
      data-ui-state={uiState}
    >
      <section className="v1-conflict-drawer-panel" ref={drawer} tabIndex={-1}>
        <header className="v1-conflict-drawer-header">
          <div>
            <h3>離線同步版本衝突核對</h3>
            <p className="v1-conflict-drawer-subtitle">
              系統嚴禁靜默覆蓋他人修改，請逐欄核對本地離線值與伺服器最新值後裁決。
            </p>
          </div>
          <button
            type="button"
            className="v1-conflict-close-btn"
            onClick={onClose}
            aria-label="關閉衝突抽屉"
          >
            關閉
          </button>
        </header>

        {uiState === "loading" && (
          <div
            className="v1-conflict-state-box loading"
            data-testid="conflict-drawer-loading"
          >
            正在基於最新伺服器版本重新提交裁決結果…
          </div>
        )}

        {uiState === "error" && error && (
          <div
            className="v1-conflict-state-box error"
            role="alert"
            data-testid="conflict-drawer-error"
          >
            <strong className="v1-sync-error-code">{error.errorCode}</strong>
            <span>{error.message}</span>
            {onRetry && (
              <button
                type="button"
                className="v1-sync-retry-btn"
                data-testid="conflict-drawer-retry-btn"
                onClick={onRetry}
              >
                重試提交
              </button>
            )}
          </div>
        )}

        {successMessage && (
          <div
            className="v1-conflict-state-box success"
            data-testid="conflict-drawer-success"
          >
            {successMessage}
          </div>
        )}

        {uiState === "empty" && (
          <div
            className="v1-conflict-state-box empty"
            data-testid="conflict-drawer-empty"
          >
            目前沒有待處理的版本衝突。
          </div>
        )}

        {activeConflict && (
          <div className="v1-conflict-body" data-testid="conflict-drawer-content">
            {conflicts.length > 1 && (
              <div className="v1-conflict-tabs">
                {conflicts.map((item, idx) => (
                  <button
                    key={item.operationId}
                    type="button"
                    className={`v1-conflict-tab ${item.operationId === activeConflict.operationId ? "active" : ""}`}
                    onClick={() => setSelectedIndex(idx)}
                  >
                    {item.serviceNo || item.caseId.slice(0, 8)}
                  </button>
                ))}
              </div>
            )}

            <dl className="v1-conflict-meta">
              <div>
                <dt>服務單編號</dt>
                <dd data-testid="conflict-service-no">
                  {activeConflict.serviceNo || activeConflict.caseId}
                </dd>
              </div>
              <div>
                <dt>伺服器最新版本</dt>
                <dd data-testid="conflict-server-version">
                  v{activeConflict.conflictDetail.currentServerVersion}
                </dd>
              </div>
              <div>
                <dt>目前狀態</dt>
                <dd data-testid="conflict-server-status">
                  {CASE_STATUS_LABELS[activeConflict.conflictDetail.currentStatus] ??
                    activeConflict.conflictDetail.currentStatus}
                </dd>
              </div>
              <div>
                <dt>最後更新人員</dt>
                <dd data-testid="conflict-last-editor">
                  {activeConflict.conflictDetail.lastEditedByName || "維修部人員"}
                </dd>
              </div>
              <div>
                <dt>更新時間</dt>
                <dd data-testid="conflict-updated-at">
                  {activeConflict.conflictDetail.updatedAt}
                </dd>
              </div>
            </dl>

            {activeConflict.errorMessage && (
              <p className="v1-conflict-reason">{activeConflict.errorMessage}</p>
            )}

            <div className="v1-conflict-table-wrap">
              <table className="v1-conflict-table">
                <thead>
                  <tr>
                    <th>衝突欄位</th>
                    <th>本地離線值</th>
                    <th>伺服器最新值</th>
                    <th>保留方案</th>
                  </tr>
                </thead>
                <tbody>
                  {activeConflict.conflictDetail.conflictingFields.map((field) => {
                    const key = `${field.fieldKey}:${field.itemId ?? ""}`;
                    const choice = activeChoices[key] ?? "keepLocal";
                    const label =
                      CONFLICT_FIELD_LABELS[field.fieldKey] ?? field.fieldKey;
                    const radioName = `conflict-choice-${activeConflict.operationId}-${key}`;
                    return (
                      <tr key={key} data-testid={`conflict-row-${field.fieldKey}`}>
                        <td className="v1-conflict-field-name">
                          <strong>{label}</strong>
                          {field.itemId && <small>項目 #{field.itemId}</small>}
                        </td>
                        <td className="v1-conflict-client-val">
                          {field.clientValue || "（空白）"}
                        </td>
                        <td className="v1-conflict-server-val">
                          {field.serverValue || "（空白）"}
                        </td>
                        <td className="v1-conflict-choice-cell">
                          <label className="v1-conflict-radio">
                            <input
                              type="radio"
                              name={radioName}
                              value="keepLocal"
                              checked={choice === "keepLocal"}
                              onChange={() =>
                                handleFieldChoice(
                                  activeConflict.operationId,
                                  key,
                                  "keepLocal",
                                )
                              }
                            />
                            <span>保留本地值</span>
                          </label>
                          <label className="v1-conflict-radio">
                            <input
                              type="radio"
                              name={radioName}
                              value="keepServer"
                              checked={choice === "keepServer"}
                              onChange={() =>
                                handleFieldChoice(
                                  activeConflict.operationId,
                                  key,
                                  "keepServer",
                                )
                              }
                            />
                            <span>採用伺服器值</span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <footer className="v1-conflict-actions">
              <button
                type="button"
                className="v1-conflict-resubmit-btn"
                data-testid="conflict-resubmit-btn"
                disabled={isResolving}
                onClick={() => onResubmitConflict(activeConflict, activeChoices)}
              >
                {`依所選方案基於最新 v${activeConflict.conflictDetail.currentServerVersion} 重新提交`}
              </button>
              <button
                type="button"
                className="v1-conflict-discard-btn"
                data-testid="conflict-discard-btn"
                disabled={isResolving}
                onClick={() => onDiscardLocalConflict(activeConflict)}
              >
                放棄本地修改並採用伺服器版本
              </button>
            </footer>
          </div>
        )}
      </section>
    </div>
  );
}
