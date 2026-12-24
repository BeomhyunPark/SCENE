/**
 * The operator's last touch, click or key on the page (#1406). Operator requests made within a minute
 * of it say so (`X-Scene-Input`), which keeps the passkey lock from closing while someone works; a
 * screen that refreshes by itself sends nothing, so a screen left open locks after 30 minutes.
 */
export const INPUT_HEADER = "X-Scene-Input";

const RECENT_MS = 60_000;

let lastInput = Date.now();
let listening = false;

export function lastInputAt(): number {
  return lastInput;
}

export function noteInput(): void {
  lastInput = Date.now();
}

/** Starts listening once. */
export function watchOperatorInput(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"] as const) {
    window.addEventListener(type, noteInput, { passive: true, capture: true });
  }
}

export function inputIsRecent(now = Date.now()): boolean {
  return now - lastInput < RECENT_MS;
}

/** Sent when an operator request answered PASSKEY_REQUIRED: the gate shows the lock screen. */
export const PASSKEY_REQUIRED_EVENT = "scene:passkey-required";
