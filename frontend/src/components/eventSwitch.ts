import type { EventListItem, LifecycleStatus } from "../api/events";

/**
 * Event menus that every event has at `/events/:eventId/<menu>` (#609). Switching events from one of
 * these opens the same menu in the other event, so an operator can do the same job across events.
 */
const SAME_MENU = new Set([
  "notifications",
  "tasks",
  "participants",
  "field",
  "meals",
  "groups",
  "rooms",
  "schedule",
  "notices",
  "operators",
  "history",
  "settings",
]);

/**
 * Where switching from `fromEventId` to `toEventId` opens (#609): the same menu when the operator is on
 * a menu's own page, otherwise the other event's home. A page for one item (a task, an application)
 * does not exist in the other event, so it opens the home too.
 */
export function eventSwitchTarget(pathname: string, fromEventId: string, toEventId: string): string {
  const home = `/events/${toEventId}`;
  const prefix = `/events/${fromEventId}`;
  if (!pathname.startsWith(`${prefix}/`)) return home;
  const rest = pathname.slice(prefix.length + 1).split("/").filter(Boolean);
  return rest.length === 1 && SAME_MENU.has(rest[0]) ? `${home}/${rest[0]}` : home;
}

const ORDER: Record<LifecycleStatus, number> = { ACTIVE: 0, DRAFT: 1, ENDED: 2, ARCHIVED: 3 };

/** Ongoing events first, then events in preparation, then ended ones; the list order stays within each. */
export function switchOrder<T extends Pick<EventListItem, "lifecycleStatus">>(events: T[]): T[] {
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => (ORDER[a.event.lifecycleStatus] ?? 9) - (ORDER[b.event.lifecycleStatus] ?? 9) || a.index - b.index)
    .map(({ event }) => event);
}
