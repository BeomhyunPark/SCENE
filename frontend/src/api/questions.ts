import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 질문 (DEC-157, api.md "질문"). A participant asks; only they and the operators who read the roster
 * (`PARTICIPANT_READ`) see it. 자주 묻는 질문 is operator text without a name that every participant reads.
 */
export const QUESTION_BODY_MAX = 1000;
export const FAQ_QUESTION_MAX = 200;

export type Faq = { faqId: string; question: string; answer: string; updatedAt: string };

export type OperatorQuestion = {
  questionId: string;
  participantId: string;
  name: string;
  cohort: string | null;
  body: string;
  answer: string | null;
  askedAt: string;
  answeredAt: string | null;
  answeredByName: string | null;
  faqId: string | null;
  /**
   * Whether "AI로 답변 쓰기" is offered (DEC-188): the server has a key, January 7, 2027 has come, and the
   * question has no health words.
   */
  mayDraft: boolean;
};

/** What a draft was written from, all of it open to every participant. */
export type DraftSource = { type: "EVENT" | "NOTICE" | "SCHEDULE" | "FAQ"; title: string; text: string };
/** `answer` is null when nothing open to every participant answers the question. */
export type AnswerDraft = { answer: string | null; sources: DraftSource[] };

export type QuestionBoard = { questions: OperatorQuestion[]; faqs: Faq[] };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}`;

export function getQuestionBoard(eventId: string, signal?: AbortSignal): Promise<QuestionBoard> {
  return apiRequest<unknown>(`${base(eventId)}/questions`, { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.questions) || !Array.isArray(value.faqs)) unexpected();
    return { questions: value.questions.map(parseQuestion), faqs: value.faqs.map(parseFaq) };
  });
}

/** Answers or changes the answer. `faqQuestion` also puts it on 자주 묻는 질문 in those words. */
export function answerQuestion(
  eventId: string,
  questionId: string,
  answer: string,
  faqQuestion: string | null,
): Promise<{ question: OperatorQuestion; faq: Faq | null }> {
  return apiRequest<unknown>(`${base(eventId)}/questions/${questionId}/answer`, {
    method: "PUT",
    body: { answer, faq: faqQuestion === null ? null : { question: faqQuestion } },
  }).then((value) => {
    if (!isRecord(value)) unexpected();
    return { question: parseQuestion(value.question), faq: value.faq ? parseFaq(value.faq) : null };
  });
}

/** "AI로 답변 쓰기" (DEC-188). Nothing is saved: the operator reads it and presses 답변 등록. */
export function draftAnswer(eventId: string, questionId: string): Promise<AnswerDraft> {
  return apiRequest<unknown>(`${base(eventId)}/questions/${questionId}/answer-draft`, { method: "POST" }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.sources)) unexpected();
    return { answer: text(value.answer), sources: value.sources.map(parseSource) };
  });
}

export function addFaq(eventId: string, question: string, answer: string): Promise<Faq> {
  return apiRequest<unknown>(`${base(eventId)}/faqs`, { method: "POST", body: { question, answer } }).then(parseFaq);
}

export function saveFaq(eventId: string, faqId: string, question: string, answer: string): Promise<Faq> {
  return apiRequest<unknown>(`${base(eventId)}/faqs/${faqId}`, { method: "PUT", body: { question, answer } }).then(parseFaq);
}

export function deleteFaq(eventId: string, faqId: string): Promise<void> {
  return apiRequest<unknown>(`${base(eventId)}/faqs/${faqId}`, { method: "DELETE" }).then(() => undefined);
}

// ---- participant ----

export type MyQuestion = { questionId: string; body: string; answer: string | null; askedAt: string; answeredAt: string | null };
export type MyQuestions = { mine: MyQuestion[]; faqs: Faq[] };

export function getMyQuestions(signal?: AbortSignal, memberId?: string | null): Promise<MyQuestions> {
  return apiRequest<unknown>(`/api/v1/participant/questions${memberQuery(memberId)}`, { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.mine) || !Array.isArray(value.faqs)) unexpected();
    return { mine: value.mine.map(parseMine), faqs: value.faqs.map(parseFaq) };
  });
}

export function askQuestion(body: string, memberId?: string | null): Promise<MyQuestion> {
  return apiRequest<unknown>(`/api/v1/participant/questions${memberQuery(memberId)}`, { method: "POST", body: { body } }).then(
    parseMine,
  );
}

function parseQuestion(value: unknown): OperatorQuestion {
  if (!isRecord(value) || typeof value.questionId !== "string" || typeof value.body !== "string") unexpected();
  return {
    questionId: value.questionId,
    participantId: String(value.participantId ?? ""),
    name: typeof value.name === "string" ? value.name : "",
    cohort: text(value.cohort),
    body: value.body,
    answer: text(value.answer),
    askedAt: String(value.askedAt ?? ""),
    answeredAt: text(value.answeredAt),
    answeredByName: text(value.answeredByName),
    faqId: text(value.faqId),
    mayDraft: value.mayDraft === true,
  };
}

function parseSource(value: unknown): DraftSource {
  if (!isRecord(value) || typeof value.title !== "string") unexpected();
  const type = value.type === "NOTICE" || value.type === "SCHEDULE" || value.type === "FAQ" ? value.type : "EVENT";
  return { type, title: value.title, text: text(value.text) ?? "" };
}

function parseMine(value: unknown): MyQuestion {
  if (!isRecord(value) || typeof value.questionId !== "string" || typeof value.body !== "string") unexpected();
  return {
    questionId: value.questionId,
    body: value.body,
    answer: text(value.answer),
    askedAt: String(value.askedAt ?? ""),
    answeredAt: text(value.answeredAt),
  };
}

function parseFaq(value: unknown): Faq {
  if (!isRecord(value) || typeof value.faqId !== "string" || typeof value.question !== "string" || typeof value.answer !== "string") {
    unexpected();
  }
  return { faqId: value.faqId, question: value.question, answer: value.answer, updatedAt: String(value.updatedAt ?? "") };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
