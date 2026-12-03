/**
 * B6 (#549): home-screen install and the offline shell, for participant pages only. Operator pages get
 * no manifest and no service worker. Production build only: the dev server's MSW mock worker
 * (`mockServiceWorker.js`, scope `/`) would lose `/participate/` pages to a narrower worker.
 */
export const PARTICIPANT_SCOPE = "/participate/";
const WORKER_URL = "/sw.js";

export function isParticipantPath(pathname: string): boolean {
  return pathname === "/participate" || pathname.startsWith(PARTICIPANT_SCOPE);
}

/** Manifest, iOS icon and theme color, added to participant pages only. */
export function addParticipantManifest(doc: Document = document): void {
  if (doc.querySelector('link[rel="manifest"]')) return;
  const add = (tag: "link" | "meta", attrs: Record<string, string>) => {
    const element = doc.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    doc.head.appendChild(element);
  };
  add("link", { rel: "manifest", href: "/manifest.webmanifest" });
  add("link", { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" });
  add("meta", { name: "theme-color", content: "#ffffff" });
  add("meta", { name: "apple-mobile-web-app-title", content: "SCENE" });
}

export function setUpParticipantPwa({ production, pathname }: { production: boolean; pathname: string }): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (!production) {
    // A worker left by a production build on this origin must not shadow the mock worker.
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        registrations.filter((registration) => registration.scope.endsWith(PARTICIPANT_SCOPE)).forEach((registration) => void registration.unregister()),
      )
      .catch(() => undefined);
    return;
  }
  if (!isParticipantPath(pathname)) return;
  addParticipantManifest();
  // `updateViaCache: "none"`: the browser asks the server for `sw.js` on every check, past any HTTP cache.
  void navigator.serviceWorker.register(WORKER_URL, { scope: PARTICIPANT_SCOPE, updateViaCache: "none" }).catch(() => undefined);
}
