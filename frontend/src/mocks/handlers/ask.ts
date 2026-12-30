import { http, HttpResponse } from "msw";
import type { AskOutcome } from "../../api/ask";
import { askNow, clearTalk, keepOutcome, readTalk } from "../askStore";
import { csrfMatches } from "../csrf";
import { requireEventRead } from "../formStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/** Shaped like AskController (DEC-193). "실패" answers 502 AI_FAILED, "크레딧" 429 AI_CREDITS_EXHAUSTED. */
const PATH = "/api/v1/operator/events/:eventId/ask";
const noStore = { headers: { "Cache-Control": "no-store" } };

function gate(request: Request, cookies: Record<string, string>, eventId: string) {
  if (request.method !== "GET" && !csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  const refused = requireEventRead(eventId, operator.userId);
  if (refused) return problem(refused.status, refused.code);
  if (request.method === "POST" && eventById(eventId)?.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED");
  return operator;
}

export const askHandlers = [
  http.get(PATH, ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    return HttpResponse.json(readTalk(eventId, operator.userId), noStore);
  }),
  http.post(PATH, async ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    const body = (await request.json().catch(() => null)) as { text?: unknown; sheetOpen?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 500) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "text" }] });
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    if (text.includes("크레딧")) return problem(429, "AI_CREDITS_EXHAUSTED");
    return HttpResponse.json(askNow(eventId, operator.userId, text, body?.sheetOpen === true));
  }),
  http.put(`${PATH}/:turnId`, async ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    const body = (await request.json().catch(() => null)) as { outcome?: AskOutcome | null } | null;
    if (body?.outcome === undefined) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "outcome" }] });
    if (!keepOutcome(eventId, operator.userId, String(params.turnId), body.outcome)) return problem(404, "RESOURCE_NOT_FOUND");
    return new HttpResponse(null, { status: 204 });
  }),
  http.delete(PATH, ({ request, cookies, params }) => {
    const eventId = String(params.eventId);
    const operator = gate(request, cookies, eventId);
    if (operator instanceof Response) return operator;
    clearTalk(eventId, operator.userId);
    return new HttpResponse(null, { status: 204 });
  }),
];
