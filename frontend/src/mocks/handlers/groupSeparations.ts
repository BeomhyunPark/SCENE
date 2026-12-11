import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { addSeparationRow, listSeparations, removeSeparationRow } from "../groupSeparationStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/** Shaped like GroupSeparationController (DEC-123). */
const base = "/api/v1/operator/events/:eventId/group-separations";

function failed(value: unknown): value is { status: number; code: string } {
  return typeof value === "object" && value !== null && "code" in value && "status" in value;
}

export const groupSeparationHandlers = [
  http.get(base, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = listSeparations(String(params.eventId), operator.userId);
    return failed(result) ? problem(result.status, result.code) : HttpResponse.json(result);
  }),
  http.post(base, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await request.json().catch(() => null);
    const result = addSeparationRow(String(params.eventId), operator.userId, body);
    return failed(result) ? problem(result.status, result.code) : HttpResponse.json(result, { status: 201 });
  }),
  http.delete(`${base}/:separationId`, ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const failure = removeSeparationRow(String(params.eventId), operator.userId, String(params.separationId));
    return failure ? problem(failure.status, failure.code) : new HttpResponse(null, { status: 204 });
  }),
];
