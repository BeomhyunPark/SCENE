import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { ParticipantMe } from "../../api/participant";
import type { ParticipantHome } from "../../api/participantHome";
import { queryKeys } from "../../api/queryKeys";
import { DEFAULT_TIME_ZONE, startOfDayMs } from "../eventTimeZone";

/**
 * B6 오프라인 보기 (#549). The last participant answers this phone received — home, 일정, 공지 (list and
 * the notices the person opened), 도착 QR — are kept in localStorage so the screen still opens when the
 * server cannot be reached. Only reads the participant already sees are kept; 내 조·숙소·알림함·내 정보
 * are not. One snapshot per phone: signing in, logging out, a lost session or another participant on
 * the same phone removes it. The server stays the judge of the session: nothing here opens a session,
 * it only redraws the last screen while the server is out of reach.
 */
const SNAPSHOT_KEY = "scene.participant.offline.v1";
/** The event whose home was opened last, for the home-screen start address `/participate/`. Not personal. */
const LAST_EVENT_KEY = "scene.participant.lastEvent";
/** The last short address `/e/{code}` this phone resolved and its event (#669). Public, not personal. */
const LAST_ENTRY_KEY = "scene.participant.lastEntry";
const MAX_NOTICE_DETAILS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Kept like the participant session (DEC-078 §3): until 0:00 on the 8th day after the end date (Seoul). */
const KEEP_DAYS_AFTER_END = 8;

type Entry = { key: QueryKey; data: unknown; at: number };

type Snapshot = {
  v: 1;
  eventId: string;
  participantId: string;
  me: ParticipantMe;
  /** Phone time of the last answer from the server (a saved read or a good `updates`). */
  savedAt: number;
  entries: Entry[];
};

export type RestoredSnapshot = { me: ParticipantMe; savedAt: number };

/** The reads that are saved: each is shown to this participant on their own screen. */
function savedPrefixes(eventId: string): QueryKey[] {
  return [
    queryKeys.participantHome(eventId),
    queryKeys.participantSchedule(eventId),
    queryKeys.participantNotices(eventId),
    queryKeys.participantCheckIn(eventId),
  ];
}

function startsWith(key: QueryKey, prefix: QueryKey): boolean {
  return prefix.every((part, index) => key[index] === part);
}

function isSaved(eventId: string, key: QueryKey): boolean {
  return savedPrefixes(eventId).some((prefix) => startsWith(key, prefix));
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function read(): Snapshot | null {
  try {
    const raw = storage()?.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Snapshot>;
    if (
      value.v !== 1 ||
      typeof value.eventId !== "string" ||
      typeof value.participantId !== "string" ||
      typeof value.savedAt !== "number" ||
      !value.me ||
      !Array.isArray(value.entries)
    ) {
      return null;
    }
    return value as Snapshot;
  } catch {
    return null;
  }
}

function write(snapshot: Snapshot): void {
  try {
    storage()?.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Full or blocked storage: the screen works as before, only the offline copy is missing.
    clearOfflineSnapshot();
  }
}

/** Logout, a lost session, a new sign-in: nothing of the last participant stays on the phone. */
export function clearOfflineSnapshot(): void {
  try {
    storage()?.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export function rememberLastEvent(eventId: string): void {
  try {
    storage()?.setItem(LAST_EVENT_KEY, eventId);
  } catch {
    // ignore
  }
}

export function rememberEntry(code: string, eventId: string): void {
  try {
    storage()?.setItem(LAST_ENTRY_KEY, JSON.stringify({ code, eventId }));
  } catch {
    // ignore
  }
}

/** The event of `/e/{code}` when this phone resolved that code last, for opening it with no connection. */
export function entryEvent(code: string): string | null {
  try {
    const value = JSON.parse(storage()?.getItem(LAST_ENTRY_KEY) ?? "null") as { code?: unknown; eventId?: unknown } | null;
    return value?.code === code && typeof value.eventId === "string" ? value.eventId : null;
  } catch {
    return null;
  }
}

export function lastEvent(): string | null {
  try {
    return storage()?.getItem(LAST_EVENT_KEY) ?? null;
  } catch {
    return null;
  }
}

/**
 * 0:00 in the event zone (DEC-131, Seoul by default) on the 8th day after `endDate` (yyyy-mm-dd), as
 * phone time. Null when there is no end date.
 */
export function keepUntil(endDate: string | null | undefined, timeZone: string = DEFAULT_TIME_ZONE): number | null {
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
  const endMidnight = startOfDayMs(endDate, timeZone);
  return Number.isNaN(endMidnight) ? null : endMidnight + KEEP_DAYS_AFTER_END * DAY_MS;
}

function expired(snapshot: Snapshot, now: number): boolean {
  const home = snapshot.entries.find((entry) => startsWith(entry.key, queryKeys.participantHome(snapshot.eventId)));
  const event = (home?.data as ParticipantHome | undefined)?.event;
  const until = keepUntil(event?.endDate, event?.timeZone);
  return until !== null && now >= until;
}

function collect(queryClient: QueryClient, eventId: string): Entry[] {
  const entries: Entry[] = [];
  const details: Entry[] = [];
  const detailPrefix = [...queryKeys.participantNotices(eventId), "detail"];
  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.participantAll })) {
    const { status, data, dataUpdatedAt } = query.state;
    if (status !== "success" || data === undefined || !isSaved(eventId, query.queryKey)) continue;
    const entry = { key: query.queryKey, data, at: dataUpdatedAt };
    if (startsWith(query.queryKey, detailPrefix)) details.push(entry);
    else entries.push(entry);
  }
  details.sort((a, b) => b.at - a.at);
  return [...entries, ...details.slice(0, MAX_NOTICE_DETAILS)];
}

/**
 * While the participant is signed in and online: keep the snapshot in step with the saved reads.
 * Removes a snapshot that belongs to someone else first. Returns the stop function.
 */
export function startOfflineSaving(queryClient: QueryClient, me: ParticipantMe, eventId: string): () => void {
  const current = read();
  if (current && current.participantId !== me.participantId) clearOfflineSnapshot();
  rememberLastEvent(eventId);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    const entries = collect(queryClient, eventId);
    if (entries.length === 0) return;
    const latest = Math.max(...entries.map((entry) => entry.at), read()?.savedAt ?? 0);
    write({ v: 1, eventId, participantId: me.participantId, me, savedAt: latest, entries });
  };
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (!isSaved(eventId, event.query.queryKey)) return;
    if (timer === null) timer = setTimeout(save, 300);
  });
  save();
  return () => {
    unsubscribe();
    if (timer !== null) {
      clearTimeout(timer);
      save();
    }
  };
}

/** A good `updates` answer: the saved screen was still current at this time. */
export function touchOfflineSnapshot(participantId: string, at: number): void {
  const current = read();
  if (!current || current.participantId !== participantId || current.savedAt >= at) return;
  write({ ...current, savedAt: at });
}

/**
 * The server could not be reached: put the saved reads of this event back into the query cache so the
 * participant screen draws from them. Null when there is nothing for this event, or it has expired.
 */
export function restoreOfflineSnapshot(queryClient: QueryClient, eventId: string, now = Date.now()): RestoredSnapshot | null {
  const snapshot = read();
  if (!snapshot || snapshot.eventId !== eventId) return null;
  if (expired(snapshot, now)) {
    clearOfflineSnapshot();
    return null;
  }
  for (const entry of snapshot.entries) {
    if (!isSaved(eventId, entry.key)) continue;
    queryClient.setQueryData(entry.key, entry.data, { updatedAt: entry.at });
  }
  return { me: snapshot.me, savedAt: snapshot.savedAt };
}
