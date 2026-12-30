import { http, HttpResponse } from "msw";
import type { OneLineChange } from "../../api/oneLine";
import { csrfMatches } from "../csrf";
import { applyLine, oneLineAvailable, previewLine } from "../oneLineStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/** Shaped like OneLineController (DEC-179). "실패" answers 502 AI_FAILED, "크레딧" 429 AI_CREDITS_EXHAUSTED. */
const PATH = "/api/v1/operator/events/:eventId/one-line";
const noStore = { headers: { "Cache-Control": "no-store" } };

function gate(request: Request, cookies: Record<string, string>, eventId: string) {
  if (request.method === "POST" && !csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND");
  return operator;
}

export const oneLineHandlers = [
  http.get(PATH, ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    return HttpResponse.json({ available: oneLineAvailable(eventId, operator.userId) }, noStore);
  }),
  http.post(PATH, async ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    if (!oneLineAvailable(eventId, operator.userId)) return problem(403, "FORBIDDEN");
    const body = (await request.json().catch(() => null)) as { text?: unknown; picks?: { word: string; participantId: string }[] } | null;
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 300) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "text" }] });
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    if (text.includes("크레딧")) return problem(429, "AI_CREDITS_EXHAUSTED");
    return HttpResponse.json(previewLine(eventId, operator.userId, text, body?.picks ?? []), noStore);
  }),
  http.post(`${PATH}/apply`, async ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    if (!oneLineAvailable(eventId, operator.userId)) return problem(403, "FORBIDDEN");
    const body = (await request.json().catch(() => null)) as { changes?: OneLineChange[] } | null;
    if (!Array.isArray(body?.changes) || body.changes.length === 0) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "changes" }] });
    const applied = applyLine(eventId, operator.userId, body.changes);
    if ("status" in applied) return problem(applied.status, applied.code, "reason" in applied ? { reason: applied.reason } : undefined);
    return HttpResponse.json(applied);
  }),
];
