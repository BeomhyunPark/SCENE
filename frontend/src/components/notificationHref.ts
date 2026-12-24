import type { OperatorNotification } from "../api/operatorNotifications";

/**
 * Notification kind → the screen it opens (DEC-080 §7.1, #436). The one place to add a route: a
 * kind missing here (or a target without an id) shows its title and body and cannot be opened.
 * `STAFF_NOTICE_PUBLISHED`·`STAFF_NOTICE_UPDATED` (D2, target `NOTICE`) open the operator notice (D3).
 */
const ROUTES: Record<string, (eventId: string, targetId: string) => string> = {
  APPLICATION_REVISED: (eventId, id) => `/events/${eventId}/participants/${id}`,
  APPLICATION_RESUBMITTED: (eventId, id) => `/events/${eventId}/participants/${id}`,
  APPLICATION_CANCELLED: (eventId, id) => `/events/${eventId}/participants/${id}`,
  APPLICATION_RESTORED: (eventId, id) => `/events/${eventId}/participants/${id}`,
  // DEC-088: a participant an operator added.
  APPLICATION_ADDED: (eventId, id) => `/events/${eventId}/participants/${id}`,
  LIFECYCLE_OVERRIDE: (eventId) => `/events/${eventId}`,
  STAFF_NOTICE_PUBLISHED: (eventId, id) => `/events/${eventId}/notices/${id}`,
  STAFF_NOTICE_UPDATED: (eventId, id) => `/events/${eventId}/notices/${id}`,
  // #834: someone made me an assignee of this task.
  TASK_ASSIGNED: (eventId, id) => `/events/${eventId}/tasks/${id}`,
  // DEC-157: one row counts the new questions; it points at the list, not one question.
  QUESTION_ASKED: (eventId) => `/events/${eventId}/questions`,
};

/** Kinds whose screen needs no target id. */
const WITHOUT_ID = new Set(["QUESTION_ASKED"]);

/** Where a notification opens, or null when the screen cannot open it. */
export function notificationHref(eventId: string, item: OperatorNotification): string | null {
  const route = Object.hasOwn(ROUTES, item.kind) ? ROUTES[item.kind] : undefined;
  if (!route || (!item.target.id && !WITHOUT_ID.has(item.kind))) return null;
  return route(eventId, item.target.id ?? "");
}

/** Navigation state of a notification opened from 알림 (#859): the 신청 상세 scrolls to what changed. */
export const FROM_NOTIFICATION = { notification: true } as const;

export function cameFromNotification(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { notification?: unknown }).notification === true;
}
