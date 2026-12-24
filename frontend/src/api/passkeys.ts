import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { apiRequest } from "./client";

export type PasskeyState = "SETUP" | "CONFIRM" | "OK";

export type PasskeyStatus = {
  state: PasskeyState;
  required: boolean;
  idleMinutes: number;
  passkeys: { id: string; label: string | null; createdAt: string; lastUsedAt: string | null }[];
};

export function getPasskeys(signal?: AbortSignal): Promise<PasskeyStatus> {
  return apiRequest<PasskeyStatus>("/api/v1/operator/passkeys", { signal });
}

export function passkeysWork(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
}

/** Registers this device's passkey: the device asks for a fingerprint, face or screen lock. */
export async function registerPasskey(): Promise<PasskeyStatus> {
  const options = await apiRequest<{ publicKey: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(
    "/api/v1/operator/passkeys/registration/options",
    { method: "POST" },
  );
  const credential = await startRegistration({ optionsJSON: options.publicKey });
  return apiRequest<PasskeyStatus>("/api/v1/operator/passkeys/registration", {
    method: "POST",
    body: { credential, label: deviceLabel(navigator.userAgent) },
  });
}

/** Unlocks the session with a passkey of this account. */
export async function confirmPasskey(): Promise<PasskeyStatus> {
  const options = await apiRequest<{ publicKey: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>(
    "/api/v1/operator/passkeys/confirmation/options",
    { method: "POST" },
  );
  const credential = await startAuthentication({ optionsJSON: options.publicKey });
  return apiRequest<PasskeyStatus>("/api/v1/operator/passkeys/confirmation", {
    method: "POST",
    body: { credential },
  });
}

/** A short name for the device, so the operator can tell their keys apart. Never the full agent. */
export function deviceLabel(userAgent: string): string | null {
  if (/iPhone/.test(userAgent)) return "iPhone";
  if (/iPad/.test(userAgent)) return "iPad";
  if (/Android/.test(userAgent)) return "Android";
  if (/Windows/.test(userAgent)) return "Windows";
  if (/Macintosh|Mac OS X/.test(userAgent)) return "Mac";
  if (/CrOS/.test(userAgent)) return "Chromebook";
  if (/Linux/.test(userAgent)) return "Linux";
  return null;
}
