import { createContext, useContext, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAsk, type AskOutcome, type AskTurn, type SheetOutcome } from "../api/ask";
import { queryKeys } from "../api/queryKeys";
import type { PreviewCell } from "./applicantTable/sheetChat";

/** Its message is for the operator. */
export class AskFailure extends Error {}

/** An ask about the sheet with what it made, oldest first. */
export type SheetAsk = { message: string; made: SheetOutcome };

/**
 * What 참가 현황 lends to AI에게 묻기 (DEC-193) while it is on the screen: the sheet, which only the screen can read
 * and change. `before` are the conversation's asks about the sheet.
 */
export type AskSheet = {
  /** The sheet itself is on the screen, not the list or the counts. */
  showing: boolean;
  show: () => void;
  /** Throws AskFailure or the server's error. */
  ask: (message: string, before: SheetAsk[]) => Promise<SheetOutcome>;
  /** What it would put on the sheet as it is now. */
  shown: (made: SheetOutcome, before: SheetAsk[]) => { preview: PreviewCell[][]; formulas: { at: string; formula: string }[]; tabName: string };
  /** Writes it; a text says why not. */
  apply: (made: SheetOutcome, before: SheetAsk[]) => SheetOutcome | string;
};

export type Ask = {
  /** The event on the screen, by its address; null outside an event. */
  eventId: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  draft: string;
  setDraft: (draft: string) => void;
  /** The text waiting for its answer. */
  asking: string | null;
  failure: string | null;
  send: (text: string) => void;
  keep: (turnId: string, outcome: AskOutcome) => void;
  startOver: () => Promise<void>;
  /** Turns whose long list is open. */
  unfolded: ReadonlySet<string>;
  unfold: (turnId: string) => void;
  sheet: AskSheet | null;
  /** The turn the sheet's AI is working on. */
  making: string | null;
  makeFailure: { turnId: string; text: string } | null;
  /** Makes it on the sheet, going to 참가 현황 first when it is not there. */
  make: (turn: AskTurn) => void;
  /** Every screen draws its own window, so where the reader is comes from here. Null: at the newest turn. */
  readPlace: () => number | null;
  keepPlace: (scroll: number | null) => void;
  /** True once after the press that opened the window. */
  takeFresh: () => boolean;
};

export const AskContext = createContext<Ask | null>(null);

/** Null outside the operator screens. */
export function useAsk(): Ask | null {
  return useContext(AskContext);
}

/** Apart from AskContext, so 참가 현황 does not draw itself again with the conversation. */
export const AskSheetContext = createContext<(sheet: AskSheet | null) => void>(() => undefined);

/** `sheet`: null when this operator or this screen cannot change the sheet. */
export function useLendSheet(sheet: AskSheet | null): void {
  const lend = useContext(AskSheetContext);
  useEffect(() => lend(sheet), [lend, sheet]);
  useEffect(() => () => lend(null), [lend]);
}

export function useAskTalk(eventId: string | null) {
  return useQuery({
    queryKey: queryKeys.ask(eventId ?? ""),
    queryFn: ({ signal }) => getAsk(eventId ?? "", signal),
    enabled: eventId !== null,
    // Every screen draws the icon; opening the window reads the conversation again.
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function sheetAsks(turns: readonly AskTurn[]): SheetAsk[] {
  return turns.flatMap((turn) => (turn.outcome?.sheet ? [{ message: turn.text, made: turn.outcome.sheet }] : []));
}
