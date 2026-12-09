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
  /**
   * Every value the app allows in this column, when it fixes them (현재 상태, a choice question;
   * #869): a count by value then misses none. Null otherwise or when the values do not go out.
   */
  options: string[] | null;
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

/** Bold, fill, text colour and alignment over an A1 range of a tab (#869); "" / false when unused. */
export type ChatFormat = { range: string; bold: boolean; fill: string; color: string; align: string };
/** A conditional format on one column of a tab, by its letter (#869). */
export type ChatRule = { column: string; op: string; value: string; fill: string; color: string; bold: boolean };

export type ChatProposal =
  | { kind: "CELLS"; summary: string; cells: string[][] }
  | { kind: "COLUMN"; summary: string; columnLabel: string; formula: string }
  /** A new free tab (#855) filled from its A1. */
  | { kind: "TAB"; summary: string; tabName: string; cells: string[][]; formats: ChatFormat[]; rules: ChatRule[] }
  /** An existing tab rewritten from its A1 (#869); no cells: only its formats or name change. */
  | { kind: "EDIT_TAB"; summary: string; tabName: string; newTabName: string; cells: string[][]; formats: ChatFormat[]; rules: ChatRule[] }
  /** Words only, the sheet stays as it is (#869). */
  | { kind: "ANSWER"; summary: string }
  | { kind: "NONE"; summary: string };

/**
 * An earlier turn of the panel (#869): the operator's ask and what came back, never a sheet value.
 * `tabName` is the tab a TAB or EDIT_TAB made or changed.
 */
export type ChatTurn = { ask: string; kind: ChatProposal["kind"]; summary: string; tabName: string; applied: boolean };

/** A tab this conversation made or changed, with the cells the model last wrote there (#869). */
export type ChatMadeTab = { name: string; cells: string[][] };

export function getSheetChatAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/sheet-chat", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

export function askSheetChat(
  eventId: string,
  input: { message: string; sheet: ChatSheet; retry?: string; history?: ChatTurn[]; tabs?: ChatMadeTab[] },
  signal?: AbortSignal,
): Promise<ChatProposal> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/roster-sheet/chat`, { method: "POST", body: input, signal }).then(parseProposal);
}

const str = (value: unknown) => (typeof value === "string" ? value : "");
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function parseFormats(value: unknown): ChatFormat[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    range: str(item.range),
    bold: item.bold === true,
    fill: str(item.fill),
    color: str(item.color),
    align: str(item.align),
  }));
}

function parseRules(value: unknown): ChatRule[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    column: str(item.column),
    op: str(item.op),
    value: str(item.value),
    fill: str(item.fill),
    color: str(item.color),
    bold: item.bold === true,
  }));
}

function parseProposal(value: unknown): ChatProposal {
  const raw = isRecord(value) ? value : null;
  const summary = str(raw?.summary);
  if (raw?.kind === "NONE") return { kind: "NONE", summary };
  if (raw?.kind === "ANSWER") return { kind: "ANSWER", summary };
  if (raw?.kind === "COLUMN" && typeof raw.columnLabel === "string" && typeof raw.formula === "string") {
    return { kind: "COLUMN", summary, columnLabel: raw.columnLabel, formula: raw.formula };
  }
  const cells =
    Array.isArray(raw?.cells) && raw.cells.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === "string"))
      ? (raw.cells as string[][])
      : null;
  if (raw?.kind === "CELLS" && cells) return { kind: "CELLS", summary, cells };
  if (raw?.kind === "TAB" && cells && typeof raw.tabName === "string") {
    return { kind: "TAB", summary, tabName: raw.tabName, cells, formats: parseFormats(raw.formats), rules: parseRules(raw.rules) };
  }
  if (raw?.kind === "EDIT_TAB" && cells && typeof raw.tabName === "string") {
    return {
      kind: "EDIT_TAB",
      summary,
      tabName: raw.tabName,
      newTabName: str(raw.newTabName),
      cells,
      formats: parseFormats(raw.formats),
      rules: parseRules(raw.rules),
    };
  }
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
