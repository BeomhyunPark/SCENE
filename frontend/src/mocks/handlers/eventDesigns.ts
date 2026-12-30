import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { readEventDesign, writeEventDesign } from "../eventDesignStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

const path = "/api/v1/operator/events/:eventId/designs/:kind";

/** 행사 디자인 저장 (DEC-186), shaped like EventDesignController. */
export const eventDesignHandlers = [
  http.get(path, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readEventDesign(String(params.eventId), String(params.kind), operator.userId);
    if ("status" in result) return problem(result.status, result.code);
    return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }),
  http.put(path, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.json().catch(() => null)) as { document?: unknown; expectedVersion?: unknown } | null;
    const result = writeEventDesign(String(params.eventId), String(params.kind), operator.userId, body?.document, body?.expectedVersion);
    if ("status" in result) return problem(result.status, result.code, "extra" in result ? result.extra : undefined);
    return HttpResponse.json(result);
  }),
];
