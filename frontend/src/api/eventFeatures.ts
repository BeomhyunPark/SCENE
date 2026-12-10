import { apiRequest } from "./client";
import type { EventDetail, EventType } from "./events";

/**
 * Features an event can turn on (#1003, #1005). 홈·참가·공지·일정표·운영자·설정 are the skeleton every
 * event has, so they are not in this list. A feature that is off is hidden, never deleted: its data
 * comes back as it was when it is turned on again.
 */
export const EVENT_FEATURES = ["groups", "rooms", "meals", "rides", "checkin", "tasks", "wrapup"] as const;
export type EventFeature = (typeof EVENT_FEATURES)[number];

/**
 * The features turned on for this event. Until the server sends its stored list (#1003, `features` in the event detail)
 * every feature counts as on, which is also what every existing event moves to (#1004): no menu changes
 * before the server knows better. This is the only place that reads the field, so the response shape can
 * change here alone.
 */
export function enabledFeatures(event: Pick<EventDetail, "features"> | undefined): ReadonlySet<EventFeature> {
  const stored = event?.features;
  if (!stored) return new Set(EVENT_FEATURES);
  return new Set(stored.filter((feature): feature is EventFeature => (EVENT_FEATURES as readonly string[]).includes(feature)));
}

/**
 * Features worth suggesting for an event type (#1007). A suggestion only: a new event starts with every
 * feature off, and the event OWNER turns on what it needs in 기능 더하기. The server never turns anything
 * on by type (DEC-003), so the table lives here alone. Only 수련회 has a set for now (사용자 2026-12-10); other types suggest nothing until their own work is built.
 */
const RECOMMENDED: Partial<Record<EventType, readonly EventFeature[]>> = {
  RETREAT: ["groups", "rooms", "meals", "checkin"],
};

export function recommendedFeatures(type: EventType | null | undefined): readonly EventFeature[] {
  return (type && RECOMMENDED[type]) || [];
}

/** The feature an address inside an event belongs to, or null for the skeleton. */
export function featureOfPath(eventHref: string, pathname: string): EventFeature | null {
  if (!pathname.startsWith(`${eventHref}/`)) return null;
  const segment = pathname.slice(eventHref.length + 1).split("/")[0];
  return PATH_FEATURE[segment] ?? null;
}

const PATH_FEATURE: Record<string, EventFeature> = {
  tasks: "tasks",
  field: "checkin",
  meals: "meals",
  groups: "groups",
  rooms: "rooms",
  rides: "rides",
  retrospective: "wrapup",
  survey: "wrapup",
};

/** The menu label of a feature, for the "꺼져 있어요" notice. */
export const FEATURE_LABEL: Record<EventFeature, string> = {
  groups: "조 편성",
  rooms: "숙소",
  meals: "식수 현황",
  rides: "차량",
  checkin: "현장 운영",
  tasks: "준비 업무",
  wrapup: "설문·회고",
};

/** Turns a feature on (#1003, event OWNER only). The answer is the event's features after the change. */
export function turnOnFeature(eventId: string, feature: EventFeature): Promise<{ features: string[] }> {
  return apiRequest<{ features: string[] }>(`/api/v1/operator/events/${eventId}/features/${feature}`, { method: "PUT" });
}

/**
 * Turns a feature on or off (#1003, event OWNER only; 403 FORBIDDEN otherwise, 409 EVENT_ARCHIVED). Off
 * only hides it. The answer is the event's features after the change.
 */
export function setFeature(eventId: string, feature: EventFeature, on: boolean): Promise<{ features: string[] }> {
  return apiRequest<{ features: string[] }>(`/api/v1/operator/events/${eventId}/features/${feature}`, {
    method: on ? "PUT" : "DELETE",
  });
}
