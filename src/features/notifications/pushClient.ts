import type { PushPlatform } from "../../api/v1/types";

export interface BrowserPushSubscribeSuccess {
  ok: true;
  endpoint: string;
  p256dhKey: string;
  authKey: string;
}

export interface BrowserPushFailure {
  ok: false;
  errorCode:
    | "PUSH_UNSUPPORTED"
    | "NOTIFICATION_PERMISSION_DENIED"
    | "INVALID_VAPID_KEY"
    | "PUSH_SUBSCRIBE_FAILED"
    | "PUSH_UNSUBSCRIBE_FAILED";
  message: string;
}

export type BrowserPushSubscribeResult =
  | BrowserPushSubscribeSuccess
  | BrowserPushFailure;

export type BrowserPushUnsubscribeResult =
  | { ok: true; endpoint: string | null }
  | BrowserPushFailure;

/**
 * Detect device platform from userAgent for Web Push subscription metadata.
 */
export function detectPushPlatform(userAgent?: string): PushPlatform {
  const ua =
    typeof userAgent === "string"
      ? userAgent
      : typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
        ? navigator.userAgent
        : "";
  if (!ua.trim()) return "unknown";

  if (/iPhone|iPad|iPod/i.test(ua)) {
    return "ios";
  }
  // iPadOS 13+ desktop-class Safari reports Macintosh + Mobile/Touch
  if (/Macintosh/i.test(ua) && /Mobile/i.test(ua)) {
    return "ios";
  }
  if (/Android/i.test(ua)) {
    return "android";
  }
  if (/Windows|Macintosh|Linux|CrOS|X11/i.test(ua)) {
    return "desktop";
  }
  return "unknown";
}

/**
 * Returns true if the app is currently running as an installed standalone PWA.
 */
export function isStandalonePwaMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches
    ) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors in restricted environments
  }
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { standalone?: boolean }) : null;
  return Boolean(nav?.standalone);
}

/**
 * Convert a Base64URL-encoded string (e.g. VAPID public key) into a Uint8Array.
 */
export function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const cleaned = base64Url.trim();
  const padding = "=".repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const output = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    output[i] = binary.charCodeAt(i);
  }
  return output;
}

/**
 * Convert an ArrayBuffer or Uint8Array into a Base64URL-encoded string without padding.
 */
export function arrayBufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Subscribe the current browser to Web Push using the server's VAPID public key.
 */
export async function subscribeBrowserPush(
  vapidPublicKey: string,
): Promise<BrowserPushSubscribeResult> {
  if (!vapidPublicKey || vapidPublicKey.trim().length < 40) {
    return {
      ok: false,
      errorCode: "INVALID_VAPID_KEY",
      message: "推送公鑰無效，請稍後重試。",
    };
  }

  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    typeof Notification === "undefined"
  ) {
    return {
      ok: false,
      errorCode: "PUSH_UNSUPPORTED",
      message: "目前瀏覽器不支援 Web Push 實時推送，請使用站內通知中心。",
    };
  }

  try {
    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") {
      return {
        ok: false,
        errorCode: "NOTIFICATION_PERMISSION_DENIED",
        message: "您已拒絕瀏覽器通知權限，可在瀏覽器網站設定中重新開啟。",
      };
    }

    const registration = await navigator.serviceWorker.ready;
    if (!registration?.pushManager) {
      return {
        ok: false,
        errorCode: "PUSH_UNSUPPORTED",
        message: "Service Worker 尚未啟用推送管理功能。",
      };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = base64UrlToUint8Array(vapidPublicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as unknown as BufferSource,
      });
    }

    const rawP256dh = subscription.getKey("p256dh");
    const rawAuth = subscription.getKey("auth");
    if (!subscription.endpoint || !rawP256dh || !rawAuth) {
      return {
        ok: false,
        errorCode: "PUSH_SUBSCRIBE_FAILED",
        message: "瀏覽器未能生成有效的推送金鑰，請重試。",
      };
    }

    return {
      ok: true,
      endpoint: subscription.endpoint,
      p256dhKey: arrayBufferToBase64Url(rawP256dh),
      authKey: arrayBufferToBase64Url(rawAuth),
    };
  } catch (error) {
    return {
      ok: false,
      errorCode: "PUSH_SUBSCRIBE_FAILED",
      message:
        error instanceof Error && error.message
          ? error.message
          : "訂閱瀏覽器推送失敗，請稍後重試。",
    };
  }
}

/**
 * Unsubscribe the current browser's active PushSubscription if present.
 */
export async function unsubscribeBrowserPush(): Promise<BrowserPushUnsubscribeResult> {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return {
      ok: false,
      errorCode: "PUSH_UNSUPPORTED",
      message: "目前瀏覽器不支援 Web Push 推送管理。",
    };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) {
      return { ok: true, endpoint: null };
    }
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return { ok: true, endpoint };
  } catch (error) {
    return {
      ok: false,
      errorCode: "PUSH_UNSUBSCRIBE_FAILED",
      message:
        error instanceof Error && error.message
          ? error.message
          : "取消瀏覽器推送訂閱失敗，請重試。",
    };
  }
}
