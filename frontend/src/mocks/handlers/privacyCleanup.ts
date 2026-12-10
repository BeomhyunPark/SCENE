import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { eventById } from "../operatorStore";
import { submittedApplications } from "../participantStore";
import { problem } from "../problem";

/** Shaped like PrivacyCleanupController (DEC-113). Owner checks are left to the server tests. */
const runs = new Map<string, { executedAt: string; executedByDisplayName: string; deletedParticipants: number }>();

export function resetPrivacyCleanups(): void {
  runs.clear();
}

function state(eventId: string) {
  const event = eventById(eventId);
  const run = runs.get(eventId) ?? null;
  return {
    eventStatus: event?.lifecycleStatus ?? "ENDED",
    participants: run ? 0 : submittedApplications(eventId).length,
    lastRun: run,
  };
}

export const privacyCleanupHandlers = [
  http.get("/api/v1/operator/events/:eventId/privacy-cleanup", ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json(state(String(params.eventId)));
  }),
  http.post("/api/v1/operator/events/:eventId/privacy-cleanup", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const event = eventById(eventId);
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    if (event.lifecycleStatus !== "ENDED" && event.lifecycleStatus !== "ARCHIVED") {
      return problem(409, "INVALID_STATE_TRANSITION");
    }
    const body = (await request.json().catch(() => null)) as { eventName?: unknown } | null;
    if (typeof body?.eventName !== "string" || body.eventName.trim() !== event.name) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "eventName" }] });
    }
    runs.set(eventId, {
      executedAt: new Date().toISOString(),
      executedByDisplayName: "Owner",
      deletedParticipants: submittedApplications(eventId).length,
    });
    return HttpResponse.json(state(eventId));
  }),
];
