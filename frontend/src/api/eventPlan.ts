import { apiEvents } from "./client";
import { ApiError } from "./errors";
import { EVENT_TYPE_OPTIONS } from "./eventTypes";
import type { EventType } from "./events";
import { parseForm, type ImportedForm } from "./formImport";
import { SCHEDULE_CATEGORIES, type ScheduleCategory } from "./schedule";
import type { PasteImage } from "./schedulePaste";

/**
 * 기획서로 행사 만들기 (DEC-191, api.md "기획서로 행사 만들기"). Reading saves nothing. The names and contacts are
 * covered before they come here, so every text below may hold `[이름1]` and `[연락처1]`.
 */
export type PlanInfo = {
  name: string;
  eventType: EventType;
  /** Null when the plan has no date. */
  startDate: string | null;
  /** 0 when it cannot be told. */
  days: number;
  place: string;
  purpose: string;
  audience: string;
  budgetWon: number | null;
};

export type PlanRow = {
  day: number;
  /** Null when the plan has no time. */
  startTime: string | null;
  endTime: string | null;
  title: string;
  place: string | null;
  note: string | null;
  category: ScheduleCategory;
  /** The page it is written on, from 1. */
  page: number | null;
};

/** `daysBefore` the first day; negative after it. */
export type PlanTask = { title: string; note: string | null; daysBefore: number | null; page: number | null };

export type PlanForm = ImportedForm & { page: number | null };

export type PlanListener = {
  info: (info: PlanInfo) => void;
  row: (row: PlanRow) => void;
  task: (task: PlanTask) => void;
  /** Questions read so far; they come together as the form at the end. */
  questions: (count: number) => void;
  form: (form: PlanForm) => void;
};

/** Reads a plan and hands on each part as soon as it is written. Rejects when the answer did not come whole. */
export async function readEventPlan(spaceId: string, input: { text: string; images: PasteImage[] }, on: PlanListener, signal?: AbortSignal): Promise<void> {
  let whole = false;
  await apiEvents(
    `/api/v1/operator/spaces/${spaceId}/event-plan/stream`,
    ({ event, data }) => {
      const raw = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
      if (event === "info") on.info(info(raw));
      if (event === "schedule") on.row(row(raw));
      if (event === "task") on.task(task(raw));
      if (event === "question") on.questions(number(raw.count) ?? 0);
      if (event === "form") on.form({ ...parseForm(raw), page: number(raw.page) });
      if (event === "done") whole = true;
    },
    { method: "POST", body: input, signal },
  );
  if (!whole) throw new ApiError({ status: 200, code: "AI_FAILED" });
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);
const number = (value: unknown) => (typeof value === "number" ? value : null);

function info(raw: Record<string, unknown>): PlanInfo {
  return {
    name: text(raw.name),
    eventType: EVENT_TYPE_OPTIONS.find((type) => type.value === raw.eventType)?.value ?? "OTHER",
    startDate: textOrNull(raw.startDate),
    days: number(raw.days) ?? 0,
    place: text(raw.place),
    purpose: text(raw.purpose),
    audience: text(raw.audience),
    budgetWon: number(raw.budgetWon),
  };
}

function row(raw: Record<string, unknown>): PlanRow {
  return {
    day: number(raw.day) ?? 1,
    startTime: textOrNull(raw.startTime),
    endTime: textOrNull(raw.endTime),
    title: text(raw.title),
    place: textOrNull(raw.place),
    note: textOrNull(raw.note),
    category: SCHEDULE_CATEGORIES.find((category) => category === raw.category) ?? "OTHER",
    page: number(raw.page),
  };
}

function task(raw: Record<string, unknown>): PlanTask {
  return { title: text(raw.title), note: textOrNull(raw.note), daysBefore: number(raw.daysBefore), page: number(raw.page) };
}
