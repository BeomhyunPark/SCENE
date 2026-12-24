import { deleteOperatorPushSubscription, saveOperatorPushSubscription } from "../api/operatorPush";

/**
 * #1214: operator web push through its own worker (`/operator-sw.js`, scope `/events/`). The worker is
 * registered when the operator turns push on; permission is asked then too. iOS Safari has push only
 * for a site added to the home screen.
 */
export const OPERATOR_SW_URL = "/operator-sw.js";
export const OPERATOR_SW_SCOPE = "/events/";

export type OperatorPushState = "unsupported" | "off" | "on" | "blocked";

function supported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function existing(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  try {
    return (await navigator.serviceWorker.getRegistration(OPERATOR_SW_SCOPE)) ?? null;
  } catch {
    return null;
  }
}

async function current(): Promise<PushSubscription | null> {
  const found = await existing();
  if (!found) return null;
  try {
    return await found.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/** This browser's operator push address, or null without one: 다른 기기 모두 로그아웃 keeps it. */
export async function currentOperatorPushEndpoint(): Promise<string | null> {
  return (await current())?.endpoint ?? null;
}

export async function operatorPushState(): Promise<OperatorPushState> {
  if (!supported()) return "unsupported";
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

/** Registers the worker, asks for permission (the browser's prompt), subscribes and saves on the server. */
export async function turnOperatorPushOn(publicKey: string): Promise<OperatorPushState> {
  if (!supported()) return "unsupported";
  await navigator.serviceWorker.register(OPERATOR_SW_URL, { scope: OPERATOR_SW_SCOPE, updateViaCache: "none" });
  const ready = (await navigator.serviceWorker.getRegistration(OPERATOR_SW_SCOPE)) ?? null;
  if (!ready) return "unsupported";
  const key = applicationServerKey(publicKey);
  let subscription = await ready.pushManager.getSubscription();
  const oldKey = subscription?.options.applicationServerKey;
  if (subscription && oldKey && !sameKey(new Uint8Array(oldKey), key)) {
    await subscription.unsubscribe().catch(() => undefined);
    subscription = null;
  }
  if (!subscription) {
    try {
      subscription = await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch (error) {
      if (Notification.permission === "denied") return "blocked";
      throw error;
    }
  }
  await saveOperatorPushSubscription(subscription.toJSON());
  return "on";
}

/** Stops push on this browser and removes the server row. Best effort; also called before logout. */
export async function turnOperatorPushOff(): Promise<void> {
  const subscription = await current();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => undefined);
  await deleteOperatorPushSubscription(endpoint).catch(() => undefined);
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
