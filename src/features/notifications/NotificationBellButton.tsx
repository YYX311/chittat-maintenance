import React from "react";

export interface NotificationBellButtonProps {
  unreadCount: number;
  actionRequiredUnreadCount?: number;
  isOpen?: boolean;
  isLoading?: boolean;
  hasError?: boolean;
  onClick?: () => void;
  lang?: "zh-HK" | "zh-CN" | "en";
}

export function NotificationBellButton({
  unreadCount,
  actionRequiredUnreadCount = 0,
  isOpen = false,
  isLoading = false,
  hasError = false,
  onClick,
  lang = "zh-HK",
}: NotificationBellButtonProps) {
  const safeUnread = Math.max(0, Math.floor(unreadCount || 0));
  const safeActionRequired = Math.max(0, Math.floor(actionRequiredUnreadCount || 0));
  const uiState = isLoading
    ? "loading"
    : hasError
      ? "error"
      : safeUnread > 0
        ? "success"
        : "empty";

  const ariaLabel =
    lang === "en"
      ? `Notifications (${safeUnread} unread)`
      : `通知中心（${safeUnread} 則未讀）`;

  const displayCount = safeUnread > 99 ? "99+" : String(safeUnread);

  return (
    <button
      type="button"
      className={[
        "notif-bell-btn",
        isOpen ? "is-open" : "",
        safeActionRequired > 0 ? "has-action-required" : "",
        hasError ? "has-error" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="notification-bell-btn"
      data-unread-count={String(safeUnread)}
      data-action-required-unread={String(safeActionRequired)}
      data-ui-state={uiState}
      aria-label={ariaLabel}
      aria-expanded={isOpen}
      onClick={onClick}
    >
      <svg
        className="notif-bell-icon"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {safeUnread > 0 && (
        <span
          className={
            safeActionRequired > 0
              ? "notif-bell-badge is-urgent"
              : "notif-bell-badge"
          }
          data-testid="notification-bell-badge"
        >
          {displayCount}
        </span>
      )}
    </button>
  );
}
