import { useSyncExternalStore } from "react";

/**
 * #987, #1243: the browser's "this page can be installed" event, kept from page load so the participant
 * home can offer 설치 on a desktop browser and 홈 화면에 추가 on a phone. The browser fires it once, early, often before React draws the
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

function media(win: Window, query: string): boolean {
  return typeof win.matchMedia === "function" && win.matchMedia(query).matches;
}

export function isStandalone(win: Window): boolean {
  return media(win, "(display-mode: standalone)") || (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** A desktop browser (mouse pointer) not already running the installed app. */
export function isDesktopBrowser(win: Window = window): boolean {
  if (isStandalone(win)) return false;
  return media(win, "(hover: hover) and (pointer: fine)");
}

/** The KakaoTalk in-app browser: no 홈 화면에 추가 there, but it can hand the page to the phone's browser. */
export function isKakaoTalk(win: Window = window): boolean {
  return /KAKAOTALK/i.test(win.navigator.userAgent);
}

/** iPhone or iPad (iPadOS says Macintosh but has touch): 홈 화면에 추가 lives in the share menu. */
export function isIos(win: Window = window): boolean {
  const agent = win.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && win.navigator.maxTouchPoints > 1);
}

/**
 * What the hint offers here (#1243): the browser's own dialog (`prompt`, desktop `설치` or a phone's
 * 추가), the share-menu steps on iOS (`ios`), or opening the page in the phone's browser from KakaoTalk
 * (`kakao`). Nothing inside the installed app, or where none of them works.
 */
export type InstallKind = "desktop" | "prompt" | "ios" | "kakao";

function kindHere(win: Window = window): InstallKind | null {
  if (isStandalone(win)) return null;
  if (isKakaoTalk(win)) return "kakao";
  if (pending) return isDesktopBrowser(win) ? "desktop" : "prompt";
  if (isIos(win)) return "ios";
  return null;
}

/** `kakaotalk://web/openExternal`: KakaoTalk opens the address in the phone's default browser. */
export function openOutsideKakaoTalk(url: string = window.location.href): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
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

function snapshot(): InstallKind | null {
  if (dismissed === null) dismissed = readDismissed();
  return dismissed ? null : kindHere();
}

export function useInstallHint(): InstallKind | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** Tests only. */
export function resetInstallPromptForTest(): void {
  pending = null;
  dismissed = null;
  listening = false;
  listeners.clear();
}
