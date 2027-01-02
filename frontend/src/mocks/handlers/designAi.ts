import { delay, http, HttpResponse } from "msw";
import type { HandLetters } from "../../api/eventDesignAi";
import { csrfMatches } from "../csrf";
import { chooseDesignDraft, designDraftPicture, findDesignDraft, fixDesignDraft, listDesignDrafts, saveDesignLetters, startDesignDrafts, stepDesignDraft, viewOfDesignDraft } from "../designDraftStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { permissionsFor } from "../taskStore";
import { currentOperator } from "./session";

const BASE = "/api/v1/operator/events/:eventId/design-ai/drafts";
/** 화면에서 만들어지는 모습이 보이도록. 시험에서는 기다리지 않는다. */
const work = () => delay(import.meta.env.MODE === "test" ? 0 : 1_500 + Math.random() * 1_500);

function refuse(eventId: string, way: "read" | "write", request?: Request, cookies?: Record<string, string>) {
  if (request && cookies && !csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  const event = eventById(eventId);
  if (!event) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  if ("status" in perms) return problem(perms.status, perms.code);
  if (!perms.effective.includes("EVENT_UPDATE")) return problem(403, "FORBIDDEN");
  return way === "write" && event.lifecycleStatus === "ARCHIVED" ? problem(409, "EVENT_ARCHIVED") : null;
}

/** Shaped like EventDesignAiController (DEC-190). A wish with "실패" answers 502 AI_FAILED. */
export const designAiHandlers = [
  http.get("/api/v1/operator/design-ai", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.get(BASE, ({ params }) => {
    const eventId = String(params.eventId);
    return refuse(eventId, "read") ?? HttpResponse.json(listDesignDrafts(eventId));
  }),
  http.post(BASE, async ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(eventId, "write", request, cookies);
    if (refused) return refused;
    const body = (await request.json().catch(() => null)) as { from?: string; wish?: string; theme?: string; verse?: string } | null;
    const wish = body?.wish?.trim() ?? "";
    await work();
    if (wish.includes("실패")) return problem(502, "AI_FAILED");
    if (body?.from) {
      if (!wish) return problem(400, "VALIDATION_FAILED");
      if (!fixDesignDraft(eventId, body.from, wish)) return problem(409, "CONFLICT");
    } else startDesignDrafts(eventId, wish, body?.theme?.trim() ?? "", body?.verse?.trim() ?? "");
    return HttpResponse.json(listDesignDrafts(eventId));
  }),
  http.post(`${BASE}/:draftId/next`, async ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(eventId, "write", request, cookies);
    if (refused) return refused;
    const row = findDesignDraft(eventId, String(params.draftId));
    if (!row) return problem(404, "RESOURCE_NOT_FOUND");
    const body = (await request.json().catch(() => null)) as { wide?: boolean } | null;
    await work();
    return HttpResponse.json(stepDesignDraft(row, body?.wide === true));
  }),
  http.post(`${BASE}/:draftId/letters`, ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(eventId, "write", request, cookies);
    if (refused) return refused;
    const row = findDesignDraft(eventId, String(params.draftId));
    return row ? HttpResponse.json(viewOfDesignDraft(row)) : problem(404, "RESOURCE_NOT_FOUND");
  }),
  http.put(`${BASE}/:draftId/letters`, async ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(eventId, "write", request, cookies);
    if (refused) return refused;
    const row = findDesignDraft(eventId, String(params.draftId));
    if (!row) return problem(404, "RESOURCE_NOT_FOUND");
    const given = (await request.json().catch(() => null)) as HandLetters | null;
    if (!given || !Array.isArray(given.poster)) return problem(400, "VALIDATION_FAILED");
    return saveDesignLetters(row, given) ? HttpResponse.json(listDesignDrafts(eventId)) : problem(409, "CONFLICT");
  }),
  http.put(`${BASE}/:draftId/chosen`, ({ params, request, cookies }) => {
    const eventId = String(params.eventId);
    const refused = refuse(eventId, "write", request, cookies);
    if (refused) return refused;
    if (!findDesignDraft(eventId, String(params.draftId))) return problem(404, "RESOURCE_NOT_FOUND");
    chooseDesignDraft(eventId, String(params.draftId));
    return HttpResponse.json(listDesignDrafts(eventId));
  }),
  http.get(`${BASE}/:draftId/:shape`, ({ params }) => {
    const row = findDesignDraft(String(params.eventId), String(params.draftId));
    const shape = (["portrait", "landscape", "banner", "sign", "cover"] as const).find((name) => params.shape === `${name}.jpg`);
    if (!row || !shape || !row[shape]) return problem(404, "RESOURCE_NOT_FOUND");
    if (import.meta.env.MODE === "test") return new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "Content-Type": "image/jpeg" } });
    return HttpResponse.redirect(new URL(designDraftPicture(row, shape), window.location.origin));
  }),
];
