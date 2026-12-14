import type { EventType } from "../../api/events";

export type DurationBucket = "UNKNOWN" | "ONE_DAY" | "TWO_TO_THREE_DAYS" | "FOUR_PLUS_DAYS";

export type TaskSuggestionInput = {
  eventType: EventType | null;
  durationBucket: DurationBucket;
};

export type TaskSuggestion = {
  suggestionId: string;
  title: string;
  checklist: string[];
  source: "TEMPLATE" | "AI";
  /** Set by AI에게 추천받기 (DEC-100): the server's date for "N days before the event". */
  dueDate?: string | null;
  /** A template's "N days before the event's first day" (DEC-127); the screen makes it a date. */
  daysBefore?: number;
  /** A template's one line of advice (DEC-127). */
  tip?: string;
};

export interface TaskSuggester {
  suggestTasks(
    input: TaskSuggestionInput,
    options?: { signal?: AbortSignal },
  ): Promise<TaskSuggestion[]>;
}
