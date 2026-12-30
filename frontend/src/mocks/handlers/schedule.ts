import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import {
  addScheduleItems,
  choiceItem,
  createScheduleItem,
  deleteScheduleItem,
  moveCurrentCue,
  publishSchedule,
  readCueSheet,
  readHallScreen,
  readParticipantSchedule,
  readPublishedSchedule,
  readScheduleBoard,
  saveCueSheet,
  updateScheduleItem,
  setScheduleItemTeams,
  type ScheduleFailure,
} from "../scheduleStore";
import { choicePeople, participantChoices, pick, readChoices, saveChoices, setChoicesOpen, unpickedPeople } from "../scheduleChoiceStore";
import { bumpFeed } from "../participantFeedStore";
import { notifyParticipants } from "../participantNotificationStore";
import { asMember } from "./asMember";
import type { ScheduleChoice } from "../../api/scheduleChoices";
import { currentOperator } from "./session";

/** Shaped like ScheduleController and ParticipantScheduleController (#435, api.md "일정표"). */
const base = "/api/v1/operator/events/:eventId/schedule";

export const scheduleHandlers = [
  http.get(base, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readScheduleBoard(String(params.eventId), operator.userId);
    return isFailure(result) ? failure(result) : HttpResponse.json(result);
  }),
  http.get(`${base}/published`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readPublishedSchedule(String(params.eventId), operator.userId);
    return isFailure(result) ? failure(result) : HttpResponse.json(result);
  }),
  http.post(`${base}/items`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(createScheduleItem(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.post(`${base}/items/batch`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(addScheduleItems(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.patch(`${base}/items/:itemId`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(updateScheduleItem(String(params.eventId), String(params.itemId), operator.userId, await readJson(request)));
  }),
  http.put(`${base}/items/:itemId/teams`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(setScheduleItemTeams(String(params.eventId), String(params.itemId), operator.userId, await readJson(request)));
  }),
  http.get(`${base}/items/:itemId/cues`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readCueSheet(String(params.eventId), String(params.itemId), operator.userId));
  }),
  http.get(`${base}/items/:itemId/hall-screen`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readHallScreen(String(params.eventId), String(params.itemId), operator.userId));
  }),
  http.put(`${base}/items/:itemId/cues`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(saveCueSheet(String(params.eventId), String(params.itemId), operator.userId, await readJson(request)));
  }),
  http.post(`${base}/items/:itemId/cues/current`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(moveCurrentCue(String(params.eventId), String(params.itemId), operator.userId, await readJson(request)));
  }),
  http.delete(`${base}/items/:itemId`, ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(deleteScheduleItem(String(params.eventId), String(params.itemId), operator.userId, new URL(request.url)));
  }),
  http.post(`${base}/publish`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(publishSchedule(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.get(`${base}/items/:itemId/choices`, ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return choiceState(params);
  }),
  http.put(`${base}/items/:itemId/choices`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const body = (await readJson(request)) as { expectedVersion: number; choices: ScheduleChoice[]; dropPicks?: boolean };
    const failed = saveChoices(String(params.itemId), body.expectedVersion, body.choices, body.dropPicks === true);
    if (failed) return problem(409, failed);
    bumpFeed(String(params.eventId), "schedule");
    return choiceState(params);
  }),
  http.post(`${base}/items/:itemId/choices/open`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const body = (await readJson(request)) as { open: boolean; notify?: boolean };
    if (!setChoicesOpen(String(params.itemId), body.open)) return problem(409, "INVALID_STATE_TRANSITION", { reason: "NO_CHOICES" });
    bumpFeed(String(params.eventId), "schedule");
    if (body.open && body.notify) remindUnpicked(params);
    return choiceState(params);
  }),
  http.get(`${base}/items/:itemId/choices/people`, ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ people: choicePeople(String(params.eventId), String(params.itemId)) });
  }),
  http.put(`${base}/items/:itemId/choices/people/:participantId`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const body = (await readJson(request)) as { choiceId: string | null };
    const failed = pick(String(params.itemId), String(params.participantId), body.choiceId);
    if (failed) return problem(failed === "CHOICE_FULL" ? 409 : 404, failed);
    bumpFeed(String(params.eventId), "schedule");
    return choiceState(params);
  }),
  http.post(`${base}/items/:itemId/choices/remind`, ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    return HttpResponse.json({ notifiedCount: remindUnpicked(params) });
  }),
  http.get("/api/v1/participant/schedule/items/:itemId/choices", ({ params, request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const item = choiceItem(participant.eventId, String(params.itemId));
      if (!item?.published) return problem(404, "RESOURCE_NOT_FOUND");
      return HttpResponse.json(participantChoices(String(params.itemId), participant.participantId, item.started));
    }),
  ),
  http.put("/api/v1/participant/schedule/items/:itemId/choices/mine", ({ params, request, cookies }) =>
    asMember(request, async () => {
      if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const itemId = String(params.itemId);
      const item = choiceItem(participant.eventId, itemId);
      if (!item?.published) return problem(404, "RESOURCE_NOT_FOUND");
      const body = (await readJson(request)) as { choiceId: string };
      if (!participantChoices(itemId, participant.participantId, item.started).open) return problem(409, "CHOICE_CLOSED");
      const failed = pick(itemId, participant.participantId, body.choiceId);
      if (failed) return problem(failed === "CHOICE_FULL" ? 409 : 404, failed);
      return HttpResponse.json(participantChoices(itemId, participant.participantId, item.started));
    }),
  ),
  http.get("/api/v1/participant/schedule", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      return HttpResponse.json(readParticipantSchedule(participant.eventId, participant.participantId), {
        headers: { "Cache-Control": "no-store" },
      });
    }),
  ),
];

type ItemParams = { eventId?: string | readonly string[]; itemId?: string | readonly string[] };

function choiceState(params: ItemParams): Response {
  const eventId = String(params.eventId);
  const itemId = String(params.itemId);
  const item = choiceItem(eventId, itemId);
  if (!item) return problem(404, "RESOURCE_NOT_FOUND");
  return HttpResponse.json(readChoices(eventId, itemId, { started: item.started, published: item.published }));
}

function remindUnpicked(params: ItemParams): number {
  const eventId = String(params.eventId);
  const itemId = String(params.itemId);
  const item = choiceItem(eventId, itemId);
  if (!item?.published) return 0;
  return notifyParticipants(eventId, unpickedPeople(eventId, itemId), { kind: "SCHEDULE_CHOICE", target: { type: "SCHEDULE_CHOICE", id: itemId }, title: "선택 특강을 골라 주세요", body: item.title });
}

function reply(result: ScheduleFailure | { status: number; body: unknown }): Response {
  if ("body" in result) return HttpResponse.json(result.body as Record<string, unknown>, { status: result.status });
  return failure(result);
}

function failure(result: ScheduleFailure): Response {
  const { status, code, ...extensions } = result;
  return HttpResponse.json(
    { type: `urn:scene:problem:${code.toLowerCase().replaceAll("_", "-")}`, title: code, status, detail: "hidden", code, ...extensions },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

function isFailure(value: object): value is ScheduleFailure {
  return "status" in value && typeof (value as { status: unknown }).status === "number" && "code" in value;
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length === 0) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
