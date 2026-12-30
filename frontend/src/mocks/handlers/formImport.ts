import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { IMPORTED_FORM } from "../fixtures/importedForm";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like FormImportController (DEC-175). The mock calls no AI: whatever comes in, one church's
 * form comes back. A text containing "실패" answers 502 AI_FAILED, and "없음" finds no question.
 */
export const formImportHandlers = [
  http.get("/api/v1/operator/form-import", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/form-import", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const input = (await request.json().catch(() => null)) as { text?: string; images?: unknown[] } | null;
    const text = (input?.text ?? "").trim();
    const images = Array.isArray(input?.images) ? input.images : [];
    if (text.length > 10_000 || images.length > 5 || (!text && images.length === 0)) return problem(400, "VALIDATION_FAILED");
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    return HttpResponse.json(text.includes("없음") ? { notice: "", questions: [] } : IMPORTED_FORM);
  }),
];
