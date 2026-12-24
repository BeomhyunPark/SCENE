import { useCallback, useEffect, useState } from "react";
import { keepChat, readKeptChat, type KeptChat, type KeptTurn, type MadeCells } from "../../api/keptSheetChat";
import type { PreviewCell } from "./sheetChat";

export type Turn = Omit<KeptTurn, "state"> & {
  state: KeptTurn["state"] | "asking";
  /** What the turn showed when it was applied; it no longer follows the sheet. Not kept on the device. */
  preview?: PreviewCell[][];
};

export const ASK_FAILED = "답을 받지 못했어요. 잠시 뒤 다시 해 주세요.";

type Chat = { turns: Turn[]; made: ReadonlyMap<string, MadeCells> };

const NO_CHAT: Chat = { turns: [], made: new Map() };

/** A turn still being asked when the screen went away never gets its answer. */
function kept({ turns, made }: Chat): KeptChat {
  return {
    turns: turns.map((turn): KeptTurn => {
      const rest = { ...turn };
      delete rest.preview;
      return rest.state === "asking" ? { ...rest, state: "failed", failure: ASK_FAILED } : { ...rest, state: rest.state };
    }),
    made: [...made],
  };
}

function load(userId: string | null, eventId: string): Chat {
  const saved = userId ? readKeptChat(userId, eventId) : null;
  return saved ? { turns: saved.turns, made: new Map(saved.made) } : NO_CHAT;
}

/**
 * The conversation of the 시트 AI 채팅 panel (DEC-162). It lives with the table, not the panel, so an
 * answer that arrives after the panel closed is there when it opens again, and it is kept on this device.
 */
export function useSheetChat(eventId: string, userId: string | null) {
  const owner = `${userId}.${eventId}`;
  const [held, setHeld] = useState(() => ({ owner, chat: load(userId, eventId) }));
  let current = held;
  if (held.owner !== owner) {
    current = { owner, chat: load(userId, eventId) };
    setHeld(current);
  }
  const { chat } = current;
  useEffect(() => {
    if (userId) keepChat(userId, eventId, kept(chat));
  }, [userId, eventId, chat]);

  const change = useCallback((next: (before: Chat) => Chat) => setHeld((before) => ({ ...before, chat: next(before.chat) })), []);
  const add = useCallback((turn: Turn) => change((before) => ({ ...before, turns: [...before.turns, turn] })), [change]);
  const update = useCallback(
    (id: string, patch: Partial<Turn>) =>
      change((before) => ({ ...before, turns: before.turns.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)) })),
    [change],
  );
  const setMade = useCallback(
    (tabId: string, cells: MadeCells) => change((before) => ({ ...before, made: new Map([...[...before.made].filter(([id]) => id !== tabId), [tabId, cells]]) })),
    [change],
  );
  const clear = useCallback(() => change(() => NO_CHAT), [change]);
  return { ...chat, add, update, setMade, clear };
}

export type SheetChat = ReturnType<typeof useSheetChat>;
