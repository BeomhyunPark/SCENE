import { checkDay } from "../../api/attendanceCheck";
import { http, HttpResponse } from "msw";
import { checkClosesOn, checkOpen, checkStateOf, pressCheck, startCheck } from "../attendanceCheckStore";
import { csrfMatches } from "../csrf";
import { requireEventRead } from "../formStore";
import { bumpFeed } from "../participantFeedStore";
import { notifyParticipants } from "../participantNotificationStore";
import { currentParticipant, tableApplications } from "../participantStore";
import { problem } from "../problem";
import { asMember } from "./asMember";
import { currentOperator } from "./session";

/** 참석 확인 (DEC-180). */
export const attendanceCheckHandlers = [
  http.get("/api/v1/operator/events/:eventId/attendance-check", ({ params }) => {
    const eventId = String(params.eventId);
    return refusal(eventId) ?? HttpResponse.json(body(eventId));
  }),
  http.put("/api/v1/operator/events/:eventId/attendance-check", async ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const refused = refusal(eventId);
    if (refused) return refused;
    const first = checkClosesOn(eventId) === null;
    startCheck(eventId, String(((await request.json()) as { closesOn: string }).closesOn));
    if (first) tell(eventId);
    bumpFeed(eventId, "home");
    return HttpResponse.json(body(eventId));
  }),
  http.post("/api/v1/operator/events/:eventId/attendance-check/remind", ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const refused = refusal(eventId);
    if (refused) return refused;
    if (checkClosesOn(eventId) === null) return problem(404, "RESOURCE_NOT_FOUND");
    if (!checkOpen(eventId)) return problem(409, "EDITS_CLOSED");
    tell(eventId);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/v1/participant/attendance-check", ({ request }) => asMember(request, () => own())),
  http.put("/api/v1/participant/attendance-check", ({ request, cookies }) =>
    asMember(request, async () => {
      if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
      const person = currentParticipant();
      const { changed } = (await request.json()) as { changed: boolean };
      if (person && !(checkOpen(person.eventId) && checkStateOf(person.eventId, person.participantId))) return problem(409, "EDITS_CLOSED");
      if (person) pressCheck(person.eventId, person.participantId, changed);
      return own();
    })),
];

function refusal(eventId: string) {
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  const gate = requireEventRead(eventId, operator.userId);
  return gate ? problem(gate.status, gate.code) : null;
}

function body(eventId: string) {
  return {
    closesOn: checkClosesOn(eventId),
    states: Object.fromEntries(
      tableApplications(eventId).flatMap((row) => {
        const state = checkStateOf(eventId, row.participantId);
        return state ? [[row.participantId, state]] : [];
      }),
    ),
  };
}

function own() {
  const person = currentParticipant();
  if (!person) return problem(401, "AUTHENTICATION_REQUIRED");
  const state = checkOpen(person.eventId) ? checkStateOf(person.eventId, person.participantId) : null;
  return HttpResponse.json({ closesOn: state ? checkClosesOn(person.eventId) : null, state });
}

/** Everyone with no answer: all of them when it starts. */
function tell(eventId: string) {
  const silent = tableApplications(eventId).filter((row) => checkStateOf(eventId, row.participantId) === "NONE");
  notifyParticipants(eventId, silent.map((row) => row.participantId), {
    kind: "ATTENDANCE_CHECK",
    target: { type: "EVENT", id: eventId },
    title: "신청한 내용에 변경이 있나요?",
    body: `${checkDay(checkClosesOn(eventId)!)}까지 확인해 주세요.`,
  });
}
