/*
 * SCENE participant service worker (B6 #549). Scope `/participate/` only: operator pages are never
 * controlled, and API answers are never cached here (the participant offline copy lives in the page,
 * `offlineSnapshot.ts`, and is removed on logout). `vite build` fills in the version and the file list.
 *
 * - Pages: network first. The cached shell is used only when the network fails or the server behind
 *   the tunnel answers 5xx, so after a deploy an online phone always gets the new page.
 * - `/assets/*` (hashed, immutable): cache first, filled at install and as the page loads them.
 * - A new build has a new version: it installs, takes over at once and drops the old shell.
 * - Push (D7 #582, DEC-097): shows the server's message (event name, a fixed phrase) and opens its
 *   participant screen on tap. The message carries no personal data; it shows on a locked phone.
 * Rollback: deploy a `sw.js` that only calls `self.registration.unregister()` (docs/devops).
 */
const VERSION = "__SCENE_SW_VERSION__";
const PRECACHE = __SCENE_SW_PRECACHE__;
const SHELL = `scene-shell-${VERSION}`;
const ASSETS = "scene-assets";
const INDEX = "/index.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("scene-shell-") && name !== SHELL) await caches.delete(name);
      }
      // Old bundles picked up at run time; fonts stay (same hashed names across builds).
      const assets = await caches.open(ASSETS);
      for (const request of await assets.keys()) {
        const path = new URL(request.url).pathname;
        if (/\.(js|css)$/.test(path) && !PRECACHE.includes(path)) await assets.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;
  if (request.mode === "navigate") {
    event.respondWith(page(request));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(asset(request));
    return;
  }
  if (PRECACHE.includes(url.pathname)) event.respondWith(cacheFirst(request));
});

async function page(request) {
  try {
    const response = await fetch(request);
    if (response.status < 500) {
      const type = response.headers.get("Content-Type") ?? "";
      if (response.ok && type.includes("text/html")) {
        const copy = response.clone();
        caches.open(SHELL).then((cache) => cache.put(INDEX, copy));
      }
      return response;
    }
    return (await caches.match(INDEX)) ?? response;
  } catch (error) {
    const cached = await caches.match(INDEX);
    if (cached) return cached;
    throw error;
  }
}

async function asset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    caches.open(ASSETS).then((cache) => cache.put(request, copy));
  }
  return response;
}

async function cacheFirst(request) {
  return (await caches.match(request)) ?? fetch(request);
}

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  const text = (value) => (typeof value === "string" ? value : "");
  const url = text(message.url).startsWith("/participate/") ? message.url : "/participate/";
  const options = { body: text(message.body), icon: "/icons/icon-192.png", lang: "ko", data: { url } };
  // The same tag replaces the last one (several schedule changes show as one).
  if (text(message.tag)) options.tag = message.tag;
  event.waitUntil(self.registration.showNotification(text(message.title) || "SCENE", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.url ?? "/participate/";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).pathname.startsWith("/participate/"));
      if (open) {
        // An open participant page goes to the screen, then comes to the front.
        const moved = "navigate" in open ? await open.navigate(target).catch(() => null) : null;
        await (moved ?? open).focus().catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
