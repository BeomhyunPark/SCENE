import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { eventById } from "../operatorStore";
import { submittedApplications } from "../participantStore";
import { problem } from "../problem";

/** Shaped like PrivacyCleanupController (DEC-113). Owner checks are left to the server tests. */
const runs = new Map<string, { executedAt: string; executedByDisplayName: string | null; deletedParticipants: number }>();

/** 보관 기간 (#1395): months after the last day, 12 unless the Owner chose less. */
const retention = new Map<string, number>();

export function resetPrivacyCleanups(): void {
  runs.clear();
  retention.clear();
}

export function retentionMonthsOf(eventId: string): number {
  return retention.get(eventId) ?? 12;
}

/** How many people the last run deleted, or null before one. */
export function clearedPeopleOf(eventId: string): number | null {
  return runs.get(eventId)?.deletedParticipants ?? null;
}

function plusMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

function state(eventId: string) {
  const event = eventById(eventId);
  const run = runs.get(eventId) ?? null;
  const participants = run ? 0 : submittedApplications(eventId).length;
  const months = retentionMonthsOf(eventId);
  return {
    eventStatus: event?.lifecycleStatus ?? "ENDED",
    participants,
    lastRun: run,
    retentionMonths: months,
    deleteOn: participants > 0 && event?.endDate ? plusMonths(event.endDate, months) : null,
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
  http.put("/api/v1/operator/events/:eventId/privacy-cleanup/retention", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND");
    const body = (await request.json().catch(() => null)) as { months?: unknown } | null;
    const months = body?.months;
    if (months !== 1 && months !== 3 && months !== 6 && months !== 12) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "months" }] });
    }
    if (months > retentionMonthsOf(eventId) && submittedApplications(eventId).length > 0) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "months" }] });
    }
    retention.set(eventId, months);
    return HttpResponse.json(state(eventId));
  }),
];
