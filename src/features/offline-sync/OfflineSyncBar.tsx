import React from "react";

export interface OfflineSyncErrorInfo {
  errorCode: string;
  message: string;
}

export interface OfflineSyncBarProps {
  isOnline: boolean;
  isSyncing: boolean;
  pendingOutboxCount: number;
  pendingPhotoCount: number;
  conflictCount: number;
  error?: OfflineSyncErrorInfo | null;
  successMessage?: string | null;
  compact?: boolean;
  onSyncNow: () => void;
  onOpenConflicts?: () => void;
  onDismissMessage?: () => void;
}

export type OfflineSyncUiState = "loading" | "error" | "success" | "empty";

export function resolveOfflineSyncBarState(
  props: Pick<
    OfflineSyncBarProps,
    "isSyncing" | "error" | "successMessage" | "pendingOutboxCount" | "pendingPhotoCount" | "conflictCount"
  >,
): OfflineSyncUiState {
  if (props.isSyncing) return "loading";
  if (props.error) return "error";
  if (props.successMessage) return "success";
  if (
    props.pendingOutboxCount === 0 &&
    props.pendingPhotoCount === 0 &&
    props.conflictCount === 0
  ) {
    return "empty";
  }
  return "success";
}

export function OfflineSyncBar(props: OfflineSyncBarProps) {
  const {
    isOnline,
    isSyncing,
    pendingOutboxCount,
    pendingPhotoCount,
    conflictCount,
    error = null,
    successMessage = null,
    compact = false,
    onSyncNow,
    onOpenConflicts,
    onDismissMessage,
  } = props;

  const uiState = resolveOfflineSyncBarState(props);
  const totalPending = pendingOutboxCount + pendingPhotoCount;
  const isIdleCompact =
    compact &&
    isOnline &&
    !isSyncing &&
    !error &&
    !successMessage &&
    totalPending === 0 &&
    conflictCount === 0;

  return (
    <section
      className={[
        "v1-offline-sync-bar",
        `state-${uiState}`,
        isOnline ? "is-online" : "is-offline",
        compact ? "is-compact" : "",
        isIdleCompact ? "is-idle-compact" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="offline-sync-bar"
      data-ui-state={uiState}
      aria-live="polite"
    >
      <div className="v1-offline-sync-main">
        <span
          className={`v1-net-pill ${isOnline ? "online" : "offline"}`}
          data-testid="offline-network-status"
          title={
            isOnline
              ? `在線 · 待同步操作 ${pendingOutboxCount} · 待上傳相片 ${pendingPhotoCount}`
              : `離線模式 · 待同步操作 ${pendingOutboxCount} · 待上傳相片 ${pendingPhotoCount}`
          }
        >
          <span
            className={`v1-net-dot ${isOnline ? "online" : "offline"}${isSyncing ? " syncing" : ""}`}
            aria-hidden="true"
          />
          <span>{isOnline ? "在線" : "離線模式"}</span>
          {compact && totalPending > 0 && (
            <span className="v1-net-count-badge">{totalPending}</span>
          )}
        </span>

        <div className={`v1-offline-sync-counts${compact ? " is-compact-counts" : ""}`}>
          <span
            className={`v1-sync-count-chip${compact ? " v1-sync-sr-only" : ""}`}
            data-testid="offline-outbox-count"
          >
            待同步操作：{pendingOutboxCount}
          </span>
          <span
            className={`v1-sync-count-chip${compact ? " v1-sync-sr-only" : ""}`}
            data-testid="offline-photo-count"
          >
            待上傳相片：{pendingPhotoCount}
          </span>
          {conflictCount > 0 && (
            <button
              type="button"
              className="v1-sync-conflict-pill"
              data-testid="open-sync-conflicts-btn"
              onClick={onOpenConflicts}
            >
              {compact ? `衝突 ${conflictCount}` : `版本衝突：${conflictCount}（立即核對）`}
            </button>
          )}
        </div>

        <div className="v1-offline-sync-actions">
          {(!compact || !isIdleCompact) && (
            <button
              type="button"
              className="v1-sync-now-btn"
              data-testid="sync-now-btn"
              disabled={isSyncing || (!isOnline && totalPending === 0)}
              onClick={onSyncNow}
            >
              {isSyncing ? "同步中…" : compact ? "同步" : "立即同步"}
            </button>
          )}
        </div>
      </div>

      {uiState === "loading" && (
        <p className="v1-offline-sync-banner loading" data-testid="offline-sync-loading">
          正在串行上傳壓縮相片並批量重放離線草稿…
        </p>
      )}

      {uiState === "error" && error && (
        <div
          className="v1-offline-sync-banner error"
          role="alert"
          data-testid="offline-sync-error"
        >
          <span className="v1-sync-error-code">{error.errorCode}</span>
          <span className="v1-sync-error-msg">{error.message}</span>
          <button
            type="button"
            className="v1-sync-retry-btn"
            data-testid="offline-sync-retry-btn"
            onClick={onSyncNow}
          >
            重試同步
          </button>
        </div>
      )}

      {uiState === "success" && successMessage && (
        <div
          className="v1-offline-sync-banner success"
          data-testid="offline-sync-success"
        >
          <span>{successMessage}</span>
          {onDismissMessage && (
            <button
              type="button"
              className="v1-sync-dismiss-btn"
              onClick={onDismissMessage}
            >
              關閉
            </button>
          )}
        </div>
      )}

      {uiState === "empty" && (
        <p
          className={`v1-offline-sync-banner empty${compact ? " v1-sync-sr-only" : ""}`}
          data-testid="offline-sync-empty"
        >
          離線同步就緒 · 本機無待同步項目
        </p>
      )}
    </section>
  );
}
