import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { requireEventRead } from "../formStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { posterImage, removePoster, savePoster, shareCardOf } from "../shareCardStore";
import { permissionsFor } from "../taskStore";
import { currentOperator } from "./session";

const BASE = "/api/v1/operator/events/:eventId/share-card";

/** Shaped like ShareCardController (DEC-174). */
export const shareCardHandlers = [
  http.get(BASE, ({ params }) => {
    const eventId = String(params.eventId);
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    return HttpResponse.json(shareCardOf(eventId, mayEdit(eventId)));
  }),
  http.put(`${BASE}/poster`, async ({ request, params, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(request, cookies, eventId);
    if (refused) return refused;
    const body = (await request.json().catch(() => null)) as { poster?: unknown; card?: unknown } | null;
    if (typeof body?.poster !== "string" || typeof body.card !== "string") return problem(400, "VALIDATION_FAILED");
    savePoster(eventId, { poster: body.poster, card: body.card });
    return HttpResponse.json(shareCardOf(eventId, true));
  }),
  http.delete(`${BASE}/poster`, ({ request, params, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(request, cookies, eventId);
    if (refused) return refused;
    removePoster(eventId);
    return HttpResponse.json(shareCardOf(eventId, true));
  }),
  http.get("/api/v1/public/posters/:posterId/:name", ({ params }) => {
    const data = posterImage(String(params.posterId), params.name === "card.jpg" ? "card" : "poster");
    if (!data) return problem(404, "RESOURCE_NOT_FOUND");
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    return new HttpResponse(bytes, { headers: { "Content-Type": "image/jpeg" } });
  }),
];

function mayEdit(eventId: string): boolean {
  const operator = currentOperator();
  if (!operator || eventById(eventId)?.lifecycleStatus === "ARCHIVED") return false;
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  return "effective" in perms && perms.effective.includes("EVENT_UPDATE");
}

function refuse(request: Request, cookies: Record<string, string>, eventId: string) {
  if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
  if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
  if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
  if (!mayEdit(eventId)) return problem(403, "FORBIDDEN");
  return null;
}
