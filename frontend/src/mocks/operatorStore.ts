import type { EventDetail, EventType, LifecycleStatus } from "../api/events";
import type { SpaceRole } from "../api/spaces";
import { localEvent, localSpace, localUsers } from "./fixtures/seed";

export const EVENT_TYPES: readonly EventType[] = [
  "RETREAT",
  "VISION_TRIP",
  "OUTREACH",
  "SHORT_TERM_MISSION",
  "BIBLE_SCHOOL",
  "CAMP",
  "WORKSHOP",
  "OTHER",
];

type Membership = { spaceId: string; name: string; role: SpaceRole; userId: string };

function seedMemberships(): Membership[] {
  return [
    { ...localSpace, role: "OWNER", userId: localUsers[0].userId },
    { ...localSpace, role: "ADMIN", userId: localUsers[1].userId },
    { ...localSpace, role: "MEMBER", userId: localUsers[2].userId },
    { ...localSpace, role: "MEMBER", userId: localUsers[4].userId },
  ];
}

let memberships: Membership[] = seedMemberships();

/** The organization name is looked up from the space, like the server's join (#387). */
export type StoredEvent = Omit<EventDetail, "spaceName"> & { spaceId: string };

const spaceNames = new Map<string, string>([[localSpace.spaceId, localSpace.name]]);

/** Organization name of a space, members or not (#387). */
export function spaceNameOf(spaceId: string): string {
  return spaceNames.get(spaceId) ?? "";
}

/** A space this mock user is not a member of, so its events reach them only as a collaborator. */
export function addSpace(spaceId: string, name: string): void {
  spaceNames.set(spaceId, name);
}

let events: StoredEvent[] = [seedEvent()];

export type LoggedRequest = {
  method: string;
  url: string;
  body?: unknown;
  response?: unknown;
};

export const operatorRequests: LoggedRequest[] = [];

/**
 * Spaces that have not agreed to the current 이용약관 (V82). Seeded spaces count as agreed so no
 * screen opens with the agreement dialog; a test marks one, and on the mock dev server
 * `localStorage["scene.mock.termsUnagreed"] = "1"` makes every space unagreed until its OWNER agrees.
 */
const termsUnagreed = new Set<string>();
const UNAGREED_KEY = "scene.mock.termsUnagreed";

function unagreedOnDevice(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(UNAGREED_KEY) === "1";
  } catch {
    return false;
  }
}

export function termsAgreedIn(spaceId: string): boolean {
  return !termsUnagreed.has(spaceId) && !unagreedOnDevice();
}

export function markTermsUnagreed(spaceId: string): void {
  termsUnagreed.add(spaceId);
}

export function markTermsAgreed(spaceId: string): void {
  termsUnagreed.delete(spaceId);
  try {
    localStorage.removeItem(UNAGREED_KEY);
  } catch {
    // Nothing kept on this device.
  }
}

export function resetOperatorStore(): void {
  termsUnagreed.clear();
  events = [seedEvent()];
  trashed.clear();
  spaceNames.clear();
  spaceNames.set(localSpace.spaceId, localSpace.name);
  memberships = seedMemberships();
  profiles.clear();
  operatorRequests.length = 0;
}

/** Whether the user is an active member of the space. */
export function isMemberOf(spaceId: string, userId: string): boolean {
  return memberships.some((membership) => membership.spaceId === spaceId && membership.userId === userId);
}

/** Active members of one space, in no particular order. */
export function membersOf(spaceId: string): Membership[] {
  return memberships.filter((membership) => membership.spaceId === spaceId);
}

/** Adds an active membership. A mock space invitation accept calls this (#362). */
export function addMembership(spaceId: string, userId: string, role: SpaceRole): void {
  if (memberships.some((membership) => membership.spaceId === spaceId && membership.userId === userId)) return;
  const name =
    memberships.find((membership) => membership.spaceId === spaceId)?.name ?? spaceNames.get(spaceId) ?? localSpace.name;
  memberships.push({ spaceId, name, role, userId });
}

/** Leaves a space, like a member's leave without kept events (#387). */
export function removeMembership(spaceId: string, userId: string): void {
  memberships = memberships.filter((membership) => !(membership.spaceId === spaceId && membership.userId === userId));
}

type ProfileExtra = { region: string | null; contactPhone: string | null; leaderName: string | null };

/** Region, contact and leader per space (DEC-097). The seed space, like the bootstrap one, has none. */
const profiles = new Map<string, ProfileExtra>();

export type MockSpaceProfile = { spaceId: string; name: string } & ProfileExtra;

/** The space a user with no membership made, with them as its OWNER (DEC-097). */
export function createOwnedSpace(
  userId: string,
  values: { name: string; region: string; contactPhone: string; leaderName: string },
): string {
  const spaceId = crypto.randomUUID();
  spaceNames.set(spaceId, values.name);
  profiles.set(spaceId, { region: values.region, contactPhone: values.contactPhone, leaderName: values.leaderName });
  memberships.push({ spaceId, name: values.name, role: "OWNER", userId });
  return spaceId;
}

export function roleIn(spaceId: string, userId: string): SpaceRole | undefined {
  return memberships.find((membership) => membership.spaceId === spaceId && membership.userId === userId)?.role;
}

export function profileOf(spaceId: string): MockSpaceProfile {
  const extra = profiles.get(spaceId) ?? { region: null, contactPhone: null, leaderName: null };
  return { spaceId, name: spaceNames.get(spaceId) ?? "", ...extra };
}

/** One name per space: the event list, event header and members all follow it. */
export function replaceProfile(
  spaceId: string,
  values: { name: string; region: string; contactPhone: string; leaderName: string },
): MockSpaceProfile {
  spaceNames.set(spaceId, values.name);
  for (const membership of memberships) {
    if (membership.spaceId === spaceId) membership.name = values.name;
  }
  profiles.set(spaceId, { region: values.region, contactPhone: values.contactPhone, leaderName: values.leaderName });
  return profileOf(spaceId);
}

export function spacesFor(userId: string): Membership[] {
  return memberships
    .filter((membership) => membership.userId === userId)
    .sort((left, right) => left.name.localeCompare(right.name) || left.spaceId.localeCompare(right.spaceId));
}

export function eventsFor(spaceId: string): StoredEvent[] {
  return events.filter((event) => event.spaceId === spaceId);
}

export function eventById(eventId: string): StoredEvent | undefined {
  return events.find((event) => event.eventId === eventId);
}

/** The event's zone (DEC-131), Seoul when it never chose one. */
export function eventZoneOf(eventId: string): string {
  return eventById(eventId)?.timeZone || "Asia/Seoul";
}

/** An IANA id this browser knows, written as the server stores it (DEC-131). */
export function isTimeZoneId(value: unknown): value is string {
  if (typeof value !== "string" || !value.includes("/") || value.length > 64) return false;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone === value;
  } catch {
    return false;
  }
}

export function addEvent(event: StoredEvent): void {
  events.push(event);
}

/** #888: trashed events, out of every list and route until restored or 30 days pass. */
const TRASH_DAYS = 30;
const trashed = new Map<string, { event: StoredEvent; deletedAt: string }>();

export function trashEvent(eventId: string, now = new Date()): boolean {
  const event = eventById(eventId);
  if (!event) return false;
  events = events.filter((item) => item.eventId !== eventId);
  trashed.set(eventId, { event, deletedAt: now.toISOString() });
  return true;
}

export function restoreEvent(eventId: string): StoredEvent | undefined {
  const entry = trashed.get(eventId);
  if (!entry) return undefined;
  trashed.delete(eventId);
  events.push(entry.event);
  return entry.event;
}

export function trashedEvent(eventId: string): StoredEvent | undefined {
  return trashed.get(eventId)?.event;
}

/** Trash lines of a space, oldest first; those past 30 days are gone, as after the server's purge. */
export function trashIn(spaceId: string, now = new Date()) {
  const lines = [];
  for (const [eventId, { event, deletedAt }] of trashed) {
    const purgeAt = new Date(Date.parse(deletedAt) + TRASH_DAYS * 86_400_000);
    if (purgeAt <= now) {
      trashed.delete(eventId);
      continue;
    }
    if (event.spaceId === spaceId) lines.push({ eventId, name: event.name, deletedAt, purgeAt: purgeAt.toISOString() });
  }
  return lines.sort((left, right) => left.deletedAt.localeCompare(right.deletedAt));
}

export function setLifecycle(eventId: string, lifecycleStatus: LifecycleStatus, lifecycleVersion: number): void {
  const event = events.find((item) => item.eventId === eventId);
  if (!event) return;
  event.lifecycleStatus = lifecycleStatus;
  event.lifecycleVersion = lifecycleVersion;
}

/** Check-in opens on the first event day (#901). A first day already reached, for tests that check in. */
export const DAY_REACHED = "2026-01-01";

export function setStartDate(eventId: string, startDate: string | null, endDate?: string | null): void {
  const event = events.find((item) => item.eventId === eventId);
  if (!event) return;
  event.startDate = startDate;
  if (endDate !== undefined) event.endDate = endDate;
}

/** Test seam: the event's type, for screens that word or ask things by type (#1229). */
export function setEventType(eventId: string, eventType: EventType | null): void {
  const event = events.find((item) => item.eventId === eventId);
  if (event) event.eventType = eventType;
}

export function isEventType(value: unknown): value is EventType {
  return typeof value === "string" && (EVENT_TYPES as readonly string[]).includes(value);
}

function seedEvent(): StoredEvent {
  return {
    eventId: localEvent.eventId,
    spaceId: localEvent.spaceId,
    name: localEvent.name,
    lifecycleStatus: localEvent.lifecycleStatus as LifecycleStatus,
    lifecycleVersion: 0,
    startDate: "2060-03-01",
    endDate: "2060-03-03",
    place: null,
    eventType: null,
  };
}
