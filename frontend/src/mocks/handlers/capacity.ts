import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import {
  capacitySettings,
  confirmSeat,
  draw,
  removeCapacity,
  saveCapacity,
  stateOf,
  type MockMethod,
} from "../capacityStore";
import { eventById, operatorRequests } from "../operatorStore";
import { tableApplications } from "../participantStore";
import { problem } from "../problem";
import { permissionsFor } from "../taskStore";

/** 정원과 대기 (DEC-158), shaped like CapacityController. */
export const capacityHandlers = [
  http.get("/api/v1/operator/events/:eventId/capacity", ({ request, params }) => {
    const gate = open(String(params.eventId), "PARTICIPANT_READ");
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    return HttpResponse.json(stateOf(gate.eventId, confirmed(gate.eventId)));
  }),
  http.put("/api/v1/operator/events/:eventId/capacity", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "PARTICIPANT_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const seats = body?.seats;
    if (typeof seats !== "number" || !Number.isInteger(seats) || seats < 1 || seats > 100_000) return invalid("seats");
    const method = body?.method;
    if (method !== "FIRST_COME" && method !== "LOTTERY" && method !== "MANUAL") return invalid("method");
    const version = capacitySettings(gate.eventId)?.version ?? 0;
    if (body?.expectedVersion !== version) return problem(409, "CONCURRENT_MODIFICATION", { version });
    saveCapacity(gate.eventId, seats, method as MockMethod, confirmed(gate.eventId));
    return HttpResponse.json(stateOf(gate.eventId, confirmed(gate.eventId)));
  }),
  http.delete("/api/v1/operator/events/:eventId/capacity", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "PARTICIPANT_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const stored = capacitySettings(gate.eventId);
    const expected = Number(new URL(request.url).searchParams.get("expectedVersion"));
    if (stored && stored.version !== expected) return problem(409, "CONCURRENT_MODIFICATION", { version: stored.version });
    removeCapacity(gate.eventId);
    return HttpResponse.json(stateOf(gate.eventId, confirmed(gate.eventId)));
  }),
  http.post("/api/v1/operator/events/:eventId/capacity/draw", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "PARTICIPANT_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const stored = capacitySettings(gate.eventId);
    if (stored?.method !== "LOTTERY") return problem(409, "INVALID_STATE_TRANSITION", { reason: "NOT_LOTTERY" });
    if (stored.drawnAt) return problem(409, "INVALID_STATE_TRANSITION", { reason: "ALREADY_DRAWN" });
    draw(gate.eventId, gate.actorName, confirmed(gate.eventId));
    return HttpResponse.json(stateOf(gate.eventId, confirmed(gate.eventId)));
  }),
  http.post("/api/v1/operator/events/:eventId/capacity/participants/:participantId/confirm", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "PARTICIPANT_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const participantId = String(params.participantId);
    const result = confirmSeat(gate.eventId, participantId) ? "CONFIRMED" : "ALREADY_CONFIRMED";
    return HttpResponse.json({ result, participantId });
  }),
];

function confirmed(eventId: string): number {
  return tableApplications(eventId).length;
}

function open(
  eventId: string,
  key: "PARTICIPANT_READ" | "PARTICIPANT_WRITE",
  write = false,
): { eventId: string; actorName: string } | { status: number; code: string } {
  const operator = currentOperator();
  if (!operator) return { status: 401, code: "AUTHENTICATION_REQUIRED" };
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  if (!("effective" in perms) || !perms.effective.includes(key)) return { status: 403, code: "FORBIDDEN" };
  if (write && (event.lifecycleStatus === "ARCHIVED" || event.lifecycleStatus === "ENDED")) {
    return { status: 409, code: event.lifecycleStatus === "ENDED" ? "EVENT_ENDED" : "EVENT_ARCHIVED" };
  }
  return { eventId, actorName: operator.displayName };
}

function invalid(field: string) {
  return problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
}
