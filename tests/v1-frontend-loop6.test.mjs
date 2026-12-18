import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiV1Error,
  fetchNotificationsV1,
  managePushSubscriptionV1,
  markNotificationsReadV1,
} from "../src/api/v1/client.ts";
import { v1QueryKeys } from "../src/api/v1/queries.ts";
import {
  MOCK_OFFICE_NOTIFICATIONS,
  MOCK_VAPID_PUBLIC_KEY,
  MOCK_WORKER_NOTIFICATIONS,
  createMockV1Transport,
} from "../src/mocks/v1/workspaceMocks.ts";
import {
  arrayBufferToBase64Url,
  base64UrlToUint8Array,
  detectPushPlatform,
  subscribeBrowserPush,
} from "../src/features/notifications/pushClient.ts";
import { NotificationBellButton } from "../src/features/notifications/NotificationBellButton.tsx";
import { PushSubscriptionBanner } from "../src/features/notifications/PushSubscriptionBanner.tsx";
import { NotificationCenterDrawer } from "../src/features/notifications/NotificationCenterDrawer.tsx";

const root = new URL("../", import.meta.url);
const FORBIDDEN_SLA_KEY_RE = /(^sla|Sla|businessWaitingMinutes|Overdue$)/;

function collectObjectKeys(value, acc = new Set()) {
  if (!value || typeof value !== "object") return acc;
  if (Array.isArray(value)) {
    for (const item of value) collectObjectKeys(item, acc);
    return acc;
  }
  for (const [k, v] of Object.entries(value)) {
    acc.add(k);
    collectObjectKeys(v, acc);
  }
  return acc;
}

function assertNoSlaKeys(payload) {
  for (const key of collectObjectKeys(payload)) {
    assert.equal(
      FORBIDDEN_SLA_KEY_RE.test(key),
      false,
      `Forbidden SLA key detected: ${key}`,
    );
  }
}

test("pushClient helpers detect platforms accurately and round-trip Base64URL", async () => {
  assert.equal(
    detectPushPlatform(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    ),
    "ios",
  );
  assert.equal(
    detectPushPlatform(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    ),
    "ios",
  );
  assert.equal(
    detectPushPlatform(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
    ),
    "android",
  );
  assert.equal(
    detectPushPlatform(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
    ),
    "desktop",
  );
  assert.equal(detectPushPlatform(""), "unknown");

  const decoded = base64UrlToUint8Array(MOCK_VAPID_PUBLIC_KEY);
  assert.equal(decoded.length, 65);
  assert.equal(arrayBufferToBase64Url(decoded), MOCK_VAPID_PUBLIC_KEY);

  // Verify URL-safe characters (- and _) survive round-trip
  const sample = new Uint8Array([0xfb, 0xff, 0xfe, 0x00, 0x10, 0x83, 0xef]);
  const encoded = arrayBufferToBase64Url(sample);
  assert.doesNotMatch(encoded, /[+/=]/);
  assert.deepEqual(base64UrlToUint8Array(encoded), sample);

  // Invalid VAPID key returns clean error code
  const invalidKeyRes = await subscribeBrowserPush("short");
  assert.equal(invalidKeyRes.ok, false);
  if (!invalidKeyRes.ok) {
    assert.equal(invalidKeyRes.errorCode, "INVALID_VAPID_KEY");
  }

  // Node environment without PushManager returns PUSH_UNSUPPORTED
  const unsupportedRes = await subscribeBrowserPush(MOCK_VAPID_PUBLIC_KEY);
  assert.equal(unsupportedRes.ok, false);
  if (!unsupportedRes.ok) {
    assert.equal(unsupportedRes.errorCode, "PUSH_UNSUPPORTED");
  }
});

test("§6.1 managePushSubscriptionV1 supports getPublicKey, upsert, unsubscribe, iOS A2HS, worker digest lock, and 400/401", async () => {
  const transport = createMockV1Transport({ role: "office" });

  // 1. getPublicKey on non-standalone iOS -> iosAddToHomeScreenRequired: true
  const iosRes = await managePushSubscriptionV1(
    {
      action: "getPublicKey",
      endpoint: null,
      p256dhKey: null,
      authKey: null,
      platform: "ios",
      isStandalonePwa: false,
      dailyDigestEnabled: true,
    },
    { workspaceRole: "office", transport },
  );
  assert.deepEqual(Object.keys(iosRes).sort(), [
    "dailyDigestEnabled",
    "iosAddToHomeScreenRequired",
    "subscribed",
    "subscriptionId",
    "vapidPublicKey",
  ]);
  assert.equal(iosRes.vapidPublicKey, MOCK_VAPID_PUBLIC_KEY);
  assert.equal(iosRes.subscribed, false);
  assert.equal(iosRes.subscriptionId, null);
  assert.equal(iosRes.iosAddToHomeScreenRequired, true);
  assert.equal(iosRes.dailyDigestEnabled, true);
  assertNoSlaKeys(iosRes);

  // 2. upsert on desktop for office -> subscribed: true
  const validEndpoint = "https://fcm.googleapis.com/fcm/send/example-sub-0001";
  const validP256dh =
    "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
  const validAuth = "tBHItJI5svbpez7KI4CCXg";

  const upsertOffice = await managePushSubscriptionV1(
    {
      action: "upsert",
      endpoint: validEndpoint,
      p256dhKey: validP256dh,
      authKey: validAuth,
      platform: "desktop",
      isStandalonePwa: false,
      dailyDigestEnabled: true,
    },
    { workspaceRole: "office", transport },
  );
  assert.equal(upsertOffice.subscribed, true);
  assert.ok(upsertOffice.subscriptionId);
  assert.equal(upsertOffice.dailyDigestEnabled, true);
  assert.equal(upsertOffice.iosAddToHomeScreenRequired, false);

  // 3. worker role always forces dailyDigestEnabled: false
  const upsertWorker = await managePushSubscriptionV1(
    {
      action: "upsert",
      endpoint: validEndpoint,
      p256dhKey: validP256dh,
      authKey: validAuth,
      platform: "ios",
      isStandalonePwa: true,
      dailyDigestEnabled: true,
    },
    { workspaceRole: "worker", transport },
  );
  assert.equal(upsertWorker.subscribed, true);
  assert.equal(upsertWorker.dailyDigestEnabled, false);
  assert.equal(upsertWorker.iosAddToHomeScreenRequired, false);

  // 4. unsubscribe
  const unsub = await managePushSubscriptionV1(
    {
      action: "unsubscribe",
      endpoint: validEndpoint,
      p256dhKey: null,
      authKey: null,
      platform: "desktop",
      isStandalonePwa: false,
      dailyDigestEnabled: false,
    },
    { workspaceRole: "office", transport },
  );
  assert.equal(unsub.subscribed, false);
  assert.equal(unsub.subscriptionId, null);

  // 5. 400 INVALID_PUSH_SUBSCRIPTION on non-HTTPS endpoint
  await assert.rejects(
    () =>
      managePushSubscriptionV1(
        {
          action: "upsert",
          endpoint: "http://insecure.example/push/123",
          p256dhKey: validP256dh,
          authKey: validAuth,
          platform: "desktop",
          isStandalonePwa: false,
          dailyDigestEnabled: true,
        },
        { workspaceRole: "office", transport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 400 &&
      err.errorCode === "INVALID_PUSH_SUBSCRIPTION",
  );

  // 6. 401 UNAUTHORIZED
  const unauthTransport = createMockV1Transport({
    role: "office",
    unauthorized: true,
  });
  await assert.rejects(
    () =>
      managePushSubscriptionV1(
        {
          action: "getPublicKey",
          endpoint: null,
          p256dhKey: null,
          authKey: null,
          platform: "desktop",
          isStandalonePwa: false,
          dailyDigestEnabled: true,
        },
        { workspaceRole: "office", transport: unauthTransport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 401 &&
      err.errorCode === "UNAUTHORIZED",
  );
});

test("§6.2 fetchNotificationsV1 enforces exact camelCase schema, pagination, unreadOnly, and 400/401", async () => {
  const transport = createMockV1Transport({ role: "office" });

  // Page 1 (limit = 2)
  const page1 = await fetchNotificationsV1(
    { unreadOnly: "0", limit: 2 },
    { workspaceRole: "office", transport },
  );
  assert.deepEqual(Object.keys(page1).sort(), [
    "actionRequiredUnreadCount",
    "items",
    "nextCursor",
    "unreadCount",
  ]);
  assert.equal(page1.items.length, 2);
  assert.equal(page1.unreadCount, 3);
  assert.equal(page1.actionRequiredUnreadCount, 2);
  assert.ok(typeof page1.nextCursor === "string" && page1.nextCursor.includes("|"));
  assertNoSlaKeys(page1);

  for (const item of page1.items) {
    assert.deepEqual(Object.keys(item).sort(), [
      "actionRequired",
      "body",
      "caseId",
      "createdAt",
      "id",
      "kind",
      "readAt",
      "serviceNo",
      "targetFieldKey",
      "title",
    ]);
  }

  // Page 2 using nextCursor
  const page2 = await fetchNotificationsV1(
    { unreadOnly: "0", limit: 2, cursor: page1.nextCursor },
    { workspaceRole: "office", transport },
  );
  assert.equal(page2.items.length, 2);
  assert.equal(page2.nextCursor, null);
  assert.equal(page2.items[0].kind, "dailyOfficeDigest");
  assert.equal(page2.items[0].actionRequired, false);

  // unreadOnly = "1"
  const unreadPage = await fetchNotificationsV1(
    { unreadOnly: "1", limit: 20 },
    { workspaceRole: "office", transport },
  );
  assert.equal(unreadPage.items.length, 3);
  assert.ok(unreadPage.items.every((item) => item.readAt === null));

  // 400 INVALID_PAGINATION_CURSOR
  await assert.rejects(
    () =>
      fetchNotificationsV1(
        { limit: 20, cursor: "not-a-valid-cursor" },
        { workspaceRole: "office", transport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 400 &&
      err.errorCode === "INVALID_PAGINATION_CURSOR",
  );

  // 400 INVALID_PAGINATION_CURSOR on limit > 50
  await assert.rejects(
    () =>
      fetchNotificationsV1(
        { limit: 99 },
        { workspaceRole: "office", transport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 400 &&
      err.errorCode === "INVALID_PAGINATION_CURSOR",
  );

  // 401 UNAUTHORIZED
  const unauthTransport = createMockV1Transport({
    role: "worker",
    unauthorized: true,
  });
  await assert.rejects(
    () => fetchNotificationsV1({}, { workspaceRole: "worker", transport: unauthTransport }),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 401 &&
      err.errorCode === "UNAUTHORIZED",
  );
});

test("§6.3 markNotificationsReadV1 marks single IDs, markAll, and enforces 400 EMPTY_NOTIFICATION_IDS / 401", async () => {
  const transport = createMockV1Transport({ role: "worker" });

  // 400 EMPTY_NOTIFICATION_IDS when markAll=false & notificationIds=[]
  await assert.rejects(
    () =>
      markNotificationsReadV1(
        { markAll: false, notificationIds: [] },
        { workspaceRole: "worker", transport },
      ),
    (err) =>
      err instanceof ApiV1Error &&
      err.status === 400 &&
      err.errorCode === "EMPTY_NOTIFICATION_IDS",
  );

  // Mark one notification read
  const singleRes = await markNotificationsReadV1(
    {
      markAll: false,
      notificationIds: [MOCK_WORKER_NOTIFICATIONS[0].id],
    },
    { workspaceRole: "worker", transport },
  );
  assert.deepEqual(Object.keys(singleRes).sort(), [
    "markedCount",
    "remainingUnreadCount",
  ]);
  assert.equal(singleRes.markedCount, 1);
  assert.equal(singleRes.remainingUnreadCount, 1);
  assertNoSlaKeys(singleRes);

  // Mark all remaining read
  const allRes = await markNotificationsReadV1(
    { markAll: true, notificationIds: [] },
    { workspaceRole: "worker", transport },
  );
  assert.equal(allRes.markedCount, 1);
  assert.equal(allRes.remainingUnreadCount, 0);

  // Verify notifications query now shows 0 unread
  const after = await fetchNotificationsV1(
    { unreadOnly: "1" },
    { workspaceRole: "worker", transport },
  );
  assert.equal(after.unreadCount, 0);
  assert.equal(after.items.length, 0);

  // Query key helper check
  assert.deepEqual(v1QueryKeys.notifications("0"), ["v1", "notifications", "0"]);
  assert.deepEqual(v1QueryKeys.notifications("1"), ["v1", "notifications", "1"]);
});

test("NotificationBellButton renders all 4 UI states with unread & urgent badges", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(NotificationBellButton, {
      unreadCount: 0,
      isLoading: true,
    }),
  );
  assert.match(loadingHtml, /data-testid="notification-bell-btn"/);
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(NotificationBellButton, {
      unreadCount: 0,
      actionRequiredUnreadCount: 0,
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /data-unread-count="0"/);
  assert.doesNotMatch(emptyHtml, /data-testid="notification-bell-badge"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(NotificationBellButton, {
      unreadCount: 0,
      hasError: true,
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);

  const successHtml = renderToStaticMarkup(
    React.createElement(NotificationBellButton, {
      unreadCount: 3,
      actionRequiredUnreadCount: 2,
    }),
  );
  assert.match(successHtml, /data-ui-state="success"/);
  assert.match(successHtml, /data-unread-count="3"/);
  assert.match(successHtml, /has-action-required/);
  assert.match(successHtml, /is-urgent/);
});

test("PushSubscriptionBanner renders loading, empty, error, success, iOS A2HS guide, and role-gated daily digest", () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(PushSubscriptionBanner, {
      role: "office",
      isLoading: true,
      subscribed: false,
      dailyDigestEnabled: true,
      iosAddToHomeScreenRequired: false,
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);

  const iosHtml = renderToStaticMarkup(
    React.createElement(PushSubscriptionBanner, {
      role: "worker",
      subscribed: false,
      dailyDigestEnabled: false,
      iosAddToHomeScreenRequired: true,
    }),
  );
  assert.match(iosHtml, /data-testid="ios-a2hs-guide"/);
  assert.match(iosHtml, /分享 → 添加到主屏幕以开启实时通知/);

  const officeSuccessHtml = renderToStaticMarkup(
    React.createElement(PushSubscriptionBanner, {
      role: "office",
      subscribed: true,
      dailyDigestEnabled: true,
      iosAddToHomeScreenRequired: false,
      successMessage: "已成功開啟瀏覽器實時推送。",
    }),
  );
  assert.match(officeSuccessHtml, /data-ui-state="success"/);
  assert.match(officeSuccessHtml, /data-testid="daily-digest-toggle"/);
  assert.match(officeSuccessHtml, /週一至週六 09:00 積壓彙總推送/);

  const workerSubscribedHtml = renderToStaticMarkup(
    React.createElement(PushSubscriptionBanner, {
      role: "worker",
      subscribed: true,
      dailyDigestEnabled: false,
      iosAddToHomeScreenRequired: false,
    }),
  );
  assert.doesNotMatch(workerSubscribedHtml, /data-testid="daily-digest-toggle"/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(PushSubscriptionBanner, {
      role: "office",
      subscribed: false,
      dailyDigestEnabled: true,
      iosAddToHomeScreenRequired: false,
      error: {
        errorCode: "INVALID_PUSH_SUBSCRIPTION",
        message: "瀏覽器推送訂閱參數不完整或並非 HTTPS 端點。",
      },
      onRetry: () => {},
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /INVALID_PUSH_SUBSCRIPTION/);
  assert.match(errorHtml, /重試/);
});

test("NotificationCenterDrawer renders loading, empty, error, and success states with tabs & jump links", () => {
  const baseProps = {
    open: true,
    role: "office",
    items: MOCK_OFFICE_NOTIFICATIONS,
    unreadCount: 3,
    actionRequiredUnreadCount: 2,
    onClose: () => {},
    onRetry: () => {},
    onMarkAllRead: () => {},
    onSelectNotification: () => {},
    pushBannerProps: {
      subscribed: false,
      dailyDigestEnabled: true,
      iosAddToHomeScreenRequired: false,
    },
  };

  // Loading
  const loadingHtml = renderToStaticMarkup(
    React.createElement(NotificationCenterDrawer, {
      ...baseProps,
      isLoading: true,
    }),
  );
  assert.match(loadingHtml, /data-ui-state="loading"/);
  assert.match(loadingHtml, /data-testid="notif-loading-state"/);

  // Error
  const errorHtml = renderToStaticMarkup(
    React.createElement(NotificationCenterDrawer, {
      ...baseProps,
      error: {
        errorCode: "UNAUTHORIZED",
        message: "登入已過期，請重新登入。",
      },
    }),
  );
  assert.match(errorHtml, /data-ui-state="error"/);
  assert.match(errorHtml, /UNAUTHORIZED/);
  assert.match(errorHtml, /data-testid="notif-retry-btn"/);

  // Empty
  const emptyHtml = renderToStaticMarkup(
    React.createElement(NotificationCenterDrawer, {
      ...baseProps,
      items: [],
      unreadCount: 0,
      actionRequiredUnreadCount: 0,
    }),
  );
  assert.match(emptyHtml, /data-ui-state="empty"/);
  assert.match(emptyHtml, /data-testid="notif-empty-state"/);

  // Success — default tab is actionRequired
  const actionHtml = renderToStaticMarkup(
    React.createElement(NotificationCenterDrawer, baseProps),
  );
  assert.match(actionHtml, /data-ui-state="success"/);
  assert.match(actionHtml, /需立即處理/);
  assert.match(actionHtml, /僅知會/);
  assert.match(actionHtml, /全部標記已讀/);
  assert.match(actionHtml, /CT-MNA-0128/);
  assert.match(actionHtml, /CT-MNA-0145/);
  assert.doesNotMatch(actionHtml, /每日 09:00 維修部待處理積壓彙總/);

  // Success — infoOnly tab shows dailyOfficeDigest & hides actionRequired items
  const infoHtml = renderToStaticMarkup(
    React.createElement(NotificationCenterDrawer, {
      ...baseProps,
      defaultTab: "infoOnly",
    }),
  );
  assert.match(infoHtml, /每日 09:00 維修部待處理積壓彙總/);
  assert.doesNotMatch(infoHtml, /CT-MNA-0145/);
});

test("public/sw.js preserves Loop 5 /api/* non-caching rules and handles push + notificationclick", async () => {
  const swSource = await readFile(new URL("public/sw.js", root), "utf8");
  assert.match(swSource, /\/api\/assets\//);
  assert.match(swSource, /\/api\/v1\/research\//);
  assert.match(swSource, /\/api\/auth\//);
  assert.match(swSource, /\/api\//);
  assert.match(swSource, /addEventListener\("push"/);
  assert.match(swSource, /showNotification\(/);
  assert.match(swSource, /addEventListener\("notificationclick"/);
  assert.match(swSource, /clients\s*\.matchAll\(/);
  assert.match(swSource, /openWindow/);
});

test("Workspace.jsx integrates Loop 6 NotificationBellButton and NotificationCenterDrawer cleanly", async () => {
  const source = await readFile(new URL("src/Workspace.jsx", root), "utf8");
  assert.match(source, /NotificationBellButton/);
  assert.match(source, /NotificationCenterDrawer/);
  assert.match(source, /useNotificationsV1Query/);
  assert.match(source, /useManagePushSubscriptionV1Mutation/);
  assert.match(source, /useMarkNotificationsReadV1Mutation/);
  assert.match(source, /v1QueryClient/);
  // Ensure no undefined bare queryClient reference was introduced
  assert.doesNotMatch(source, /\bqueryClient\./);
});
