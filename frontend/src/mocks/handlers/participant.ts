import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { completionNoticeOf, markSubmitted, publicForm } from "../formStore";
import { eventById } from "../operatorStore";
import {
  applyAnotherPerson,
  clearParticipant,
  currentParticipant,
  kakaoMockEvents,
  openKakaoMockSession,
  openParticipantSession,
  lineEntry,
  submitPublicApplication,
  tableApplications,
} from "../participantStore";
import { posterIdOf } from "../shareCardStore";
import { problem } from "../problem";
import { admissionOf, admit, seatOf } from "../capacityStore";
import { retentionMonthsOf } from "./privacyCleanup";

export const participantHandlers = [
  http.get("/api/v1/public/events/:eventId/forms/:formId", ({ params }) => {
    const eventId = String(params.eventId);
    const found = eventById(eventId);
    if (!found) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const form = publicForm(eventId, String(params.formId));
    if (!("fields" in form)) return problem(form.status, form.code, { detail: "hidden", ...(form.opensAt ? { opensAt: form.opensAt } : {}) });
    const event = { name: found.name, startDate: found.startDate ?? null, endDate: found.endDate ?? null, place: found.place ?? null, dates: found.dates ?? null, posterId: posterIdOf(eventId) };
    return HttpResponse.json({
      formId: form.formId,
      event,
      startNotice: form.startNotice,
      fields: form.fields,
      retentionMonths: retentionMonthsOf(eventId),
      admission: admissionOf(eventId, tableApplications(eventId).length),
    });
  }),
  http.post("/api/v1/public/events/:eventId/forms/:formId/applications", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const submitted = submitPublicApplication(String(params.eventId), String(params.formId), await readJson(request));
    if ("code" in submitted) return failure(submitted);
    if (!submitted.revised) markSubmitted(String(params.eventId), String(params.formId));
    const eventId = String(params.eventId);
    const entry = submitted.revised ? null : lineEntry(eventId, submitted.participantId);
    // DEC-158: the table counts only seated people, so the newcomer is left out of `confirmed`.
    if (entry) admit(eventId, { participantId: submitted.participantId, ...entry }, tableApplications(eventId).length - 1);
    return HttpResponse.json(
      {
        ...submitted,
        completionNotice: completionNoticeOf(eventId, String(params.formId)),
        seat: seatOf(eventId, submitted.participantId),
      },
      { status: submitted.revised ? 200 : 201 },
    );
  }),
  http.post("/api/v1/public/events/:eventId/participant-sessions", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const refused = openParticipantSession(String(params.eventId), await readJson(request));
    if (refused) return failure(refused);
    return new HttpResponse(null, { status: 204 });
  }),
  // #1240: the chooser after "카카오로 들어가기" without an event. The mock account applied to every
  // event that has a participant session to open.
  http.get("/api/v1/public/kakao/events", () =>
    HttpResponse.json(
      kakaoMockEvents().map((event) => ({
        eventId: event.id,
        name: event.name,
        startDate: event.startDate,
        endDate: event.endDate,
      })),
    ),
  ),
  http.post("/api/v1/public/kakao/events/:eventId", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const eventId = String(params.eventId);
    if (!openKakaoMockSession(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    return HttpResponse.json({ location: `/participate/${eventId}` });
  }),
  http.get("/api/v1/participant/me", () => {
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    return HttpResponse.json(participant);
  }),
  // DEC-130 §7: "한 명 더 신청하기".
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
