import React, { useMemo, useState } from "react";
import { useDrawerFocus } from "../useDrawerFocus";
import type { ApiV1Error } from "../../api/v1/client";
import type {
  NotificationKind,
  StaffNotificationItemV1,
  StaffRole,
} from "../../api/v1/types";
import {
  PushSubscriptionBanner,
  type PushSubscriptionBannerProps,
} from "./PushSubscriptionBanner";

export type NotificationCenterTab = "actionRequired" | "infoOnly" | "all";

export interface NotificationCenterDrawerProps {
  open: boolean;
  role: StaffRole;
  items: StaffNotificationItemV1[];
  unreadCount: number;
  actionRequiredUnreadCount: number;
  isLoading?: boolean;
  error?: ApiV1Error | { errorCode: string; message: string } | null;
  isMarkingRead?: boolean;
  defaultTab?: NotificationCenterTab;
  pushBannerProps?: Omit<PushSubscriptionBannerProps, "role" | "lang">;
  onClose: () => void;
  onRetry?: () => void;
  onMarkAllRead?: () => void;
  onSelectNotification?: (item: StaffNotificationItemV1) => void;
  lang?: "zh-HK" | "zh-CN" | "en";
}

function getKindMeta(
  kind: NotificationKind,
  lang: "zh-HK" | "zh-CN" | "en",
): { label: string; tone: "urgent" | "info" } {
  switch (kind) {
    case "caseReturned":
      return {
        label: lang === "en" ? "Returned" : "退回補交",
        tone: "urgent",
      };
    case "caseSubmitted":
      return {
        label: lang === "en" ? "Submitted" : "新提交覆核",
        tone: "urgent",
      };
    case "quoteApprovalNeeded":
      return {
        label: lang === "en" ? "Quote Approval" : "超限報價待批",
        tone: "urgent",
      };
    case "inPlaceCorrectionNotice":
      return {
        label: lang === "en" ? "In-place Fix" : "就地修正知會",
        tone: "info",
      };
    case "dailyOfficeDigest":
      return {
        label: lang === "en" ? "Daily Digest" : "每日彙總",
        tone: "info",
      };
  }
}

function formatNotificationTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const date = new Date(ts);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${min}`;
}

export function NotificationCenterDrawer({
  open,
  role,
  items,
  unreadCount,
  actionRequiredUnreadCount,
  isLoading = false,
  error = null,
  isMarkingRead = false,
  defaultTab = "actionRequired",
  pushBannerProps,
  onClose,
  onRetry,
  onMarkAllRead,
  onSelectNotification,
  lang = "zh-HK",
}: NotificationCenterDrawerProps) {
  const [activeTab, setActiveTab] = useState<NotificationCenterTab>(defaultTab);
  const drawer = useDrawerFocus(open, onClose);

  const actionRequiredItems = useMemo(
    () => items.filter((item) => item.actionRequired),
    [items],
  );
  const infoOnlyItems = useMemo(
    () => items.filter((item) => !item.actionRequired),
    [items],
  );

  const visibleItems = useMemo(() => {
    if (activeTab === "actionRequired") return actionRequiredItems;
    if (activeTab === "infoOnly") return infoOnlyItems;
    return items;
  }, [activeTab, actionRequiredItems, infoOnlyItems, items]);

  if (!open) return null;

  const uiState = isLoading
    ? "loading"
    : error
      ? "error"
      : visibleItems.length === 0
        ? "empty"
        : "success";

  return (
    <div
      className="notif-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={drawer}
        tabIndex={-1}
        className="notif-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={lang === "en" ? "Notification Center" : "站內通知中心"}
        data-testid="notification-center-drawer"
        data-ui-state={uiState}
      >
        <header className="notif-drawer-header">
          <div>
            <h2>{lang === "en" ? "Notifications" : "站內通知中心"}</h2>
            <p className="notif-drawer-subtitle">
              {lang === "en"
                ? `${unreadCount} unread (${actionRequiredUnreadCount} action required)`
                : `共 ${unreadCount} 則未讀（${actionRequiredUnreadCount} 則需立即處理）`}
            </p>
          </div>
          <div className="notif-drawer-header-actions">
            <button
              type="button"
              className="notif-mark-all-btn"
              data-testid="mark-all-read-btn"
              disabled={unreadCount === 0 || isMarkingRead}
              onClick={onMarkAllRead}
            >
              {isMarkingRead
                ? lang === "en"
                  ? "Marking..."
                  : "標記中…"
                : lang === "en"
                  ? "Mark all read"
                  : "全部標記已讀"}
            </button>
            <button
              type="button"
              className="notif-close-btn"
              aria-label={lang === "en" ? "Close" : "關閉"}
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </header>

        {pushBannerProps && (
          <PushSubscriptionBanner
            {...pushBannerProps}
            compact
            role={role}
            lang={lang}
          />
        )}

        <nav
          className="notif-tabs"
          role="tablist"
          aria-label={lang === "en" ? "Notification filter" : "通知分類"}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "actionRequired"}
            className={
              activeTab === "actionRequired" ? "notif-tab is-active" : "notif-tab"
            }
            data-testid="notif-tab-action-required"
            onClick={() => setActiveTab("actionRequired")}
          >
            <span>{lang === "en" ? "Action Required" : "需立即處理"}</span>
            {actionRequiredUnreadCount > 0 && (
              <span className="notif-tab-badge">{actionRequiredUnreadCount}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "infoOnly"}
            className={
              activeTab === "infoOnly" ? "notif-tab is-active" : "notif-tab"
            }
            data-testid="notif-tab-info-only"
            onClick={() => setActiveTab("infoOnly")}
          >
            <span>{lang === "en" ? "FYI Only" : "僅知會"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            className={activeTab === "all" ? "notif-tab is-active" : "notif-tab"}
            data-testid="notif-tab-all"
            onClick={() => setActiveTab("all")}
          >
            <span>{lang === "en" ? "All" : "全部"}</span>
          </button>
        </nav>

        <div className="notif-drawer-body">
          {uiState === "loading" && (
            <div className="notif-state-box" data-testid="notif-loading-state">
              <div className="notif-skeleton-card" />
              <div className="notif-skeleton-card" />
              <p>{lang === "en" ? "Loading notifications..." : "正在載入站內通知…"}</p>
            </div>
          )}

          {uiState === "error" && error && (
            <div
              className="notif-state-box is-error"
              role="alert"
              data-testid="notif-error-state"
            >
              <strong className="notif-error-code">{error.errorCode}</strong>
              <p>{error.message}</p>
              {onRetry && (
                <button
                  type="button"
                  className="notif-retry-btn"
                  data-testid="notif-retry-btn"
                  onClick={onRetry}
                >
                  {lang === "en" ? "Retry" : "重新載入"}
                </button>
              )}
            </div>
          )}

          {uiState === "empty" && (
            <div className="notif-state-box is-empty" data-testid="notif-empty-state">
              <p>
                {activeTab === "actionRequired"
                  ? lang === "en"
                    ? "No urgent items requiring immediate action."
                    : "目前沒有需立即處理的通知。"
                  : activeTab === "infoOnly"
                    ? lang === "en"
                      ? "No FYI notices yet."
                      : "目前沒有知會類通知。"
                    : lang === "en"
                      ? "No notifications yet."
                      : "目前沒有任何站內通知。"}
              </p>
            </div>
          )}

          {uiState === "success" && (
            <ul className="notif-list" data-testid="notif-list">
              {visibleItems.map((item) => {
                const kindMeta = getKindMeta(item.kind, lang);
                const isUnread = item.readAt === null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={[
                        "notif-card",
                        isUnread ? "is-unread" : "is-read",
                        item.actionRequired ? "is-action-required" : "is-info-only",
                      ].join(" ")}
                      data-testid={`notif-item-${item.id}`}
                      data-notification-kind={item.kind}
                      data-action-required={String(item.actionRequired)}
                      onClick={() => onSelectNotification?.(item)}
                    >
                      <div className="notif-card-top">
                        <span
                          className={`notif-kind-badge is-${kindMeta.tone}`}
                        >
                          {kindMeta.label}
                        </span>
                        {item.serviceNo && (
                          <span className="notif-service-no">
                            {item.serviceNo}
                          </span>
                        )}
                        <span className="notif-time">
                          {formatNotificationTime(item.createdAt)}
                        </span>
                        {isUnread && (
                          <span
                            className="notif-unread-dot"
                            aria-label={lang === "en" ? "Unread" : "未讀"}
                          />
                        )}
                      </div>
                      <strong className="notif-card-title">{item.title}</strong>
                      <p className="notif-card-body">{item.body}</p>
                      {item.caseId && (
                        <span className="notif-card-cta">
                          {item.targetFieldKey
                            ? lang === "en"
                              ? `Jump to case (${item.targetFieldKey}) ›`
                              : `點擊直達案件與欄位（${item.targetFieldKey}）›`
                            : lang === "en"
                              ? "Open case ›"
                              : "點擊開啟案件 ›"}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
