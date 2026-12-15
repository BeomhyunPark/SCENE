import { http, HttpResponse } from "msw";
import { checkedInAtOf } from "../checkInStore";
import { readParticipantRooms } from "../participantRoomStore";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import { asMember } from "./asMember";

/**
 * Shaped like GET /api/v1/participant/rooms (api.md "숙소", #459): participant session only, no CSRF on GET.
 * DEC-110 like the server: before the arrival check-in the answer is `BEFORE_CHECK_IN`, leaders too.
 */
export const participantRoomHandlers = [
  http.get("/api/v1/participant/rooms", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const body = readParticipantRooms(participant.eventId, participant.participantId);
      const arrived = checkedInAtOf(participant.eventId, participant.participantId) !== null;
      const shown =
        body.status === "NOT_ELIGIBLE" || arrived
          ? body
          : { status: "BEFORE_CHECK_IN" as const, publishedAt: null, rosterScope: body.rosterScope, notLodging: false, myRoom: null, rooms: null };
      return HttpResponse.json(shown, {
        headers: { "Cache-Control": "no-store" },
      });
    })),
];
