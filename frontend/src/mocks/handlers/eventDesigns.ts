import { HttpResponse, http } from "msw";
import { csrfMatches } from "../csrf";
import { readEventDesign, writeEventDesign } from "../eventDesignStore";
import { currentOperator } from "./session";
import { problem } from "../problem";

const PATH = "/api/v1/operator/events/:eventId/designs/:kind";

/** 행사 디자인 저장 (DEC-186, backend/docs/api.md). */
export const eventDesignHandlers = [
  http.get(PATH, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readEventDesign(String(params.eventId), operator.userId, String(params.kind));
    if ("status" in result) return problem(result.status, result.code);
    return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }),
  http.put(PATH, async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.json().catch(() => null)) as { document?: unknown; expectedVersion?: unknown } | null;
    const result = writeEventDesign(String(params.eventId), operator.userId, String(params.kind), body?.document, body?.expectedVersion);
    if ("status" in result) return problem(result.status, result.code, "extra" in result ? result.extra : undefined);
    return HttpResponse.json(result);
  }),
];
