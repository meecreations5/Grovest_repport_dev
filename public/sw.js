const CACHE_NAME = "growvest-investor-fc1.1.1-cache3";
const PAGE_CACHE = "growvest-pages-fc1.1.1-cache3";
const OFFLINE_PREF_CACHE = "growvest-offline-preference-v1";
const OFFLINE_PREF_URL = "/__growvest_offline_access__";
const APP_SHELL = [
  "/offline",
  "/investor-login",
  "/investor-demo",
  "/staff-login",
  "/icons/growvest-pwa-192.png",
  "/icons/growvest-pwa-512.png",
  "/icons/growvest-pwa-maskable-512.png",
  "/icons/growvest-loading-mark.svg",
  "/brand/growvest-icon.svg",
  "/brand/growvest-icon-outline.svg",
  "/brand/growvest-logo-dark.svg",
  "/brand/growvest-logo-white.svg",
  "/brand/growvest-wordmark-dark.svg",
  "/brand/growvest-wordmark-white.svg",
  "/brand/growvest-wealth-review-cover-v03424.jpg",
  "/brand/growvest-icon-blue-v03424.png",
  "/brand/growvest-icon-white-v03424.png",
  "/brand/growvest-cover-wash.png"
];

const OFFLINE_SHELL_ROUTES = new Set([
  "/dashboard",
  "/profile",
  "/reports",
  "/investors",
  "/leads",
  "/meetings",
  "/mom",
  "/investor/dashboard",
  "/investor/demo-interest",
  "/investor/portfolio",
  "/investor/goals",
  "/investor/reports",
  "/investor/insurance",
  "/investor/documents",
  "/investor/meetings",
  "/investor/sip-reminders",
  "/investor/actions",
  "/investor/notifications",
  "/investor/profile",
  "/investor/change-password"
]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => (key.startsWith("growvest-investor-") || key.startsWith("growvest-pages-")) && ![CACHE_NAME, PAGE_CACHE].includes(key))
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

function isCacheableAsset(request, url) {
  if (request.method !== "GET" || url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/api/") || url.pathname.includes("webpack-hmr")) return false;
  return ["style", "script", "font", "image"].includes(request.destination) || url.pathname.startsWith("/_next/static/");
}

function isOfflineShellRoute(url) {
  return url.origin === self.location.origin && OFFLINE_SHELL_ROUTES.has(url.pathname);
}

async function offlineAccessEnabled() {
  const preferenceCache = await caches.open(OFFLINE_PREF_CACHE);
  const response = await preferenceCache.match(OFFLINE_PREF_URL);
  return response ? (await response.text()) === "true" : false;
}

async function setOfflineAccess(enabled) {
  const preferenceCache = await caches.open(OFFLINE_PREF_CACHE);
  await preferenceCache.put(OFFLINE_PREF_URL, new Response(String(Boolean(enabled))));
  if (!enabled) await caches.delete(PAGE_CACHE);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Development chunks are mutable; never intercept localhost requests.
  if (["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname)) return;
  if (url.pathname.startsWith("/_next/") && !url.pathname.startsWith("/_next/static/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const canUsePrivateCache = isOfflineShellRoute(url) && await offlineAccessEnabled();
      const cached = canUsePrivateCache ? await caches.match(request) : null;
      try {
        const response = await fetch(request);
        if (response?.ok && canUsePrivateCache) {
          const clone = response.clone();
          const cache = await caches.open(PAGE_CACHE);
          await cache.put(request, clone);
        }
        return response;
      } catch {
        return cached || (await caches.match("/offline"));
      }
    })());
    return;
  }

  if (!isCacheableAsset(request, url)) return;

  // Network first: never return a previous build's chunk while online.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request, { cache: "no-cache" });
      const policy = response.headers.get("Cache-Control") || "";
      if (response.ok && !/no-store|private/i.test(policy)) {
        try { await cache.put(request, response.clone()); } catch { /* Cache failure must not block the response. */ }
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      throw error;
    }
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "SET_OFFLINE_ACCESS") {
    event.waitUntil(setOfflineAccess(event.data.enabled === true));
  }
  if (event.data?.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.delete(PAGE_CACHE));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data?.link || "/investor/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => "focus" in client);
      if (existing) {
        existing.navigate(link);
        return existing.focus();
      }
      return self.clients.openWindow(link);
    })
  );
});
