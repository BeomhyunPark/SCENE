import { apiDownload, apiRequest, type ApiFile } from "./client";
import type { AnswerItem } from "./applications";
import type { FormField } from "./forms";

/**
 * Post-event survey (DEC-116, api.md "설문"). Questions have the registration form's field shape, so
 * the form's question editor and answer inputs are reused. The operator's results carry no names.
 */
export type SurveyStatus = "DRAFT" | "OPEN" | "CLOSED";

export type Survey = {
  status: SurveyStatus;
  /** Participants can answer now: stored OPEN and the event ENDED. */
  open: boolean;
  questions: FormField[];
  version: number;
  openedAt: string | null;
  closedAt: string | null;
  updatedAt: string | null;
  updatedByDisplayName: string | null;
  responseCount: number;
  participantCount: number;
  /** A response exists: the form's question lock applies. */
  locked: boolean;
};

export type SurveyQuestionInput = {
  fieldId?: string;
  label: string;
  answerType: FormField["answerType"];
  required: boolean;
  description: string | null;
  config: unknown;
  showWhen: FormField["showWhen"];
};

export type SurveyQuestionResult = {
  fieldId: string;
  label: string;
  answerType: FormField["answerType"];
  answered: number;
  options: { optionId: string; label: string; count: number }[] | null;
  yes: number | null;
  no: number | null;
  texts: string[];
};

export type SurveyResults = {
  responseCount: number;
  participantCount: number;
  questions: SurveyQuestionResult[];
};

export type ParticipantSurvey = {
  open: boolean;
  questions: FormField[];
  response: {
    answers: { fieldId: string; value: Record<string, unknown> }[];
    submittedAt: string;
    updatedAt: string;
  } | null;
};

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/survey`;

export function getSurvey(eventId: string, signal?: AbortSignal): Promise<Survey> {
  return apiRequest<Survey>(base(eventId), { signal });
}

export function saveSurveyQuestions(
  eventId: string,
  input: { questions: SurveyQuestionInput[]; expectedVersion: number },
): Promise<Survey> {
  return apiRequest<Survey>(`${base(eventId)}/questions`, { method: "PUT", body: input });
}

export function openSurvey(eventId: string): Promise<Survey> {
  return apiRequest<Survey>(`${base(eventId)}/open`, { method: "POST" });
}

export function closeSurvey(eventId: string): Promise<Survey> {
  return apiRequest<Survey>(`${base(eventId)}/close`, { method: "POST" });
}

export function getSurveyResults(eventId: string, signal?: AbortSignal): Promise<SurveyResults> {
  return apiRequest<SurveyResults>(`${base(eventId)}/results`, { signal });
}

/** Answers as a password-protected .xlsx (#1406). */
export function exportSurvey(eventId: string, lock: { purpose: string; password: string }): Promise<ApiFile> {
  return apiDownload(`${base(eventId)}/export`, { method: "POST", body: lock });
}

export function getParticipantSurvey(signal?: AbortSignal): Promise<ParticipantSurvey> {
  return apiRequest<ParticipantSurvey>("/api/v1/participant/survey", { signal });
}

export function respondSurvey(answers: AnswerItem[]): Promise<ParticipantSurvey> {
  return apiRequest<ParticipantSurvey>("/api/v1/participant/survey/response", {
    method: "PUT",
    body: { answers },
  });
}

/** The editable part of a stored question, for a full-list save. */
export function toQuestionInput(field: FormField): SurveyQuestionInput {
  return {
    fieldId: field.fieldId,
    label: field.label,
    answerType: field.answerType,
    required: field.required,
    description: field.description,
    config: field.config,
    showWhen: field.showWhen,
  };
}
