import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 큐시트 of one schedule item (DEC-177, backend/docs/api.md "큐시트"). The whole list is saved at once with
 * `expectedVersion`. No cue has a clock of its own: `cueTimes` works them out from the item's start.
 */
export const CUES_MAX = 60;
export const CUE_TITLE_MAX = 60;
export const CUE_PERSON_MAX = 40;
export const CUE_NOTE_MAX = 200;
export const CUE_MINUTES_MAX = 300;

export type Cue = {
  cueId: string;
  title: string;
  person: string;
  minutes: number;
  note: string;
  /** Epoch ms when it really started, while the item runs. */
  startedAt: number | null;
};

export type CueSheet = {
  version: number;
  cues: Cue[];
  /** The server's clock minus this device's, so every phone counts the same minutes. */
  clockOffset: number;
};

const path = (eventId: string, itemId: string) => `/api/v1/operator/events/${eventId}/schedule/items/${itemId}/cues`;

export function getCueSheet(eventId: string, itemId: string, signal?: AbortSignal): Promise<CueSheet> {
  return apiRequest<unknown>(path(eventId, itemId), { signal }).then(parse);
}

export function saveCueSheet(eventId: string, itemId: string, expectedVersion: number, cues: readonly Cue[]): Promise<CueSheet> {
  return apiRequest<unknown>(path(eventId, itemId), {
    method: "PUT",
    body: { expectedVersion, cues: cues.map(({ cueId, title, person, minutes, note }) => ({ cueId, title, person, minutes, note })) },
  }).then(parse);
}

/** Moves the running cue: `from` is what this screen saw running, null for none. */
export function moveCurrentCue(eventId: string, itemId: string, from: string | null, to: string | null): Promise<CueSheet> {
  return apiRequest<unknown>(`${path(eventId, itemId)}/current`, { method: "POST", body: { from, to } }).then(parse);
}

export function newCue(title: string, minutes: number): Cue {
  return { cueId: crypto.randomUUID(), title, person: "", minutes, note: "", startedAt: null };
}

function parse(value: unknown): CueSheet {
  if (!isRecord(value) || typeof value.version !== "number" || !Array.isArray(value.cues)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  const serverTime = typeof value.serverTime === "string" ? Date.parse(value.serverTime) : Number.NaN;
  return {
    version: value.version,
    clockOffset: Number.isNaN(serverTime) ? 0 : serverTime - Date.now(),
    cues: value.cues.flatMap((cue) =>
      isRecord(cue) && typeof cue.cueId === "string" && typeof cue.title === "string" && typeof cue.minutes === "number"
        ? [
            {
              cueId: cue.cueId,
              title: cue.title,
              person: typeof cue.person === "string" ? cue.person : "",
              minutes: cue.minutes,
              note: typeof cue.note === "string" ? cue.note : "",
              startedAt: typeof cue.startedAt === "string" ? Date.parse(cue.startedAt) : null,
            },
          ]
        : [],
    ),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
