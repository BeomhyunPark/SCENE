import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { clearAsk, keepAskOutcome, sendAsk, type AskOutcome, type AskTalk, type AskTurn } from "../api/ask";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { AI_CREDITS_EXHAUSTED_TEXT } from "./aiCredits";
import { AskContext, AskFailure, AskSheetContext, sheetAsks, type Ask, type AskSheet } from "./askContext";

/** One event's window. Another event, or none, starts with a closed one. */
type Held = {
  eventId: string | null;
  open: boolean;
  draft: string;
  asking: string | null;
  failure: string | null;
  unfolded: ReadonlySet<string>;
  making: string | null;
  makeFailure: { turnId: string; text: string } | null;
};

const closed = (eventId: string | null): Held => ({
  eventId,
  open: false,
  draft: "",
  asking: null,
  failure: null,
  unfolded: new Set(),
  making: null,
  makeFailure: null,
});

/**
 * AI에게 묻기 (DEC-193, #1524): the conversation's state above every operator screen, so going from one screen to
 * another keeps the window as it was. The turns themselves are on the server; here they live in the query cache.
 */
export function AskProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const eventId = eventOf(pathname);
  const [state, setState] = useState(() => closed(eventId));
  let held = state;
  if (held.eventId !== eventId) {
    held = closed(eventId);
    setState(held);
  }
  const [sheet, setSheet] = useState<AskSheet | null>(null);
  const latestSheet = useRef<AskSheet | null>(null);
  /** Waits for 참가 현황 to open. */
  const wanted = useRef<{ eventId: string | null; turn: AskTurn } | null>(null);
  const place = useRef<{ scroll: number | null; fresh: boolean }>({ scroll: null, fresh: false });
  const places = useMemo(
    () => ({
      readPlace: () => place.current.scroll,
      keepPlace: (scroll: number | null) => {
        place.current.scroll = scroll;
      },
      takeFresh: () => {
        const { fresh } = place.current;
        place.current.fresh = false;
        return fresh;
      },
    }),
    [],
  );

  /** An answer that comes after leaving the event changes nothing here. */
  const change = useCallback(
    (patch: Partial<Held>) => setState((before) => (before.eventId === eventId ? { ...before, ...patch } : before)),
    [eventId],
  );

  const setTurns = useCallback(
    async (next: (turns: AskTurn[]) => AskTurn[]) => {
      const key = queryKeys.ask(eventId ?? "");
      // A read already on its way would bring the conversation from before.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<AskTalk>(key, (old) => (old ? { ...old, turns: next(old.turns) } : old));
    },
    [eventId, queryClient],
  );

  const keep = useCallback(
    (turnId: string, outcome: AskOutcome) => {
      if (!eventId) return;
      void setTurns((turns) => turns.map((turn) => (turn.turnId === turnId ? { ...turn, outcome } : turn)));
      const save = () => keepAskOutcome(eventId, turnId, outcome);
      // The change itself is made; only its note in the conversation is not there next time.
      save().catch(save).catch(() => undefined);
    },
    [eventId, setTurns],
  );

  const refreshCredits = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: queryKeys.aiCredits(eventId ?? "") }),
    [eventId, queryClient],
  );

  const makeOn = useCallback(
    async (on: AskSheet, turn: AskTurn) => {
      wanted.current = null;
      change({ making: turn.turnId, makeFailure: null });
      on.show();
      const turns = queryClient.getQueryData<AskTalk>(queryKeys.ask(eventId ?? ""))?.turns ?? [];
      try {
        const made = await on.ask(turn.text, sheetAsks(turns.filter((other) => other.turnId !== turn.turnId)));
        keep(turn.turnId, { sheet: made });
      } catch (error) {
        change({ makeFailure: { turnId: turn.turnId, text: failureText(error, "만들지 못했어요. 다시 해 주세요.") } });
      } finally {
        change({ making: null });
        refreshCredits();
      }
    },
    [change, eventId, keep, queryClient, refreshCredits],
  );

  const lend = useCallback(
    (next: AskSheet | null) => {
      latestSheet.current = next;
      setSheet(next);
      if (next && wanted.current?.eventId === eventId) void makeOn(next, wanted.current.turn);
    },
    [eventId, makeOn],
  );

  const make = useCallback(
    (turn: AskTurn) => {
      if (latestSheet.current) {
        void makeOn(latestSheet.current, turn);
        return;
      }
      wanted.current = { eventId, turn };
      change({ makeFailure: null });
      void navigate(`/events/${eventId}/participants`);
    },
    [change, eventId, makeOn, navigate],
  );

  const { asking } = held;
  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!eventId || asking !== null || text === "") return;
      place.current.scroll = null;
      change({ asking: text, failure: null, draft: "" });
      void (async () => {
        try {
          const turn = await sendAsk(eventId, { text, sheetOpen: latestSheet.current?.showing ?? false });
          await setTurns((turns) => [...turns.filter((other) => other.turnId !== turn.turnId), turn]);
          change({ asking: null });
          if (turn.answer.kind === "SHEET" && latestSheet.current) void makeOn(latestSheet.current, turn);
        } catch (error) {
          change({ asking: null, failure: failureText(error, "답을 받지 못했어요. 다시 보내 주세요."), draft: text });
        } finally {
          refreshCredits();
        }
      })();
    },
    [asking, change, eventId, makeOn, refreshCredits, setTurns],
  );

  const setOpen = useCallback(
    (open: boolean) => {
      place.current = { scroll: null, fresh: open };
      change(open ? { open } : { open, failure: null });
      // Another device may have gone on with it.
      if (open) void queryClient.invalidateQueries({ queryKey: queryKeys.ask(eventId ?? "") });
    },
    [change, eventId, queryClient],
  );

  const startOver = useCallback(async () => {
    if (!eventId) return;
    await clearAsk(eventId);
    await setTurns(() => []);
    place.current.scroll = null;
    change({ failure: null, makeFailure: null, unfolded: new Set() });
  }, [change, eventId, setTurns]);

  const setDraft = useCallback((draft: string) => change({ draft, failure: null }), [change]);
  const unfold = useCallback(
    (turnId: string) => setState((before) => ({ ...before, unfolded: new Set([...before.unfolded, turnId]) })),
    [],
  );

  const value = useMemo<Ask>(
    () => ({
      eventId: held.eventId,
      open: held.open,
      setOpen,
      draft: held.draft,
      setDraft,
      asking: held.asking,
      failure: held.failure,
      send,
      keep,
      startOver,
      unfolded: held.unfolded,
      unfold,
      sheet,
      making: held.making,
      makeFailure: held.makeFailure,
      make,
      ...places,
    }),
    [held, keep, make, places, send, setDraft, setOpen, sheet, startOver, unfold],
  );

  return (
    <AskSheetContext.Provider value={lend}>
      <AskContext.Provider value={value}>{children}</AskContext.Provider>
    </AskSheetContext.Provider>
  );
}

/** By the address, not the screen: a screen still loading keeps the window. */
function eventOf(pathname: string): string | null {
  const id = /^\/events\/([^/]+)/.exec(pathname)?.[1];
  return id && id !== "new" ? id : null;
}

function failureText(error: unknown, otherwise: string): string {
  if (isApiError(error, "AI_CREDITS_EXHAUSTED")) return AI_CREDITS_EXHAUSTED_TEXT;
  if (isApiError(error, "AI_DAILY_LIMIT")) return "오늘은 더 물어볼 수 없어요.";
  if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) return "끝난 행사에서는 할 수 없어요.";
  if (error instanceof AskFailure) return error.message;
  return otherwise;
}
