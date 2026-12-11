import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { addTogetherRow, listTogethers, removeTogetherRow } from "../groupTogetherStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/** Shaped like GroupTogetherController (DEC-126 §11). */
const base = "/api/v1/operator/events/:eventId/group-togethers";

function failed(value: unknown): value is { status: number; code: string } {
  return typeof value === "object" && value !== null && "code" in value && "status" in value;
}

export const groupTogetherHandlers = [
  http.get(base, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = listTogethers(String(params.eventId), operator.userId);
    return failed(result) ? problem(result.status, result.code) : HttpResponse.json(result);
  }),
  http.post(base, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = await request.json().catch(() => null);
    const result = addTogetherRow(String(params.eventId), operator.userId, body);
    return failed(result) ? problem(result.status, result.code) : HttpResponse.json(result, { status: 201 });
  }),
  http.delete(`${base}/:togetherId`, ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const failure = removeTogetherRow(String(params.eventId), operator.userId, String(params.togetherId));
    return failure ? problem(failure.status, failure.code) : new HttpResponse(null, { status: 204 });
  }),
];
