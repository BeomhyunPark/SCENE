import { asMember } from "./asMember";
import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { featuresOf } from "./events";
import { csrfMatches } from "../csrf";
import { notifyOperators, operatorsWith } from "../notificationStore";
import { eventById, operatorRequests } from "../operatorStore";
import { notifyParticipants } from "../participantNotificationStore";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import {
  addQuestion,
  faqsOf,
  findQuestion,
  hasFaq,
  mine,
  operatorQuestion,
  putFaq,
  questionsOf,
  removeFaq,
} from "../questionStore";
import { permissionsFor } from "../taskStore";

const BODY_MAX = 1000;
const FAQ_MAX = 200;

/** 질문 (DEC-157), shaped like QuestionController and ParticipantQuestionController. */
export const questionHandlers = [
  http.get("/api/v1/operator/events/:eventId/questions", ({ request, params }) => {
    const gate = open(String(params.eventId));
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    return HttpResponse.json({ questions: questionsOf(gate.eventId).map(operatorQuestion), faqs: faqsOf(gate.eventId) });
  }),
  http.put("/api/v1/operator/events/:eventId/questions/:questionId/answer", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const answer = text(body?.answer, BODY_MAX);
    if (!answer) return invalid("answer");
    const faqBody = body?.faq;
    let faqQuestion: string | null = null;
    if (faqBody !== undefined && faqBody !== null) {
      faqQuestion = typeof faqBody === "object" ? text((faqBody as Record<string, unknown>).question, FAQ_MAX) : null;
      if (!faqQuestion) return invalid("faq.question");
    }
    const row = findQuestion(gate.eventId, String(params.questionId));
    if (!row) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const first = row.answer === null;
    let faq = null;
    if (faqQuestion) {
      faq = putFaq(gate.eventId, row.faqId && hasFaq(gate.eventId, row.faqId) ? row.faqId : null, faqQuestion, answer);
      row.faqId = faq.faqId;
    }
    row.answer = answer;
    row.answeredAt = new Date().toISOString();
    row.answeredByName = gate.actorName;
    if (first) {
      notifyParticipants(gate.eventId, [row.participantId], {
        kind: "QUESTION_ANSWERED",
        target: { type: "QUESTION", id: row.questionId },
        title: "질문에 답변이 왔어요",
        body: null,
      });
    }
    return HttpResponse.json({ question: operatorQuestion(row), faq });
  }),
  // DEC-188. No AI here: drafts come from setAnswerDrafts. "실패" in the question answers 502.
  http.post("/api/v1/operator/events/:eventId/questions/:questionId/answer-draft", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const row = findQuestion(gate.eventId, String(params.questionId));
    if (!row || !operatorQuestion(row).mayDraft) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    if (row.body.includes("실패")) return problem(502, "AI_FAILED");
    return HttpResponse.json(mockDraft(row.body));
  }),
  http.post("/api/v1/operator/events/:eventId/faqs", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const question = text(body?.question, FAQ_MAX);
    if (!question) return invalid("question");
    const answer = text(body?.answer, BODY_MAX);
    if (!answer) return invalid("answer");
    return HttpResponse.json(putFaq(gate.eventId, null, question, answer));
  }),
  http.put("/api/v1/operator/events/:eventId/faqs/:faqId", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const question = text(body?.question, FAQ_MAX);
    if (!question) return invalid("question");
    const answer = text(body?.answer, BODY_MAX);
    if (!answer) return invalid("answer");
    const faqId = String(params.faqId);
    if (!hasFaq(gate.eventId, faqId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    return HttpResponse.json(putFaq(gate.eventId, faqId, question, answer));
  }),
  http.delete("/api/v1/operator/events/:eventId/faqs/:faqId", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    if (!removeFaq(gate.eventId, String(params.faqId))) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/v1/participant/questions", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      if (!featuresOf(participant.eventId).includes("questions")) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
      return HttpResponse.json(
        { mine: questionsOf(participant.eventId, participant.participantId).map(mine), faqs: faqsOf(participant.eventId) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }),
  ),
  http.post("/api/v1/participant/questions", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const raw = (await request.clone().json().catch(() => null)) as Record<string, unknown> | null;
    return asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      if (!featuresOf(participant.eventId).includes("questions")) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
      const body = text(raw?.body, BODY_MAX);
      if (!body) return invalid("body");
      if (eventById(participant.eventId)?.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED");
      const row = addQuestion(participant.eventId, participant.participantId, body);
      notifyOperators(participant.eventId, operatorsWith(participant.eventId, "PARTICIPANT_READ"), {
        kind: "QUESTION_ASKED",
        target: { type: "QUESTIONS", id: null },
        title: "새 질문이 왔어요",
        body: null,
      });
      return HttpResponse.json(mine(row), { headers: { "Cache-Control": "no-store" } });
    });
  }),
];

const NO_DRAFT = { answer: null as string | null, sources: [] as { type: string; title: string; text: string }[] };
let drafts: { word: string; draft: typeof NO_DRAFT }[] = [];

/** Test and mock-click seam: a question containing `word` gets this draft; any other gets none. */
export function setAnswerDrafts(next: typeof drafts): void {
  drafts = next;
}

function mockDraft(body: string) {
  return drafts.find((item) => body.includes(item.word))?.draft ?? NO_DRAFT;
}

function open(eventId: string, write = false): { eventId: string; actorName: string } | { status: number; code: string } {
  const operator = currentOperator();
  if (!operator) return { status: 401, code: "AUTHENTICATION_REQUIRED" };
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  if (!("effective" in perms) || !perms.effective.includes("PARTICIPANT_READ")) return { status: 403, code: "FORBIDDEN" };
  if (write && event.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  return { eventId, actorName: operator.displayName };
}

function invalid(field: string) {
  return problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && [...trimmed].length <= max ? trimmed : null;
}
