import { http, HttpResponse } from "msw";
import { checkedInAtOf } from "../checkInStore";
import { readGroupMember, readParticipantGroup } from "../groupStore";
import { countOf, participantScope } from "../headcountStore";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import { asMember } from "./asMember";

/**
 * Shaped like GET /api/v1/participant/group (#300, DEC-083) and the leader's member detail (#452):
 * participant session only, no CSRF on GET. Every refusal of the detail is the same 404.
 *
 * DEC-110 like the server: before the arrival check-in only a leader in the latest publication sees
 * the group, and nobody's room shows in it until the reader has checked in.
 */
export const participantGroupHandlers = [
  http.get("/api/v1/participant/group", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const body = gate(participant.eventId, participant.participantId, readParticipantGroup(participant.eventId, participant.participantId));
      const scope = body.leaderView ? participantScope(participant.eventId, participant.participantId, null) : null;
      return HttpResponse.json(scope ? { ...body, leaderView: { ...body.leaderView, headcount: countOf(scope) } } : body);
    })),
  http.get("/api/v1/participant/group/members/:participantId", ({ request, params }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const member = readGroupMember(participant.eventId, participant.participantId, String(params.participantId));
      if (!member) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
      const arrived = checkedInAtOf(participant.eventId, participant.participantId) !== null;
      return HttpResponse.json(arrived ? member : { ...member, room: null }, { headers: { "Cache-Control": "no-store" } });
    })),
];

type GroupBody = ReturnType<typeof readParticipantGroup>;

function gate(eventId: string, participantId: string, body: GroupBody): GroupBody {
  if (body.status === "NOT_ELIGIBLE" || checkedInAtOf(eventId, participantId) !== null) return body;
  if (body.status !== "ASSIGNED" || !body.leaderView) {
    return { status: "BEFORE_CHECK_IN", publishedAt: null, group: null, leader: false, rosterVisible: false, members: null, leaderView: null };
  }
  if (!body.leaderView) return body;
  return { ...body, leaderView: { ...body.leaderView, members: body.leaderView.members.map((member) => ({ ...member, room: null })) } };
}
