import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { eventById, operatorRequests } from "../operatorStore";
import { currentOperator } from "./session";

/** Shaped like EventOverviewController (#1208). Kept in memory per event; the mock checks only login and limits. */
type Overview = { purpose: string | null; audience: string | null; budgetWon: number | null };

export const eventOverviews = new Map<string, Overview>();

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export const eventOverviewHandlers = [
  http.get("/api/v1/operator/events/:eventId/overview", ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "NOT_FOUND");
    return HttpResponse.json(eventOverviews.get(eventId) ?? { purpose: null, audience: null, budgetWon: null });
  }),
  http.put("/api/v1/operator/events/:eventId/overview", async ({ request, cookies, params }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "NOT_FOUND");
    const body = (await request.json()) as Record<string, unknown> | null;
    operatorRequests.push({ method: "PUT", url: new URL(request.url).pathname, body });
    const purpose = text(body?.purpose);
    const audience = text(body?.audience);
    const budget = body?.budgetWon ?? null;
    if (purpose && purpose.length > 200) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "purpose" }] });
    if (audience && audience.length > 100) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "audience" }] });
    if (budget !== null && (typeof budget !== "number" || !Number.isInteger(budget) || budget < 0 || budget > 10_000_000_000))
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "budgetWon" }] });
    const saved = { purpose, audience, budgetWon: budget as number | null };
    eventOverviews.set(eventId, saved);
    return HttpResponse.json(saved);
  }),
];
