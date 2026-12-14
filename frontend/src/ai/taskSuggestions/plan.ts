import type { EventType } from "../../api/events";
import { toDurationBucket } from "./durationBucket";
import { templateDueDate } from "./dueDate";
import { draftsFor } from "./templates";
import type { TaskSuggestion } from "./types";

/**
 * The template plan for a new event (DEC-127, #1185): the same tasks as 추천 업무, each with its date
 * from the first day. Sync, so the create steps can show it before the event exists.
 */
export function templatePlan(
  eventType: EventType,
  startDate: string,
  endDate: string,
  today: string,
): TaskSuggestion[] {
  return draftsFor(eventType, toDurationBucket(startDate, endDate)).map((draft, index) => ({
    suggestionId: `${eventType}:${index}:${draft.title}`,
    title: draft.title,
    checklist: draft.checklist,
    source: "TEMPLATE",
    daysBefore: draft.daysBefore,
    dueDate: templateDueDate(startDate, draft.daysBefore, today),
  }));
}
