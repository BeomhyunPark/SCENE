import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { readHome, readUpdates } from "../participantFeedStore";
import { checkedInAtOf } from "../checkInStore";
import { withdrawFromBoard } from "../groupStore";
import { currentParticipant, readOwnApplication, reviseOwnApplication, withdrawOwnApplication } from "../participantStore";
import { problem } from "../problem";
import { asMember } from "./asMember";

/** Shaped like participant-home-contract §3·§4 (B2) and api.md "참가자 신청" (A4). Session only; PUT needs CSRF. */
export const participantHomeHandlers = [
  http.get("/api/v1/participant/home", () => {
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    const home = readHome(participant.eventId, participant);
    if (!home) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    return HttpResponse.json(home, { headers: { "Cache-Control": "no-store" } });
  }),
  http.get("/api/v1/participant/updates", () => {
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    return HttpResponse.json(readUpdates(participant.eventId, participant.participantId), {
      headers: { "Cache-Control": "no-store" },
    });
  }),
  http.get("/api/v1/participant/application", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const application = readOwnApplication();
      if (!application) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
      return HttpResponse.json({ ...application, checkedIn: checkedIn(participant.eventId, participant.participantId) });
    })),
  // #817: the person withdraws their own application; 204 and the session ends.
  http.post("/api/v1/participant/application/withdraw", ({ request, cookies }) =>
    asMember(request, async () => {
      if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
      const text = await request.text();
      let body: unknown;
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        body = null;
      }
      const result = withdrawOwnApplication(body, checkedIn);
      if ("code" in result) {
        return problem(result.status, result.code, { detail: "hidden", ...(result.reason ? { reason: result.reason } : {}) });
      }
      withdrawFromBoard(result.eventId, result.participantId);
      return new HttpResponse(null, { status: 204 });
    })),
  http.put("/api/v1/participant/application", ({ request, cookies }) =>
    asMember(request, async () => {
      if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const text = await request.text();
      let body: unknown;
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        body = null;
      }
      const result = reviseOwnApplication(body);
      if ("code" in result) {
        return problem(result.status, result.code, {
          detail: "hidden",
          ...(result.revision === undefined ? {} : { revision: result.revision }),
        });
      }
      return HttpResponse.json({ ...result, checkedIn: checkedIn(participant.eventId, participant.participantId) });
    })),
];

function checkedIn(eventId: string, participantId: string): boolean {
  return checkedInAtOf(eventId, participantId) !== null;
}
