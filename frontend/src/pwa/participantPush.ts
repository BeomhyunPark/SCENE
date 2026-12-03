import { saveParticipantPushSubscription } from "../api/participantPush";
import { PARTICIPANT_SCOPE } from "./participantPwa";

/**
 * D7 (#582, DEC-097): web push through the B6 participant worker (`sw.js`, scope `/participate/`).
 * No second worker. Permission is asked only when the participant presses "알림 받기"
 * (`pushManager.subscribe` asks). iOS Safari has push only for a site added to the home screen; a
 * phone without push support, or without the worker (dev server), shows nothing.
 */
export type PushState = "unsupported" | "off" | "on" | "blocked";

function supported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  try {
    // Just registered on this visit (e.g. arrived through `/e/{code}`): wait briefly for it.
    const found =
      (await navigator.serviceWorker.getRegistration(PARTICIPANT_SCOPE)) ??
      (await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 3000))]));
    return found && found.scope.endsWith(PARTICIPANT_SCOPE) ? found : null;
  } catch {
    return null;
  }
}

async function current(): Promise<PushSubscription | null> {
  const found = await registration();
  if (!found) return null;
  try {
    return await found.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function pushState(): Promise<PushState> {
  if (!(await registration())) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return (await current()) && Notification.permission === "granted" ? "on" : "off";
}

function applicationServerKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(publicKey.length / 4) * 4, "=");
  const text = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** Asks for permission (the browser's own prompt), subscribes and saves on the server. */
export async function turnPushOn(publicKey: string): Promise<PushState> {
  const found = await registration();
  if (!found) return "unsupported";
  const key = applicationServerKey(publicKey);
  let subscription = await found.pushManager.getSubscription();
  // A subscription made with another server key cannot be used; make a new one.
  const oldKey = subscription?.options.applicationServerKey;
  if (subscription && oldKey && !sameKey(new Uint8Array(oldKey), key)) {
    await subscription.unsubscribe().catch(() => undefined);
    subscription = null;
  }
  if (!subscription) {
    try {
      subscription = await found.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch (error) {
      if (Notification.permission === "denied") return "blocked";
      throw error;
    }
  }
  await saveParticipantPushSubscription(subscription.toJSON());
  return "on";
}

/** Stops push on this phone: the browser subscription goes, so nothing arrives even if the server kept a row. */
export async function turnPushOff(): Promise<string | null> {
  const subscription = await current();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => undefined);
  return endpoint;
}

/**
 * Logout, a lost session or someone else signing in on this phone: the last person's push stops here.
 * Best effort and offline-safe (no server call; the server row goes with the session).
 */
export function forgetPushOnThisPhone(): void {
  forgetting = turnPushOff().catch(() => null);
}

/** The last forget; a sync waits for it so the next person never picks up the last one's subscription. */
let forgetting: Promise<unknown> = Promise.resolve();

/**
 * Once per screen: an existing subscription is saved again for this session, so the server has it
 * after a re-sign-in or a browser key rotation. Does nothing without one.
 */
export async function syncPushOnThisPhone(): Promise<void> {
  await forgetting;
  if (!supported() || Notification.permission !== "granted") return;
  const subscription = await current();
  if (subscription) await saveParticipantPushSubscription(subscription.toJSON());
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
