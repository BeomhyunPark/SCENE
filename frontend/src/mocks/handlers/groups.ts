import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import {
  appointLeaders,
  assign,
  createGroup,
  deleteGroup,
  publish,
  readBoard,
  readContact,
  readPrintout,
  readPublishedGroups,
  renameGroup,
  reorderGroups,
  reorderMembers,
  resetGroups,
  setLeaders,
  type GroupFailure,
} from "../groupStore";
import { readParticipantSettings, saveParticipantSettings } from "../participantSettingsStore";
import { leaderPairRefused, mayManageSeparations } from "../groupSeparationStore";
import { problem } from "../problem";
import { publishedVehiclesOf } from "../rideBoardStore";
import { currentOperator } from "./session";

/** Shaped like GroupController (#299), the publish of #300 and the operator published read (#288). */
const base = "/api/v1/operator/events/:eventId";

export const groupHandlers = [
  // DEC-083 §2 (#452): the roster switch sits on the 조 편성 screen, so its mock lives here.
  http.get(`${base}/participant-settings`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readParticipantSettings(String(params.eventId), operator.userId));
  }),
  http.put(`${base}/participant-settings`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(saveParticipantSettings(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.get(`${base}/group-board`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readBoard(String(params.eventId), operator.userId));
  }),
  http.get(`${base}/group-board/participants/:participantId/contact`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readContact(String(params.eventId), operator.userId, String(params.participantId)));
  }),
  http.get(`${base}/printout`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const printout = readPrintout(String(params.eventId), operator.userId);
    return reply("status" in printout ? printout : { ...printout, rides: publishedVehiclesOf(String(params.eventId)) });
  }),
  http.get(`${base}/groups/published`, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(readPublishedGroups(String(params.eventId), operator.userId));
  }),
  http.post(`${base}/groups`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(createGroup(String(params.eventId), operator.userId, await readJson(request)), 201);
  }),
  // Registered before `groups/:groupId` so "order" and "publish" are not read as a group id.
  http.post(`${base}/groups/publish`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(publish(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.post(`${base}/groups/reset`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(resetGroups(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.put(`${base}/groups/order`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(reorderGroups(String(params.eventId), operator.userId, await readJson(request)));
  }),
  http.patch(`${base}/groups/:groupId`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(renameGroup(String(params.eventId), String(params.groupId), operator.userId, await readJson(request)));
  }),
  http.delete(`${base}/groups/:groupId`, ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(deleteGroup(String(params.eventId), String(params.groupId), operator.userId, new URL(request.url)));
  }),
  http.put(`${base}/groups/:groupId/members/order`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(reorderMembers(String(params.eventId), String(params.groupId), operator.userId, await readJson(request)));
  }),
  http.post(`${base}/groups/leaders`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(appointLeaders(String(params.eventId), operator.userId, await readJson(request)), 201);
  }),
  http.put(`${base}/groups/:groupId/leaders`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await readJson(request);
    // DEC-125 §2-1: only a holder of GROUP_SEPARATION_MANAGE is stopped; anyone else saves as without pairs.
    const refused =
      mayManageSeparations(String(params.eventId), operator.userId) && leaderPairRefused(String(params.eventId), String(params.groupId), body);
    if (refused) return problem(400, "VALIDATION_FAILED", { reason: "NOT_ALLOWED_TOGETHER" });
    return reply(setLeaders(String(params.eventId), String(params.groupId), operator.userId, body));
  }),
  http.post(`${base}/group-assignments`, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(assign(String(params.eventId), operator.userId, await readJson(request)));
  }),
];

function reply(result: object, status = 200): Response {
  if (isFailure(result)) {
    return problem(result.status, result.code, {
      errors: result.errors,
      version: result.version,
      boardVersion: result.boardVersion,
      conflicts: result.conflicts,
      reason: result.reason,
      participantIds: result.participantIds,
      unassignedCount: result.unassignedCount,
      detail: "hidden",
    });
  }
  return HttpResponse.json(result, { status });
}

function isFailure(value: object): value is GroupFailure {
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
