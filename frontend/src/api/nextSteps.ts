import { apiRequest } from "./client";
import { ApiError } from "./errors";
import { EVENT_FEATURES, type EventFeature } from "./eventFeatures";

/**
 * 지금 할 일 (DEC-122, #1076·#1077, api.md "다음 할 일"). The server's rules read the event and send the
 * fixed action keys with one number each; the screen makes the words and the button (nextStepCopy).
 * `feature` is the feature the button turns on first, only ever sent to the event Owner.
 */
export const NEXT_STEP_ACTIONS = [
  "START_EVENT",
  "END_EVENT",
  "EVENT_INFO",
  "TASKS_OVERDUE",
  "TASKS_DUE",
  "SET_UP_FORM",
  "OPEN_REGISTRATION",
  "SHARE_ADDRESS",
  "PRINT_SHEETS",
  "PRINT_NAME_TAGS",
  "CHECK_IN",
  "ADD_SCHEDULE",
  "PUBLISH_SCHEDULE",
  "INVITE_OPERATORS",
  "ASSIGN_GROUPS",
  "PUBLISH_GROUPS",
  "ASSIGN_ROOMS",
  "PUBLISH_ROOMS",
  "ASSIGN_RIDES",
  "PUBLISH_RIDES",
  "CHECK_ATTENDANCE",
  "SEND_NOTICE",
  "MEAL_COUNTS",
  "OPEN_SURVEY",
  "WRITE_RETROSPECTIVE",
  "CLEAN_UP_PRIVACY",
] as const;
export type NextStepAction = (typeof NEXT_STEP_ACTIONS)[number];

export type NextStep = {
  action: NextStepAction;
  count: number | null;
  feature: EventFeature | null;
  /** Only in an AI answer: one line on why this comes now. */
  reason?: string;
};

/**
 * `askAvailable`: the server has an AI key (no key, no button). `askAllowed`: this operator may press it
 * (the event Owner, 사용자 결정 2026-12-11).
 */
export type NextSteps = { eventStatus: string; askAvailable: boolean; askAllowed: boolean; steps: NextStep[] };

export function getNextSteps(eventId: string, signal?: AbortSignal): Promise<NextSteps> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/next-steps`, { signal }).then((value) => {
    const body = (value ?? {}) as { eventStatus?: unknown; askAvailable?: unknown; askAllowed?: unknown; steps?: unknown };
    return {
      eventStatus: typeof body.eventStatus === "string" ? body.eventStatus : "",
      askAvailable: body.askAvailable === true,
      askAllowed: body.askAllowed === true,
      steps: readSteps(body.steps, false),
    };
  });
}

/** "AI에게 물어보기": the same candidates in the model's order, each with a reason. Never stored. */
export function askNextSteps(eventId: string): Promise<NextStep[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/next-steps/ask`, { method: "POST" }).then((value) => {
    const steps = readSteps((value as { steps?: unknown } | null)?.steps, true);
    if (steps.length === 0) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return steps;
  });
}

/** An action key this screen has no words for is left out, so a newer server never shows a blank line. */
function readSteps(raw: unknown, withReason: boolean): NextStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: NextStep[] = [];
  for (const item of raw) {
    const step = (item ?? {}) as Record<string, unknown>;
    if (!(NEXT_STEP_ACTIONS as readonly unknown[]).includes(step.action)) continue;
    const feature = (EVENT_FEATURES as readonly unknown[]).includes(step.feature) ? (step.feature as EventFeature) : null;
    const count = typeof step.count === "number" && Number.isFinite(step.count) ? step.count : null;
    const next: NextStep = { action: step.action as NextStepAction, count, feature };
    if (withReason) {
      if (typeof step.reason !== "string" || step.reason.trim().length === 0) continue;
      next.reason = step.reason.trim();
    }
    steps.push(next);
  }
  return steps;
}
