import { checkInCandidates } from "./participantStore";

/** 질문 (DEC-157), shaped like QuestionService: questions newest first, 자주 묻는 질문 in the order made. */
export type MockQuestion = {
  questionId: string;
  eventId: string;
  participantId: string;
  body: string;
  answer: string | null;
  askedAt: string;
  answeredAt: string | null;
  answeredByName: string | null;
  faqId: string | null;
};
export type MockFaq = { faqId: string; eventId: string; question: string; answer: string; updatedAt: string };

/** The server keeps questions with these words away from the AI (DEC-188). */
const HEALTH = ["알레르기", "복용", "약을", "질병", "지병", "임신", "장애", "수술", "병원"];

let questions: MockQuestion[] = [];
let faqs: MockFaq[] = [];

export function resetQuestionStore(): void {
  questions = [];
  faqs = [];
}

export function questionsOf(eventId: string, participantId?: string): MockQuestion[] {
  return questions
    .filter((row) => row.eventId === eventId && (!participantId || row.participantId === participantId))
    .sort((a, b) => (a.askedAt < b.askedAt ? 1 : a.askedAt > b.askedAt ? -1 : 0));
}

function faqView(row: MockFaq): Omit<MockFaq, "eventId"> {
  return { faqId: row.faqId, question: row.question, answer: row.answer, updatedAt: row.updatedAt };
}

export function faqsOf(eventId: string): Omit<MockFaq, "eventId">[] {
  return faqs.filter((row) => row.eventId === eventId).map(faqView);
}

/** The operator view of a question: who asked, from the roster. */
export function operatorQuestion(row: MockQuestion) {
  const person = checkInCandidates(row.eventId).find((candidate) => candidate.participantId === row.participantId);
  return {
    questionId: row.questionId,
    participantId: row.participantId,
    name: person?.name ?? "",
    cohort: person?.cohort ?? null,
    body: row.body,
    answer: row.answer,
    askedAt: row.askedAt,
    answeredAt: row.answeredAt,
    answeredByName: row.answeredByName,
    faqId: row.faqId,
    mayDraft: !HEALTH.some((word) => row.body.includes(word)),
  };
}

export function mine(row: MockQuestion) {
  return { questionId: row.questionId, body: row.body, answer: row.answer, askedAt: row.askedAt, answeredAt: row.answeredAt };
}

export function addQuestion(eventId: string, participantId: string, body: string, at = new Date().toISOString()): MockQuestion {
  const row: MockQuestion = {
    questionId: crypto.randomUUID(),
    eventId,
    participantId,
    body,
    answer: null,
    askedAt: at,
    answeredAt: null,
    answeredByName: null,
    faqId: null,
  };
  questions.push(row);
  return row;
}

export function findQuestion(eventId: string, questionId: string): MockQuestion | undefined {
  return questions.find((row) => row.eventId === eventId && row.questionId === questionId);
}

export function putFaq(eventId: string, faqId: string | null, question: string, answer: string): Omit<MockFaq, "eventId"> {
  const now = new Date().toISOString();
  const existing = faqId ? faqs.find((row) => row.eventId === eventId && row.faqId === faqId) : undefined;
  if (existing) {
    existing.question = question;
    existing.answer = answer;
    existing.updatedAt = now;
    return faqView(existing);
  }
  const row: MockFaq = { faqId: crypto.randomUUID(), eventId, question, answer, updatedAt: now };
  faqs.push(row);
  return faqView(row);
}

export function hasFaq(eventId: string, faqId: string): boolean {
  return faqs.some((row) => row.eventId === eventId && row.faqId === faqId);
}

export function removeFaq(eventId: string, faqId: string): boolean {
  const before = faqs.length;
  faqs = faqs.filter((row) => !(row.eventId === eventId && row.faqId === faqId));
  for (const row of questions) if (row.eventId === eventId && row.faqId === faqId) row.faqId = null;
  return faqs.length < before;
}
