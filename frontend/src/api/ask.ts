import { apiRequest } from "./client";
import { ApiError } from "./errors";
import { readSteps, type NextStep } from "./nextSteps";
import { readPreview, type OneLineChange, type OneLinePreview } from "./oneLine";
import type { ChatProposal } from "./sheetChat";

/**
 * AI에게 묻기 (DEC-193, #1524, api.md "AI에게 묻기"): one conversation per operator and event, kept on the server so
 * it is there after signing out and on another device. Answers are made on the server from what the operator's
 * own screens show; the words and the numbers come ready, this side only draws them.
 */
export type AskTo = { screen: string; id: string | null };

export type AskFact = { value: string; label: string; meta: string | null };
export type AskCard = { title: string; lines: { label: string; value: string }[]; to: AskTo | null };
export type AskRow = { title: string; meta: string | null; late: boolean; to: AskTo | null };
export type AskTable = { head: string[]; rows: string[][] };

export type AskAnswer = {
  /**
   * FOUND: what was looked up. TOLD: words only. CHANGE: 참가자 빠른 수정 to look over. NEXT: 지금 할 일 in the AI's
   * order. SHEET: 참가 현황 시트, made by the screen that has the sheet open.
   */
  kind: "FOUND" | "TOLD" | "CHANGE" | "NEXT" | "SHEET";
  say: string | null;
  fact: AskFact | null;
  cards: AskCard[];
  rows: AskRow[];
  table: AskTable | null;
  change: OneLinePreview | null;
  steps: NextStep[];
  /** The screen that shows the same as the fact, the rows or the table. */
  to: AskTo | null;
};

/** What was done with a CHANGE. */
export type ChangeOutcome = {
  /** After a choice, or the people left over; absent: as it was answered. Null: nothing left to look over. */
  preview?: OneLinePreview | null;
  done?: { text: string; undo: OneLineChange[]; rides: boolean; rooms: boolean };
};

/** What a SHEET answer made: formulas and layout only, never a value read from the sheet. */
export type SheetOutcome = {
  proposal: ChatProposal;
  /** The sheet's columns and row count its formulas were written for. */
  cols: string[];
  base: number;
  applied: boolean;
  tabId?: string;
  tabName?: string;
  formulas?: { at: string; formula: string }[];
};

export type AskOutcome = { change?: ChangeOutcome; sheet?: SheetOutcome };

export type AskTurn = { turnId: string; text: string; answer: AskAnswer; outcome: AskOutcome | null; askedAt: string };

export type AskTalk = {
  /** Off: no AI key on the server, or an archived event. */
  available: boolean;
  /** 참가자 빠른 수정 works for this operator now. */
  mayChange: boolean;
  /** Asks to start with, made for this event and this operator. */
  starts: string[];
  turns: AskTurn[];
};

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/ask`;

export function getAsk(eventId: string, signal?: AbortSignal): Promise<AskTalk> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.turns)) throw unexpected();
    return {
      available: value.available === true,
      mayChange: value.mayChange === true,
      starts: Array.isArray(value.starts) ? value.starts.filter((item) => typeof item === "string") : [],
      turns: value.turns.flatMap((item) => {
        // One turn this version cannot draw does not take the conversation with it.
        try {
          return [readTurn(item)];
        } catch {
          return [];
        }
      }),
    };
  });
}

/** `sheetOpen`: the 참가 현황 sheet is on the screen, so "표로 만들어 줘" is about it. */
export function sendAsk(eventId: string, body: { text: string; sheetOpen: boolean }): Promise<AskTurn> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body }).then(readTurn);
}

export function keepAskOutcome(eventId: string, turnId: string, outcome: AskOutcome | null): Promise<void> {
  return apiRequest<void>(`${base(eventId)}/${turnId}`, { method: "PUT", body: { outcome } });
}

/** 새 대화: every turn goes. */
export function clearAsk(eventId: string): Promise<void> {
  return apiRequest<void>(base(eventId), { method: "DELETE" });
}

const KINDS = ["FOUND", "TOLD", "CHANGE", "NEXT", "SHEET"] as const;

function readTurn(value: unknown): AskTurn {
  if (!isRecord(value) || typeof value.turnId !== "string" || typeof value.text !== "string") throw unexpected();
  return {
    turnId: value.turnId,
    text: value.text,
    answer: readAnswer(value.answer),
    // Written by this app and sent back as it was.
    outcome: isRecord(value.outcome) ? (value.outcome as AskOutcome) : null,
    askedAt: typeof value.askedAt === "string" ? value.askedAt : "",
  };
}

function readAnswer(value: unknown): AskAnswer {
  if (!isRecord(value)) throw unexpected();
  const kind = KINDS.find((item) => item === value.kind);
  if (!kind) throw unexpected();
  return {
    kind,
    say: text(value.say),
    fact: isRecord(value.fact)
      ? { value: text(value.fact.value) ?? "", label: text(value.fact.label) ?? "", meta: text(value.fact.meta) }
      : null,
    cards: list(value.cards).map((card) => ({
      title: text(card.title) ?? "",
      lines: list(card.lines).map((line) => ({ label: text(line.label) ?? "", value: text(line.value) ?? "" })),
      to: readTo(card.to),
    })),
    rows: list(value.rows).map((row) => ({ title: text(row.title) ?? "", meta: text(row.meta), late: row.late === true, to: readTo(row.to) })),
    table: isRecord(value.table) ? { head: cells(value.table.head), rows: Array.isArray(value.table.rows) ? value.table.rows.map(cells) : [] } : null,
    change: value.change === undefined || value.change === null ? null : readPreview(value.change),
    steps: readSteps(value.steps),
    to: readTo(value.to),
  };
}

function readTo(value: unknown): AskTo | null {
  return isRecord(value) && typeof value.screen === "string" ? { screen: value.screen, id: text(value.id) } : null;
}

const list = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);
const cells = (value: unknown) => (Array.isArray(value) ? value.map((cell) => (typeof cell === "string" ? cell : "")) : []);

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
