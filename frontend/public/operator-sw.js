/*
 * #1214: operator web push. Push and notification clicks only, no caching: the operator screens stay
 * online-only. Scope /events/ (registered from the 알림 설정 switch), apart from the participant worker
 * (/sw.js, scope /participate/).
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  const text = (value) => (typeof value === "string" ? value : "");
  // /x/ is the app owner's 조직 현황 (#1392).
  const url = /^\/(events|x)\//.test(text(message.url)) ? message.url : "/events";
  const options = { body: text(message.body), icon: "/icons/icon-192.png", lang: "ko", data: { url } };
  if (text(message.tag)) options.tag = message.tag;
  event.waitUntil(self.registration.showNotification(text(message.title) || "SCENE", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.url ?? "/events";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).pathname.startsWith("/events"));
      if (open) {
        const moved = "navigate" in open ? await open.navigate(target).catch(() => null) : null;
        await (moved ?? open).focus().catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
