import { useSyncExternalStore } from "react";

/**
 * #987: the browser's "this page can be installed" event, kept from page load so the participant home
 * can offer 설치 on a desktop browser. The browser fires it once, early, often before React draws the
 * home, so the listener is set up in main.tsx and the event waits here.
 */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

const DISMISSED_KEY = "scene.installHint.dismissed";

let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let listening = false;

function changed(next: InstallPromptEvent | null): void {
  pending = next;
  listeners.forEach((listener) => listener());
}

export function listenForInstallPrompt(win: Window = window): void {
  if (listening) return;
  listening = true;
  win.addEventListener("beforeinstallprompt", (event) => {
    // Keep the event for our own button; the browser's own address-bar install stays as it is.
    event.preventDefault();
    changed(event as InstallPromptEvent);
  });
  win.addEventListener("appinstalled", () => changed(null));
}

/** A desktop browser (mouse pointer) not already running the installed app. */
export function isDesktopBrowser(win: Window = window): boolean {
  const media = (query: string) => typeof win.matchMedia === "function" && win.matchMedia(query).matches;
  if (media("(display-mode: standalone)")) return false;
  return media("(hover: hover) and (pointer: fine)");
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

let dismissed: boolean | null = null;

export function dismissInstallHint(): void {
  dismissed = true;
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // The hint still goes away for this visit.
  }
  listeners.forEach((listener) => listener());
}

/** Shows the browser's install dialog; the hint goes away either way (the event works once). */
export async function promptInstall(): Promise<void> {
  const event = pending;
  if (!event) return;
  changed(null);
  await event.prompt().catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): boolean {
  if (dismissed === null) dismissed = readDismissed();
  return pending !== null && !dismissed && isDesktopBrowser();
}

export function useInstallHint(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/** Tests only. */
export function resetInstallPromptForTest(): void {
  pending = null;
  dismissed = null;
  listening = false;
  listeners.clear();
}
