import type { ChatProposal } from "./sheetChat";

/**
 * 시트 AI 채팅 conversations kept on this device (DEC-162), so closing the panel, a reload or coming
 * back tomorrow keeps them. One per operator and event. An ask may name a participant, so it never
 * goes to the server or to another operator: signing out drops every conversation, a different
 * operator signing in drops the ones before, and one left alone for `KEEP_MS` goes too. Values read
 * from the sheet (a turn's preview) are not kept.
 */
const PREFIX = "scene.sheetChat.v1.";
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** The newest turns kept; the server is sent fewer (`HISTORY_SENT`). */
export const TURNS_KEPT = 50;

/** A turn as it is kept. `cols` and `base` are the sheet's columns and rows its formulas were written for. */
export type KeptTurn = {
  id: string;
  message: string;
  state: "ready" | "failed" | "applied";
  proposal?: ChatProposal;
  cols?: string[];
  base?: number;
  formulas?: { at: string; formula: string }[];
  tabName?: string;
  failure?: string;
};

/** The cells the model last wrote in a tab, and the sheet's columns their formulas were written for. */
export type MadeCells = { cells: string[][]; cols: string[] };

export type KeptChat = { turns: KeptTurn[]; made: [string, MadeCells][] };

type Saved = KeptChat & { savedAt: number };

const keyOf = (userId: string, eventId: string) => `${PREFIX}${userId}.${eventId}`;

function parse(raw: string | null, now: number): KeptChat | null {
  try {
    const saved = JSON.parse(raw ?? "") as Saved;
    if (typeof saved?.savedAt !== "number" || now - saved.savedAt > KEEP_MS) return null;
    if (!Array.isArray(saved.turns) || !Array.isArray(saved.made)) return null;
    return { turns: saved.turns, made: saved.made };
  } catch {
    return null;
  }
}

export function readKeptChat(userId: string, eventId: string, now = Date.now()): KeptChat | null {
  try {
    return parse(localStorage.getItem(keyOf(userId, eventId)), now);
  } catch {
    return null;
  }
}

export function keepChat(userId: string, eventId: string, chat: KeptChat, now = Date.now()): void {
  try {
    if (chat.turns.length === 0) localStorage.removeItem(keyOf(userId, eventId));
    else localStorage.setItem(keyOf(userId, eventId), JSON.stringify({ ...chat, turns: chat.turns.slice(-TURNS_KEPT), savedAt: now } satisfies Saved));
  } catch {
    // Storage full or refused: the conversation lasts as long as the screen.
  }
}

/** Drops conversations of other operators and old ones; with no operator (signing out), all of them. */
export function dropKeptChats(keepUserId: string | null, now = Date.now()): void {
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
