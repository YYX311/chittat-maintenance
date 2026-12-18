/* Chittat Maintenance PWA Service Worker (Dual-Build Compatible) */

const CACHE_NAME = "chittat-pwa-shell-v6";
const PRECACHE_URLS = [
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/brand-logo.png",
];

/**
 * HARD SECURITY RULE:
 * Never cache private attachments (/api/assets/*), sensitive research exports
 * (/api/v1/research/*), auth endpoints (/api/auth/*), or any /api/* requests.
 */
function isForbiddenCachePath(pathname) {
  if (typeof pathname !== "string") return true;
  if (pathname.startsWith("/api/assets/")) return true;
  if (pathname.startsWith("/api/v1/research/")) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname.startsWith("/api/")) return true;
  return false;
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/assets/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/brand-logo.png"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("chittat-pwa-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (!request || request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (isForbiddenCachePath(url.pathname)) {
    // Network-only bypass: never read or write caches for /api/assets/*, /api/v1/research/*, or /api/*.
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match("/offline.html")) || Response.error();
      }),
    );
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      fetch(request, { cache: "no-cache" }).then(async (response) => {
        if (response.ok && !response.redirected && response.type === "basic" &&
            !/\b(?:private|no-store)\b/i.test(response.headers.get("Cache-Control") ?? "")) {
          const copy = response.clone();
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, copy);
          } catch {
            // Storage limits must not block a successful network response.
          }
        }
        return response;
      }, async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) || Response.error();
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "捷達冷氣維修通知";
  const body =
    typeof payload.body === "string" && payload.body.trim()
      ? payload.body.trim()
      : "您有一則新的維修任務通知，請點擊查看。";
  const caseId = typeof payload.caseId === "string" ? payload.caseId : null;
  const targetFieldKey =
    typeof payload.targetFieldKey === "string" ? payload.targetFieldKey : null;
  const targetUrl =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : caseId
        ? `/?caseId=${encodeURIComponent(caseId)}${
            targetFieldKey ? `&field=${encodeURIComponent(targetFieldKey)}` : ""
          }`
        : "/";

  event.waitUntil(
    Promise.all([
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) client.postMessage({ type: "notifications:invalidate" });
      }),
      self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: caseId ? `chittat-case-${caseId}` : "chittat-notification",
      data: {
        caseId,
        targetFieldKey,
        url: targetUrl,
      },
      }),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification?.data || {};
  const targetPath =
    typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/";
  const fullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client && targetPath !== "/") {
              return client.navigate(fullUrl).then(() => client.focus()).catch(() => client.focus());
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(fullUrl);
        }
        return undefined;
      }),
  );
});
