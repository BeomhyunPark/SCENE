import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { countOf, participantScope } from "../headcountStore";
import { problem } from "../problem";
import { currentParticipant } from "../participantStore";
import {
  assignRides,
  createRide,
  deleteRide,
  publishRides,
  readParticipantRides,
  readRideBoard,
  reorderRides,
  updateRide,
  type RideFailure,
} from "../rideBoardStore";
import { currentOperator } from "./session";

/** Shaped like RideController and ParticipantRideController (DEC-118, DEC-134, api.md "차량"). */
const base = "/api/v1/operator/events/:eventId";

type Params = Record<string, string | readonly string[] | undefined>;
type Handler = (
  eventId: string,
  actorId: string,
  request: Request,
  params: Params,
) => Promise<object> | object;

function read(handler: Handler) {
  return async ({ params, request }: { params: Params; request: Request }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(
      await handler(String(params.eventId), operator.userId, request, params),
    );
  };
}

function write(handler: Handler, status = 200) {
  return async ({
    params,
    request,
    cookies,
  }: {
    params: Params;
    request: Request;
    cookies: Record<string, string>;
  }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return reply(
      await handler(String(params.eventId), operator.userId, request, params),
      status,
    );
  };
}

export const rideHandlers = [
  http.get(
    `${base}/ride-board`,
    read((eventId, actorId, request) =>
      readRideBoard(eventId, actorId, new URL(request.url)),
    ),
  ),
  http.post(
    `${base}/rides`,
    write(
      async (eventId, actorId, request) =>
        createRide(eventId, actorId, await readJson(request)),
      201,
    ),
  ),
  // Before `rides/:rideId` so "order" and "publish" are not read as a ride id.
  http.post(
    `${base}/rides/publish`,
    write(async (eventId, actorId, request) =>
      publishRides(eventId, actorId, await readJson(request)),
    ),
  ),
  http.put(
    `${base}/rides/order`,
    write(async (eventId, actorId, request) =>
      reorderRides(eventId, actorId, await readJson(request)),
    ),
  ),
  http.patch(
    `${base}/rides/:rideId`,
    write(async (eventId, actorId, request, params) =>
      updateRide(
        eventId,
        String(params.rideId),
        actorId,
        await readJson(request),
      ),
    ),
  ),
  http.delete(
    `${base}/rides/:rideId`,
    write((eventId, actorId, request, params) =>
      deleteRide(eventId, String(params.rideId), actorId, new URL(request.url)),
    ),
  ),
  http.post(
    `${base}/ride-assignments`,
    write(async (eventId, actorId, request) =>
      assignRides(eventId, actorId, await readJson(request)),
    ),
  ),
  http.get("/api/v1/participant/rides", () => {
    const participant = currentParticipant();
    if (!participant)
      return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    const { eventId, participantId } = participant;
    const body = readParticipantRides(eventId, participantId);
    // 인원 확인 (DEC-176): the numbers of the people this reader counts.
    const rides = (body.myRides ?? []).map(({ rideId, ...ride }) => {
      const scope = participantScope(eventId, participantId, rideId);
      return {
        ...ride,
        headcount: scope ? { rideId, ...countOf(scope) } : null,
      };
    });
    return HttpResponse.json(
      body.myRides ? { ...body, myRide: rides[0], myRides: rides } : body,
      { headers: { "Cache-Control": "no-store" } },
    );
  }),
];

function reply(result: object, status = 200): Response {
  if (
    "status" in result &&
    typeof (result as { status: unknown }).status === "number" &&
    "code" in result
  ) {
    const failure = result as RideFailure;
    return problem(failure.status, failure.code, {
      errors: failure.errors,
      version: failure.version,
      boardVersion: failure.boardVersion,
      conflicts: failure.conflicts,
      reason: failure.reason,
      unassignedCount: failure.unassignedCount,
      detail: "hidden",
    });
  }
  return HttpResponse.json(result, { status });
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
