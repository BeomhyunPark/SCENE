/**
 * B6 (#549): home-screen install and the offline shell, for participant pages only. Operator pages get
 * no service worker; their own install manifest is `operatorPwa.ts` (#986). Production build only: the
 * dev server's MSW mock worker (`mockServiceWorker.js`, scope `/`) would lose `/participate/` pages to
 * a narrower worker.
 */
export const PARTICIPANT_SCOPE = "/participate/";
/**
 * The short address `/e/{code}` (#555) is the one people get in the group chat. The same worker also
 * covers it (#669), so with no connection the page still opens and goes to the saved event home
 * instead of the browser's offline error.
 */
export const ENTRY_SCOPE = "/e/";
const WORKER_URL = "/sw.js";

export function isParticipantPath(pathname: string): boolean {
  return pathname === "/participate" || pathname.startsWith(PARTICIPANT_SCOPE);
}

/**
 * Manifest and theme color, added to participant pages only. The tab and iOS icons are in `index.html`
 * for every page (#778); the iOS icon is added here only if that link is missing.
 */
export function addParticipantManifest(doc: Document = document): void {
  if (doc.querySelector('link[rel="manifest"]')) return;
  const add = (tag: "link" | "meta", attrs: Record<string, string>) => {
    const element = doc.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    doc.head.appendChild(element);
  };
  add("link", { rel: "manifest", href: "/manifest.webmanifest" });
  if (!doc.querySelector('link[rel="apple-touch-icon"]')) add("link", { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png?v=3" });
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
        registrations
          .filter((registration) => [PARTICIPANT_SCOPE, ENTRY_SCOPE].some((scope) => registration.scope.endsWith(scope)))
          .forEach((registration) => void registration.unregister()),
      )
      .catch(() => undefined);
    return;
  }
  const entry = pathname.startsWith(ENTRY_SCOPE);
  if (!isParticipantPath(pathname) && !entry) return;
  // The manifest's scope is `/participate/`: the short address only gets the worker.
  if (!entry) addParticipantManifest();
  // `updateViaCache: "none"`: the browser asks the server for `sw.js` on every check, past any HTTP cache.
  for (const scope of [PARTICIPANT_SCOPE, ENTRY_SCOPE]) {
    void navigator.serviceWorker.register(WORKER_URL, { scope, updateViaCache: "none" }).catch(() => undefined);
  }
}
