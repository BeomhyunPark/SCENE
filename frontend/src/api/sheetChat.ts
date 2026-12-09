import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 시트 AI 채팅 (#856). The screen sends the operator's ask with the sheet's shape (letters, labels,
 * types, value summaries and a few pseudonymous rows; see `chatSheetOf`) and gets a proposal back.
 * Nothing is saved: only "적용" writes, through the sheet's own operations. `available` is false
 * when the server has no AI key; the sheet then shows no button.
 */
export type ChatValue = { value: string; count: number };

export type ChatColumn = {
  letter: string;
  label: string;
  type: string;
  /** Null when the column's values do not go out. */
  values: ChatValue[] | null;
  blank: number;
  distinct: number;
};

export type ChatSheet = {
  participantRows: number;
  operatorRows: number;
  columns: ChatColumn[];
  /** One list per sample row, in `columns` order. */
  samples: string[][];
  /** The free tabs' names (#855), so a new tab gets a name of its own. */
  tabs: string[];
};

export type ChatProposal =
  | { kind: "CELLS"; summary: string; cells: string[][] }
  | { kind: "COLUMN"; summary: string; columnLabel: string; formula: string }
  /** A new free tab (#855) filled from its A1. */
  | { kind: "TAB"; summary: string; tabName: string; cells: string[][] }
  | { kind: "NONE"; summary: string };

export function getSheetChatAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/sheet-chat", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

export function askSheetChat(
  eventId: string,
  input: { message: string; sheet: ChatSheet; retry?: string },
  signal?: AbortSignal,
): Promise<ChatProposal> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/roster-sheet/chat`, { method: "POST", body: input, signal }).then(parseProposal);
}

function parseProposal(value: unknown): ChatProposal {
  const raw = value as { kind?: unknown; summary?: unknown; columnLabel?: unknown; formula?: unknown; tabName?: unknown; cells?: unknown } | null;
  const summary = typeof raw?.summary === "string" ? raw.summary : "";
  if (raw?.kind === "NONE") return { kind: "NONE", summary };
  if (raw?.kind === "COLUMN" && typeof raw.columnLabel === "string" && typeof raw.formula === "string") {
    return { kind: "COLUMN", summary, columnLabel: raw.columnLabel, formula: raw.formula };
  }
  const cells =
    Array.isArray(raw?.cells) && raw.cells.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === "string"))
      ? (raw.cells as string[][])
      : null;
  if (raw?.kind === "CELLS" && cells) return { kind: "CELLS", summary, cells };
  if (raw?.kind === "TAB" && cells && typeof raw.tabName === "string") return { kind: "TAB", summary, tabName: raw.tabName, cells };
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
