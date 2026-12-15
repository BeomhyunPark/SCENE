import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { completionNoticeOf, markSubmitted, publicForm } from "../formStore";
import { eventById } from "../operatorStore";
import {
  applyAnotherPerson,
  clearParticipant,
  currentParticipant,
  openParticipantSession,
  participantPeople,
  submitPublicApplication,
  switchParticipant,
} from "../participantStore";
import { problem } from "../problem";

export const participantHandlers = [
  http.get("/api/v1/public/events/:eventId/forms/:formId", ({ params }) => {
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const form = publicForm(eventId, String(params.formId));
    if (!("fields" in form)) return problem(form.status, form.code, { detail: "hidden", ...(form.opensAt ? { opensAt: form.opensAt } : {}) });
    return HttpResponse.json({ formId: form.formId, fields: form.fields });
  }),
  http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const submitted = submitPublicApplication(String(params.eventId), String(params.formId), await readJson(request));
    if ("code" in submitted) return failure(submitted);
    if (!submitted.revised) markSubmitted(String(params.eventId), String(params.formId));
    return HttpResponse.json(
      { ...submitted, completionNotice: completionNoticeOf(String(params.eventId), String(params.formId)) },
      { status: submitted.revised ? 200 : 201 },
    );
  }),
  http.post("/api/v1/public/events/:eventId/participant-sessions", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const refused = openParticipantSession(String(params.eventId), await readJson(request));
    if (refused) return failure(refused);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/v1/participant/me", () => {
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    return HttpResponse.json(participant);
  }),
  // DEC-130: the people of one guardian, switching, and "한 명 더 신청하기".
  http.get("/api/v1/participant/people", () => {
    const people = participantPeople();
    if (!people) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    return HttpResponse.json(people);
  }),
  http.post("/api/v1/participant/people/switch", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const body = await readJson(request);
    const refused = switchParticipant(typeof body === "object" && body !== null ? (body as Record<string, unknown>).participantId : null);
    if (refused) return failure(refused);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("/api/v1/participant/people/apply", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const apply = applyAnotherPerson();
    if ("code" in apply) return failure(apply);
    return HttpResponse.json(apply);
  }),
  http.post("/api/v1/participant/auth/logout", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    clearParticipant();
    return new HttpResponse(null, { status: 204 });
  }),
];

function failure(refused: { status: number; code: string; retryAfterSeconds?: number }) {
  return problem(refused.status, refused.code, {
    detail: "hidden",
    ...(refused.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: refused.retryAfterSeconds }),
  });
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length === 0) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
