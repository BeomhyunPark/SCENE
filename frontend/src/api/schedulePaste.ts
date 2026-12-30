import { apiEvents, apiRequest } from "./client";
import { ApiError } from "./errors";
import { SCHEDULE_CATEGORIES, type ScheduleCategory } from "./schedule";

/**
 * 일정표 "붙여넣기" (DEC-104, api.md "일정표 붙여넣기"). `available` is false when the server has no AI
 * key; the board then shows no button. Reading saves nothing: the screen shows the rows, and only
 * `addScheduleItems` (batch, all or none, never publishes) writes to the working copy.
 */
export type PasteProblem =
  | "DAY_UNKNOWN"
  | "DAY_OUT_OF_PERIOD"
  | "START_UNKNOWN"
  | "END_UNKNOWN"
  | "END_NOT_AFTER_START"
  | "TITLE_REQUIRED"
  | "TITLE_TOO_LONG"
  | "PLACE_TOO_LONG";

export type PasteDraftRow = {
  day: number | null;
  startTime: string | null;
  endTime: string | null;
  title: string;
  place: string | null;
  category: ScheduleCategory;
  problems: PasteProblem[];
  /** What the model wrote for the three values the code checks. */
  original: { day: string; startTime: string; endTime: string };
  /** #1411: the model wrote this row in Korea time (an event abroad only). */
  koreaTime: boolean;
};

export type PasteAddItem = {
  day: number;
  startTime: string;
  endTime: string | null;
  title: string;
  place: string | null;
  category: ScheduleCategory;
  koreaTime: boolean;
  description?: string;
};

export function getSchedulePasteAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/schedule-paste", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

/** One photo as the server takes it (DEC-104 Follow-up 2026-12-09): JPEG·PNG·WebP, base64. */
export type PasteImage = { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string };

export function readSchedulePaste(eventId: string, text: string, images: PasteImage[] = []): Promise<PasteDraftRow[]> {
  const body = images.length > 0 ? { text, images } : { text };
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/schedule-paste`, { method: "POST", body }).then((value) => {
    const items = (value as { items?: unknown } | null)?.items;
    if (!Array.isArray(items)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return items.map(parseRow);
  });
}

export type DraftPace = "RELAXED" | "NORMAL" | "FULL";

/** What the operator tapped (DEC-149 Follow-up). Abroad the times are flights: out of Korea in Korean time, back in local time. */
export type DraftAnswers = { startTime?: string; endTime?: string; include?: string[]; pace?: DraftPace };

/**
 * "새로 짜기" (DEC-149): the AI drafts the whole timetable, from the event alone or with an earlier
 * timetable or notes, and hands each checked row to `onRow` as soon as it is written. Rejects when
 * the answer did not come whole, also after some rows; those stay usable.
 */
export async function draftSchedule(
  eventId: string,
  input: { text: string; images: PasteImage[]; answers?: DraftAnswers },
  onRow: (row: PasteDraftRow) => void,
): Promise<void> {
  const { text, images, answers } = input;
  let whole = false;
  await apiEvents(
    `/api/v1/operator/events/${eventId}/schedule-draft/stream`,
    ({ event, data }) => {
      if (event === "item") onRow(parseRow(data));
      if (event === "done") whole = true;
    },
    { method: "POST", body: { text, ...(images.length > 0 ? { images } : {}), ...(answers ? { answers } : {}) } },
  );
  if (!whole) throw new ApiError({ status: 200, code: "AI_FAILED" });
}

export function addScheduleItems(eventId: string, items: PasteAddItem[]): Promise<{ added: number; boardVersion: number }> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/schedule/items/batch`, {
    method: "POST",
    body: { items: items.map((item) => ({ ...item, audience: [{ type: "ALL" }] })) },
  }).then((value) => {
    const result = value as { added?: unknown; boardVersion?: unknown } | null;
    if (typeof result?.added !== "number" || typeof result.boardVersion !== "number") throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return { added: result.added, boardVersion: result.boardVersion };
  });
}

function parseRow(value: unknown): PasteDraftRow {
  const row = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const original = (typeof row.original === "object" && row.original !== null ? row.original : {}) as Record<string, unknown>;
  const category = SCHEDULE_CATEGORIES.includes(row.category as ScheduleCategory) ? (row.category as ScheduleCategory) : "OTHER";
  return {
    day: typeof row.day === "number" ? row.day : null,
    startTime: text(row.startTime),
    endTime: text(row.endTime),
    title: text(row.title) ?? "",
    place: text(row.place),
    category,
    problems: Array.isArray(row.problems) ? (row.problems.filter((p) => typeof p === "string") as PasteProblem[]) : [],
    original: { day: text(original.day) ?? "", startTime: text(original.startTime) ?? "", endTime: text(original.endTime) ?? "" },
    koreaTime: row.koreaTime === true,
  };
}
