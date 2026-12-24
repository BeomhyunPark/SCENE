import type { FormField } from "../../api/forms";
import { prune, type RawAnswers } from "./answerModel";

/**
 * Answers typed on the public form, kept on this device until the person submits, so closing the
 * KakaoTalk window, going back, a reload or the trip to Kakao does not empty the form (#1420).
 * Only on this device (no server copy before consent), never 생년월일 or a consent tick, and gone
 * after submit or after `KEEP_MS`. Answers to questions or options the operator removed meanwhile
 * fall away through `prune`.
 */
const PREFIX = "scene.applyDraft.";
export const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

type Saved = { savedAt: number; values: RawAnswers };

const keyOf = (eventId: string, formId: string) => `${PREFIX}${eventId}.${formId}`;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isConsent(field: FormField): boolean {
  return field.answerType === "YES_NO" && field.config.style === "CONSENT";
}

function hasAnswer(values: RawAnswers): boolean {
  return Object.values(values).some((answer) =>
    Object.values(answer ?? {}).some((value) => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "")),
  );
}

/** The kept answers for this form, fitted to its questions as they are now, or null. */
export function loadAnswers(eventId: string, formId: string, fields: FormField[], now = Date.now()): RawAnswers | null {
  const store = storage();
  if (!store) return null;
  forgetExpired(store, now);
  try {
    const raw = store.getItem(keyOf(eventId, formId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (typeof saved?.savedAt !== "number" || typeof saved.values !== "object" || saved.values === null) return null;
    const values = prune(fields, saved.values);
    return hasAnswer(values) ? values : null;
  } catch {
    return null;
  }
}

/** Keeps the answers as typed; consent ticks are left out so each person agrees on their own. */
export function saveAnswers(eventId: string, formId: string, fields: FormField[], values: RawAnswers, now = Date.now()) {
  const store = storage();
  if (!store) return;
  const consents = new Set(fields.filter(isConsent).map((field) => field.fieldId));
  const kept: RawAnswers = {};
  for (const [fieldId, answer] of Object.entries(values)) {
    if (!consents.has(fieldId)) kept[fieldId] = answer;
  }
  try {
    if (hasAnswer(kept)) store.setItem(keyOf(eventId, formId), JSON.stringify({ savedAt: now, values: kept } satisfies Saved));
    else store.removeItem(keyOf(eventId, formId));
  } catch {
    // Storage full or refused (private mode): the form still works, only without keeping answers.
  }
}

export function forgetAnswers(eventId: string, formId: string) {
  try {
    storage()?.removeItem(keyOf(eventId, formId));
  } catch {
    // Nothing kept.
  }
}

function forgetExpired(store: Storage, now: number) {
  try {
    const stale: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        const saved = JSON.parse(store.getItem(key) ?? "") as Saved;
        if (typeof saved?.savedAt !== "number" || now - saved.savedAt > KEEP_MS) stale.push(key);
      } catch {
        stale.push(key);
      }
    }
    for (const key of stale) store.removeItem(key);
  } catch {
    // Storage not readable.
  }
}
