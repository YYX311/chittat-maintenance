import React from "react";
import type { StaffRole } from "../../api/v1/types";
import type { ApiV1Error } from "../../api/v1/client";

export interface PushBannerError {
  errorCode: string;
  message: string;
}

export interface PushSubscriptionBannerProps {
  role: StaffRole;
  isLoading?: boolean;
  isPending?: boolean;
  subscribed: boolean;
  dailyDigestEnabled: boolean;
  iosAddToHomeScreenRequired: boolean;
  error?: ApiV1Error | PushBannerError | null;
  successMessage?: string | null;
  compact?: boolean;
  onToggleSubscribe?: () => void;
  onToggleDailyDigest?: (nextEnabled: boolean) => void;
  onRetry?: () => void;
  lang?: "zh-HK" | "zh-CN" | "en";
}

export function PushSubscriptionBanner({
  role,
  isLoading = false,
  isPending = false,
  subscribed,
  dailyDigestEnabled,
  iosAddToHomeScreenRequired,
  error = null,
  successMessage = null,
  compact = false,
  onToggleSubscribe,
  onToggleDailyDigest,
  onRetry,
  lang = "zh-HK",
}: PushSubscriptionBannerProps) {
  const canConfigureDigest = role === "office" || role === "manager";
  const uiState = isLoading
    ? "loading"
    : error
      ? "error"
      : subscribed
        ? "success"
        : "empty";

  const statusDesc = subscribed
    ? lang === "en"
      ? "Subscribed on this device."
      : "此裝置已開啟實時推送，退回補交與新提交會即時提醒。"
    : lang === "en"
      ? "Not subscribed yet. Enable push alerts for instant updates."
      : "尚未開啟推送；開啟後即使背景切換也能即時收到通知。";

  if (isLoading) {
    return (
      <section
        className={`notif-push-banner is-loading${compact ? " is-compact" : ""}`}
        data-testid="push-subscription-banner"
        data-ui-state="loading"
        aria-busy="true"
      >
        {!compact && <div className="notif-push-skeleton" />}
        <p className="notif-push-desc">
          {lang === "en" ? "Checking push notification status..." : "正在檢查推送訂閱狀態…"}
        </p>
      </section>
    );
  }

  return (
    <section
      className={[
        "notif-push-banner",
        compact ? "is-compact" : "",
        error ? "is-error" : subscribed ? "is-subscribed" : "is-idle",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="push-subscription-banner"
      data-ui-state={uiState}
    >
      {iosAddToHomeScreenRequired ? (
        <div className="notif-ios-guide" data-testid="ios-a2hs-guide">
          <div className="notif-push-head">
            <strong>
              {lang === "en" ? "iOS Push" : "iOS 實時推送"}
            </strong>
            <span className="notif-push-desc">
              {lang === "en"
                ? "Share → Add to Home Screen (分享 → 添加到主屏幕以开启实时通知)"
                : "分享 → 添加到主屏幕以开启实时通知"}
            </span>
          </div>
        </div>
      ) : (
        <div className="notif-push-controls">
          <div className="notif-push-head" title={statusDesc}>
            <div className="notif-push-title-group">
              <span
                className={`notif-push-dot ${subscribed ? "is-on" : "is-off"}`}
                aria-hidden="true"
              />
              <strong>
                {lang === "en" ? "Web Push" : "瀏覽器實時推送"}
              </strong>
              {!compact ? (
                <p className="notif-push-desc">{statusDesc}</p>
              ) : (
                <span className="notif-sr-only">{statusDesc}</span>
              )}
            </div>
            <div className="notif-push-inline-actions">
              {canConfigureDigest && compact && (
                <label
                  className="notif-digest-inline"
                  data-testid="daily-digest-toggle"
                  title={
                    lang === "en"
                      ? "Mon–Sat 09:00 HKT office backlog digest"
                      : "週一至週六 09:00 積壓彙總推送"
                  }
                >
                  <input
                    type="checkbox"
                    checked={dailyDigestEnabled}
                    disabled={isPending}
                    onChange={(e) => onToggleDailyDigest?.(e.target.checked)}
                  />
                  <span>
                    {lang === "en" ? "09:00 Digest" : "09:00 彙總"}
                  </span>
                  <span className="notif-sr-only">
                    {lang === "en"
                      ? "Mon–Sat 09:00 HKT office backlog digest"
                      : "週一至週六 09:00 積壓彙總推送"}
                  </span>
                </label>
              )}
              <button
                type="button"
                className={
                  subscribed ? "notif-push-btn is-secondary" : "notif-push-btn is-primary"
                }
                data-testid="push-subscribe-toggle-btn"
                disabled={isPending}
                onClick={onToggleSubscribe}
              >
                {isPending
                  ? lang === "en"
                    ? "Updating..."
                    : "處理中…"
                  : subscribed
                    ? lang === "en"
                      ? "Disable"
                      : "關閉推送"
                    : lang === "en"
                      ? "Enable"
                      : "開啟推送"}
              </button>
            </div>
          </div>

          {canConfigureDigest && !compact && (
            <label
              className="notif-digest-row"
              data-testid="daily-digest-toggle"
            >
              <input
                type="checkbox"
                checked={dailyDigestEnabled}
                disabled={isPending}
                onChange={(e) => onToggleDailyDigest?.(e.target.checked)}
              />
              <span>
                {lang === "en"
                  ? "Mon–Sat 09:00 HKT office backlog digest"
                  : "週一至週六 09:00 積壓彙總推送"}
              </span>
            </label>
          )}
        </div>
      )}

      {error && (
        <div
          className="notif-push-alert is-error"
          role="alert"
          data-testid="push-banner-error"
        >
          <span className="notif-error-code">{error.errorCode}</span>
          <span>{error.message}</span>
          {onRetry && (
            <button
              type="button"
              className="notif-retry-btn"
              onClick={onRetry}
            >
              {lang === "en" ? "Retry" : "重試"}
            </button>
          )}
        </div>
      )}

      {!error && successMessage && (
        <div
          className="notif-push-alert is-success"
          role="status"
          data-testid="push-banner-success"
        >
          {successMessage}
        </div>
      )}
    </section>
  );
}
