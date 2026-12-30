import type { Answers } from "./matchRoster";
import type { RosterPerson } from "./rosterText";

/**
 * The pasted roster kept on this device (DEC-182): it names people who never gave us anything, so it does not go to
 * the server, to the AI or to another operator. One per operator and event, like the sheet AI's conversations
 * (DEC-162): signing out drops it, a different operator signing in drops the ones before, and 30 days alone does too.
 */
const PREFIX = "scene.missingRoster.v1.";
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export type KeptRoster = { people: RosterPerson[]; answers: Answers };
type Saved = KeptRoster & { savedAt: number };

const keyOf = (userId: string, eventId: string) => `${PREFIX}${userId}.${eventId}`;

function parse(raw: string | null, now: number): KeptRoster | null {
  try {
    const saved = JSON.parse(raw ?? "") as Saved;
    if (typeof saved?.savedAt !== "number" || now - saved.savedAt > KEEP_MS || !Array.isArray(saved.people)) return null;
    return { people: saved.people, answers: saved.answers ?? {} };
  } catch {
    return null;
  }
}

export function readKeptRoster(userId: string, eventId: string, now = Date.now()): KeptRoster | null {
  try {
    return parse(localStorage.getItem(keyOf(userId, eventId)), now);
  } catch {
    return null;
  }
}

export function keepRoster(userId: string, eventId: string, roster: KeptRoster | null, now = Date.now()): void {
  try {
    if (!roster || roster.people.length === 0) localStorage.removeItem(keyOf(userId, eventId));
    else localStorage.setItem(keyOf(userId, eventId), JSON.stringify({ ...roster, savedAt: now } satisfies Saved));
  } catch {
    // Storage full or refused: the roster lasts as long as the screen.
  }
}

/** Drops rosters of other operators and old ones; with no operator (signing out), all of them. */
export function dropKeptRosters(keepUserId: string | null, now = Date.now()): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key) => key?.startsWith(PREFIX));
    for (const key of keys as string[]) {
      const own = keepUserId !== null && key.startsWith(keyOf(keepUserId, ""));
      if (!own || !parse(localStorage.getItem(key), now)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing kept.
  }
}
