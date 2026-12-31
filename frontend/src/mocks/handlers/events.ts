import { consecutive } from "../../components/eventDays";
import { COHORT_WORDS, GROUP_WORDS, MEETING_WORDS, parseWordKeys } from "../../api/eventWords";
import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import type { EventListItem } from "../../api/events";
import { EVENT_FEATURES } from "../../api/eventFeatures";
import {
  addEvent,
  eventById,
  eventsFor,
  eventZoneOf,
  isEventType,
  isTimeZoneId,
  isMemberOf,
  operatorRequests,
  restoreEvent,
  setLifecycle,
  spaceNameOf,
  spacesFor,
  trashedEvent,
  trashEvent,
  trashIn,
  type StoredEvent,
} from "../operatorStore";
import { addOperator, eventRoleOf, eventsOperatedBy, isUnassigned, permissionsFor, teamOfOperator } from "../taskStore";
import { eventPeriodLocked, followCohortWord, followEventPeriod } from "../formStore";
import { followGroupWord } from "../groupStore";
import { eventDays } from "../formPreset";
import { fillScheduleSlots } from "../scheduleStore";
import { bumpFeed } from "../participantFeedStore";
import { cancelAllCheckIns, checkedInCount } from "../checkInStore";
import { notifyOwners } from "../spaceNotificationStore";

const PAGE_SIZE = 50;

type Listed = { lifecycleStatus: string; name: string; eventId: string; startDate: string | null; endDate: string | null; place: string | null };
const STATUS_RANK: Record<string, number> = { ACTIVE: 0, DRAFT: 1, ENDED: 2 };
const SORTS = ["name", "startDate", "place", "lifecycleStatus"];

/** The server's list order (#610, #1534): a picked column, or the nearest event first; ended ones always last. */
function listOrder(sort: string | null): ((left: Listed, right: Listed) => number) | null {
  const [field, direction] = (sort ?? "").split(",");
  if (sort !== null && (!SORTS.includes(field) || !["asc", "desc"].includes(direction))) return null;
  const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rank = (event: Listed) => STATUS_RANK[event.lifecycleStatus] ?? 3;
  const closed = (event: Listed) => (rank(event) >= 2 ? 1 : 0);
  const last = (event: Listed) => event.endDate ?? event.startDate;
  const nearness = (event: Listed) => (event.lifecycleStatus !== "DRAFT" ? 0 : !last(event) ? 2 : last(event)! >= today ? 1 : 3);
  // An empty value goes last either way.
  const compare = (left: string | null, right: string | null, sign: number) =>
    !left || !right ? Number(!left) - Number(!right) : sign * left.localeCompare(right);
  const picked = (left: Listed, right: Listed) => {
    const sign = direction === "asc" ? 1 : -1;
    if (field === "lifecycleStatus") return sign * (rank(left) - rank(right));
    const key = field as "name" | "startDate" | "place";
    return compare(left[key], right[key], sign);
  };
  const nearest = (left: Listed, right: Listed) =>
    nearness(left) - nearness(right) || (closed(left) ? 0 : compare(left.startDate, right.startDate, 1)) || compare(last(left), last(right), -1);
  return (left, right) =>
    closed(left) - closed(right) ||
    (sort === null ? nearest : picked)(left, right) ||
    left.name.localeCompare(right.name) ||
    left.eventId.localeCompare(right.eventId);
}

export const eventHandlers = [
  http.get("/api/v1/operator/events/:eventId/features", ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ features: featuresOf(String(params.eventId)) });
  }),
  http.put("/api/v1/operator/events/:eventId/features/:feature", ({ request, params, cookies }) =>
    featureRoute(request, params, cookies, true),
  ),
  http.delete("/api/v1/operator/events/:eventId/features/:feature", ({ request, params, cookies }) =>
    featureRoute(request, params, cookies, false),
  ),
  http.get("/api/v1/operator/spaces/:spaceId/events", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const url = new URL(request.url);
    operatorRequests.push({ method: "GET", url: url.pathname + url.search });
    const order = listOrder(url.searchParams.get("sort"));
    if (!order) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "sort" }] });
    const page = numberParam(url, "page");
    // Space OWNER and ADMIN see every event. Others see only events they operate (api.md).
    const spaceId = String(params.spaceId);
    const spaceRole = spacesFor(operator.userId).find((space) => space.spaceId === spaceId)?.role;
    const seesEvery = spaceRole === "OWNER" || spaceRole === "ADMIN";
    const items = eventsFor(spaceId)
      .filter((event) => seesEvery || eventRoleOf(event.eventId, operator.userId) != null)
      .map(toListItem)
      .sort(order);
    const start = page * PAGE_SIZE;
    const slice = items.slice(start, start + PAGE_SIZE);
    const totalPages = items.length === 0 ? 0 : Math.ceil(items.length / PAGE_SIZE);
    return HttpResponse.json({
      items: slice,
      page: { number: page, size: PAGE_SIZE, totalItems: items.length, totalPages },
    });
  }),

  // #387: events I operate in any space, with no membership needed. Revoked access has no row.
  http.get("/api/v1/operator/events", ({ request }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const url = new URL(request.url);
    operatorRequests.push({ method: "GET", url: url.pathname + url.search });
    const order = listOrder(url.searchParams.get("sort"));
    if (!order) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "sort" }] });
    const page = numberParam(url, "page");
    const size = numberParam(url, "size") || PAGE_SIZE;
    if (size > 100) return problem(400, "PAGE_SIZE_EXCEEDED");
    const items = eventsOperatedBy(operator.userId)
      .flatMap(({ eventId, role }) => {
        const event = eventById(eventId);
        if (!event) return [];
        return [
          {
            ...toListItem(event),
            spaceId: event.spaceId,
            spaceName: spaceNameOf(event.spaceId),
            eventRole: role,
            spaceMember: isMemberOf(event.spaceId, operator.userId),
          },
        ];
      })
      .sort(order);
    const slice = items.slice(page * size, page * size + size);
    return HttpResponse.json({
      items: slice,
      page: { number: page, size, totalItems: items.length, totalPages: items.length === 0 ? 0 : Math.ceil(items.length / size) },
    });
  }),

  http.post("/api/v1/operator/spaces/:spaceId/events", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await readJson(request);
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body });
    // Only an active space OWNER or ADMIN creates; a MEMBER is FORBIDDEN before the body check (DEC-077).
    const spaceRole = spacesFor(operator.userId).find((space) => space.spaceId === String(params.spaceId))?.role;
    if (!spaceRole) return problem(404, "RESOURCE_NOT_FOUND");
    if (spaceRole !== "OWNER" && spaceRole !== "ADMIN") return problem(403, "FORBIDDEN");
    if (!isRecord(body) || typeof body.name !== "string" || body.name.trim().length === 0) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "name" }] });
    }
    if ("eventType" in body && body.eventType !== null && !isEventType(body.eventType)) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "eventType" }] });
    }
    if ("timeZone" in body && !isTimeZoneId(body.timeZone)) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "timeZone" }] });
    }
    if ("checkInDaily" in body && typeof body.checkInDaily !== "boolean") {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "checkInDaily" }] });
    }
    const words = "words" in body ? wordsError(body.words) : null;
    if (words) return problem(400, "VALIDATION_FAILED", { errors: [{ field: words }] });
    const dates = mockDates(body.dates, stringOrNull(body.startDate), stringOrNull(body.endDate));
    if (dates === false) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "dates" }] });
    const event = {
      eventId: crypto.randomUUID(),
      spaceId: String(params.spaceId),
      name: body.name.trim(),
      lifecycleStatus: "DRAFT" as const,
      lifecycleVersion: 0,
      startDate: stringOrNull(body.startDate),
      endDate: stringOrNull(body.endDate),
      dates,
      place: stringOrNull(body.place),
      eventType: isEventType(body.eventType) ? body.eventType : null,
      timeZone: isTimeZoneId(body.timeZone) ? body.timeZone : "Asia/Seoul",
      checkInDaily: body.checkInDaily === true,
      // #1302: the words the screen proposed; left out, 또래·집회·조.
      words: parseWordKeys(body.words),
    };
    addEvent(event);
    // A new event starts with only 준비 업무 on (DEC-127, #1186); the type only suggests.
    offFeatures.set(event.eventId, new Set(EVENT_FEATURES.filter((feature) => feature !== "tasks")));
    // The creator becomes the event OWNER, like OperatorEventCommandService#create.
    addOperator(event.eventId, operator.userId, operator.displayName, "OWNER");
    notifyOwners(event.spaceId, operator.userId, {
      kind: "SPACE_EVENT_CREATED",
      target: { type: "EVENT", id: event.eventId },
      title: "새 행사가 생겼어요",
      body: `${event.name} · ${operator.displayName} 님`,
    });
    const detail = toDetail(event);
    operatorRequests[operatorRequests.length - 1].response = detail;
    return HttpResponse.json(detail, { status: 201 });
  }),

  // #965, DEC-115: a new DRAFT event from a past one's settings. The mock makes the event only; the
  // server copies the form, the schedule working copy, the tasks and, if asked, groups and rooms.
  http.post("/api/v1/operator/events/:eventId/copies", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await readJson(request);
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body });
    const source = eventById(String(params.eventId));
    if (!source) return problem(404, "RESOURCE_NOT_FOUND");
    const spaceRole = spacesFor(operator.userId).find((space) => space.spaceId === source.spaceId)?.role;
    if (!spaceRole) return problem(404, "RESOURCE_NOT_FOUND");
    if (spaceRole !== "OWNER" && spaceRole !== "ADMIN") return problem(403, "FORBIDDEN");
    if (!isRecord(body) || typeof body.name !== "string" || body.name.trim().length === 0) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "name" }] });
    }
    for (const key of ["startDate", "endDate"]) {
      if (typeof body[key] !== "string") return problem(400, "VALIDATION_FAILED", { errors: [{ field: key }] });
    }
    const event = {
      eventId: crypto.randomUUID(),
      spaceId: source.spaceId,
      name: body.name.trim(),
      lifecycleStatus: "DRAFT" as const,
      lifecycleVersion: 0,
      startDate: stringOrNull(body.startDate),
      endDate: stringOrNull(body.endDate),
      place: stringOrNull(body.place),
      eventType: isEventType(body.eventType) ? body.eventType : null,
      // DEC-131: a copy keeps the source's zone.
      timeZone: eventZoneOf(source.eventId),
      // #1302: and its words, as its copied form asks the source's 또래 question.
      words: parseWordKeys(source.words),
    };
    addEvent(event);
    // DEC-120 §7: a copy keeps the source's features.
    offFeatures.set(event.eventId, new Set(offFeatures.get(source.eventId) ?? SEEDED_OFF));
    addOperator(event.eventId, operator.userId, operator.displayName, "OWNER");
    const detail = toDetail(event);
    operatorRequests[operatorRequests.length - 1].response = detail;
    return HttpResponse.json(detail, { status: 201 });
  }),

  http.get("/api/v1/operator/events/:eventId", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const event = eventById(String(params.eventId));
    operatorRequests.push({
      method: "GET",
      url: new URL(request.url).pathname,
      response: event ? toDetail(event) : undefined,
    });
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    // 팀 (#1273): a team STAFF's screens show their team's menus only.
    const myTeamId = teamOfOperator(event.eventId, operator.userId);
    const myUnassigned = isUnassigned(event.eventId, operator.userId);
    return HttpResponse.json({
      ...toDetail(event),
      ...(myTeamId ? { myTeamId } : {}),
      ...(myUnassigned ? { myUnassigned } : {}),
    });
  }),

  // #888: an organization OWNER or ADMIN moves a preparing, ended or archived event to the trash (#905), as EventTrashService.
  http.delete("/api/v1/operator/events/:eventId", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "DELETE", url: new URL(request.url).pathname });
    const event = eventById(String(params.eventId));
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    const refused = refuseNonAdmin(operator.userId, event.spaceId);
    if (refused) return refused;
    if (event.lifecycleStatus === "ACTIVE") {
      return problem(409, "INVALID_STATE_TRANSITION");
    }
    trashEvent(event.eventId);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("/api/v1/operator/events/:eventId/restore", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname });
    const event = trashedEvent(String(params.eventId));
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    const refused = refuseNonAdmin(operator.userId, event.spaceId);
    if (refused) return refused;
    restoreEvent(event.eventId);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("/api/v1/operator/spaces/:spaceId/events/trash", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const spaceId = String(params.spaceId);
    const refused = refuseNonAdmin(operator.userId, spaceId);
    if (refused) return refused;
    return HttpResponse.json({ items: trashIn(spaceId) });
  }),

  // DEC-092, DEC-131: name, period, place, and time zone. Same order as OperatorEventCommandService#patch.
  http.patch("/api/v1/operator/events/:eventId", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await readJson(request);
    operatorRequests.push({ method: "PATCH", url: new URL(request.url).pathname, body });
    const event = eventById(String(params.eventId));
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    const perms = permissionsFor(event.eventId, operator.userId, operator.userId);
    if ("status" in perms) return problem(perms.status, perms.code);
    if (!perms.effective.includes("EVENT_UPDATE")) return problem(403, "FORBIDDEN");
    const fieldError = (field: string) => problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
    if (!isRecord(body) || Object.keys(body).length === 0) return fieldError("name");
    const unknown = Object.keys(body).find((key) => !["name", "startDate", "endDate", "dates", "place", "eventType", "timeZone", "checkInDaily", "words", "confirmCheckInReset"].includes(key));
    if (unknown) return fieldError(unknown);
    if ("confirmCheckInReset" in body && body.confirmCheckInReset !== null && typeof body.confirmCheckInReset !== "boolean") {
      return fieldError("confirmCheckInReset");
    }
    if ("name" in body && (typeof body.name !== "string" || body.name.trim().length === 0)) return fieldError("name");
    let startDate = event.startDate;
    let endDate = event.endDate;
    let dates = event.dates ?? null;
    if ("startDate" in body || "endDate" in body) {
      if (!isDate(body.startDate)) return fieldError("startDate");
      if (!isDate(body.endDate) || body.endDate < body.startDate) return fieldError("endDate");
      startDate = body.startDate;
      endDate = body.endDate;
      const listed = mockDates(body.dates, startDate, endDate);
      if (listed === false) return fieldError("dates");
      dates = listed;
    } else if ("dates" in body) {
      return fieldError("dates");
    }
    if ("place" in body && body.place !== null && (typeof body.place !== "string" || body.place.trim().length > 200)) {
      return fieldError("place");
    }
    if ("timeZone" in body && !isTimeZoneId(body.timeZone)) return fieldError("timeZone");
    if ("checkInDaily" in body && typeof body.checkInDaily !== "boolean") return fieldError("checkInDaily");
    const timeZone = isTimeZoneId(body.timeZone) ? body.timeZone : eventZoneOf(event.eventId);
    const badWords = "words" in body ? wordsError(body.words) : null;
    if (badWords) return fieldError(badWords);
    const wordsBefore = parseWordKeys(event.words);
    const words = "words" in body ? parseWordKeys({ ...wordsBefore, ...(body.words as object) }) : wordsBefore;
    if (words.cohort !== wordsBefore.cohort && eventPeriodLocked(event.eventId)) {
      return problem(409, "FIELD_LOCKED");
    }
    // #1343: like OperatorEventCommandService, the kind changes until the first application.
    if ("eventType" in body && !isEventType(body.eventType)) return fieldError("eventType");
    const typeChanged = isEventType(body.eventType) && body.eventType !== event.eventType;
    if (typeChanged && eventPeriodLocked(event.eventId)) return problem(409, "FIELD_LOCKED");
    const zoneChanged = timeZone !== eventZoneOf(event.eventId);
    const periodChanged =
      startDate !== event.startDate || endDate !== event.endDate || (dates ?? []).join() !== (event.dates ?? []).join();
    if (periodChanged) {
      if (eventPeriodLocked(event.eventId)) return problem(409, "EVENT_PERIOD_LOCKED");
    }
    // DEC-111 §7, like DraftReturn: an ACTIVE event whose start moves past today goes back to DRAFT and its
    // check-ins are cancelled, after a confirmation while there are any.
    const returning =
      event.lifecycleStatus === "ACTIVE" && startDate !== event.startDate && (!startDate || startDate > seoulToday(new Date(), timeZone));
    if (returning) {
      const checkedIn = checkedInCount(event.eventId);
      if (checkedIn > 0 && body.confirmCheckInReset !== true) {
        return problem(409, "CONFIRMATION_REQUIRED", { checkedInCount: checkedIn });
      }
    }
    if (typeof body.name === "string") event.name = body.name.trim();
    if ("place" in body) event.place = typeof body.place === "string" && body.place.trim() ? body.place.trim() : null;
    event.startDate = startDate;
    event.endDate = endDate;
    event.dates = dates;
    event.timeZone = timeZone;
    if (typeof body.checkInDaily === "boolean") event.checkInDaily = body.checkInDaily;
    event.words = words;
    if (typeChanged && isEventType(body.eventType)) event.eventType = body.eventType;
    if (words.cohort !== wordsBefore.cohort) followCohortWord(event.eventId);
    if (words.group !== wordsBefore.group) followGroupWord(event.eventId, wordsBefore.group, words.group);
    if (returning) {
      setLifecycle(event.eventId, "DRAFT", event.lifecycleVersion + 1);
      cancelAllCheckIns(event.eventId, operator.userId, "행사 날짜 변경");
    }
    if (periodChanged) {
      followEventPeriod(event.eventId);
      fillScheduleSlots(event.eventId, operator.userId);
    } else if (words.meeting !== wordsBefore.meeting || typeChanged) {
      // #1302: the generated questions say the new 집회 word, and #1343 the new kind's place.
      followEventPeriod(event.eventId);
    }
    if (periodChanged || zoneChanged) bumpFeed(event.eventId, "schedule");
    return HttpResponse.json(toDetail(event));
  }),
  /** Same days at new dates (#916). The mock moves the period and the setup; answers stay as stored. */
  http.post("/api/v1/operator/events/:eventId/shift-dates", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await readJson(request);
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body });
    const event = eventById(String(params.eventId));
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    const perms = permissionsFor(event.eventId, operator.userId, operator.userId);
    if ("status" in perms) return problem(perms.status, perms.code);
    if (!perms.effective.includes("EVENT_UPDATE")) return problem(403, "FORBIDDEN");
    if (!isRecord(body) || !isDate(body.startDate)) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "startDate" }] });
    if (event.lifecycleStatus === "ENDED") return problem(409, "EVENT_ENDED");
    if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED");
    if (!event.startDate || !event.endDate) return problem(409, "EVENT_PERIOD_LOCKED", { reason: "NO_PERIOD" });
    const length = eventDays(event.startDate, event.endDate);
    if (body.startDate !== event.startDate) {
      const checkedIn = checkedInCount(event.eventId);
      if (checkedIn > 0 && body.confirmCheckInReset !== true) {
        return problem(409, "CONFIRMATION_REQUIRED", { checkedInCount: checkedIn });
      }
      cancelAllCheckIns(event.eventId, operator.userId, "행사 날짜 변경");
      // DEC-111 §7, like DraftReturn: an ACTIVE event whose first day moves past today goes back to DRAFT.
      if (event.lifecycleStatus === "ACTIVE" && body.startDate > seoulToday(new Date(), eventZoneOf(event.eventId))) {
        setLifecycle(event.eventId, "DRAFT", event.lifecycleVersion + 1);
      }
      event.startDate = body.startDate;
      event.endDate = new Date(Date.parse(body.startDate) + (length - 1) * 86_400_000).toISOString().slice(0, 10);
      followEventPeriod(event.eventId);
      bumpFeed(event.eventId, "home");
      bumpFeed(event.eventId, "schedule");
    }
    return HttpResponse.json(toDetail(event));
  }),
];

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function toListItem(event: StoredEvent): EventListItem {
  return {
    eventId: event.eventId,
    name: event.name,
    lifecycleStatus: event.lifecycleStatus,
    startDate: event.startDate,
    endDate: event.endDate,
    place: event.place,
    eventType: event.eventType,
    dates: event.dates ?? null,
  };
}

/**
 * `dates` (#1324) as the server reads it: absent or null is every day; otherwise dates inside the
 * period that start and end on it. A list that leaves no day out is every day too. False when wrong.
 */
function mockDates(value: unknown, startDate: string | null, endDate: string | null): string[] | null | false {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || !startDate || !endDate || !value.every(isDate)) return false;
  const sorted = [...new Set(value as string[])].sort();
  if (sorted[0] !== startDate || sorted[sorted.length - 1] !== endDate) return false;
  return consecutive(sorted) ? null : sorted;
}

function toDetail(event: StoredEvent) {
  return {
    ...toListItem(event),
    lifecycleVersion: event.lifecycleVersion,
    spaceId: event.spaceId,
    spaceName: spaceNameOf(event.spaceId),
    features: featuresOf(event.eventId),
    timeZone: eventZoneOf(event.eventId),
    checkInDaily: Boolean(event.checkInDaily),
    words: parseWordKeys(event.words),
  };
}

/** The field a bad `words` body names, like OperatorEventCommandService#parseWords, or null. */
function wordsError(value: unknown): string | null {
  if (!isRecord(value) || Object.keys(value).length === 0) return "words";
  const allowed: Record<string, readonly string[]> = { cohort: COHORT_WORDS, meeting: MEETING_WORDS, group: GROUP_WORDS };
  for (const [key, word] of Object.entries(value)) {
    if (!(key in allowed)) return `words.${key}`;
    if (typeof word !== "string" || !allowed[key].includes(word)) return `words.${key}`;
  }
  return null;
}

/**
 * Features on per event (#1003, as EventFeatureService): seeded events have all on, like the server's
 * migration (#1004); an event made here starts with all off (#1007); turning one off only hides it.
 */
const offFeatures = new Map<string, Set<string>>();
/** 회비 (DEC-132) and 팀 (#1273) came after #1004: a seeded event has them off, as on the server. */
const SEEDED_OFF = ["fees", "teams", "questions", "expenses"];
export function featuresOf(eventId: string): string[] {
  const off = offFeatures.get(eventId) ?? new Set(SEEDED_OFF);
  return EVENT_FEATURES.filter((feature) => !off.has(feature));
}
export function resetEventFeatures(): void {
  offFeatures.clear();
}
function featureRoute(request: Request, params: Record<string, unknown>, cookies: Record<string, string>, on: boolean) {
  if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  const eventId = String(params.eventId);
  const event = eventById(eventId);
  if (!event) return problem(404, "RESOURCE_NOT_FOUND");
  if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
  if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED");
  const feature = String(params.feature);
  if (!(EVENT_FEATURES as readonly string[]).includes(feature)) return problem(400, "VALIDATION_FAILED");
  const off = offFeatures.get(eventId) ?? new Set<string>(SEEDED_OFF);
  if (on) off.delete(feature);
  else off.add(feature);
  offFeatures.set(eventId, off);
  return HttpResponse.json({ features: featuresOf(eventId) });
}

function numberParam(url: URL, name: string): number {
  const raw = url.searchParams.get(name);
  const value = raw === null ? 0 : Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Trash, restore and the trash list are for an active organization OWNER or ADMIN only (#888). */
function refuseNonAdmin(userId: string, spaceId: string) {
  const role = spacesFor(userId).find((space) => space.spaceId === spaceId)?.role;
  if (!role) return problem(404, "RESOURCE_NOT_FOUND");
  if (role !== "OWNER" && role !== "ADMIN") return problem(403, "FORBIDDEN");
  return undefined;
}

/** Today in Korea, `YYYY-MM-DD`. */
function seoulToday(now: Date = new Date(), timeZone = "Asia/Seoul"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
