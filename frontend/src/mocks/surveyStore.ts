import { localUsers } from "./fixtures/seed";
import { requireEventRead } from "./formStore";
import { eventById } from "./operatorStore";
import { bumpFeed } from "./participantFeedStore";
import { notifyParticipants } from "./participantNotificationStore";
import { checkInCandidates } from "./participantStore";
import { permissionsFor } from "./taskStore";

/**
 * Shaped like SurveyService and ParticipantSurveyService (DEC-116). Answers are checked only for
 * required questions; the server runs the form's full evaluator.
 */
type Question = {
  fieldId: string;
  kind: "CUSTOM";
  systemKey: null;
  label: string;
  position: number;
  answerType: string;
  required: boolean;
  description: string | null;
  config: Record<string, unknown>;
  showWhen: unknown;
  hidden: false;
  presetKey: null;
  presetActive: null;
};

type Stored = {
  status: "DRAFT" | "OPEN" | "CLOSED";
  questions: Question[];
  version: number;
  openedAt: string | null;
  closedAt: string | null;
  notified: boolean;
  updatedAt: string;
  updatedBy: string;
  responses: Map<string, { answers: { fieldId: string; value: Record<string, unknown> }[]; submittedAt: string; updatedAt: string }>;
};

export type SurveyFailure = { status: number; code: string; version?: number };

const stored = new Map<string, Stored>();

export function resetSurveyStore(): void {
  stored.clear();
}

function question(eventId: string, key: string, label: string, position: number, answerType: string, required: boolean, config: Record<string, unknown>): Question {
  return {
    fieldId: `00000000-0000-4000-9000-${(eventId.replace(/-/g, "").slice(0, 8) + key).padEnd(12, "0").slice(0, 12)}`,
    kind: "CUSTOM",
    systemKey: null,
    label,
    position,
    answerType,
    required,
    description: null,
    config,
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
  };
}

function defaults(eventId: string): Question[] {
  const options = [1, 2, 3, 4, 5].map((n) => ({ optionId: `opt_score${n}`, label: String(n), group: null, hidden: false, showWhen: null }));
  return [
    question(eventId, "0001", "전체 만족도", 0, "SINGLE_CHOICE", true, { options, allowOther: false, display: "BUTTONS" }),
    question(eventId, "0002", "좋았던 프로그램", 1, "LONG_TEXT", false, { maxLength: 1000, placeholder: null }),
    question(eventId, "0003", "아쉬운 점", 2, "LONG_TEXT", false, { maxLength: 1000, placeholder: null }),
    question(eventId, "0004", "다음에도 참여하고 싶으신가요?", 3, "YES_NO", true, { style: "YES_NO", yesLabel: null, noLabel: null }),
  ];
}

function view(eventId: string) {
  const row = stored.get(eventId);
  const event = eventById(eventId);
  const participantCount = checkInCandidates(eventId).length;
  if (!row) {
    return {
      status: "DRAFT",
      open: false,
      questions: defaults(eventId),
      version: 0,
      openedAt: null,
      closedAt: null,
      updatedAt: null,
      updatedByDisplayName: null,
      responseCount: 0,
      participantCount,
      locked: false,
    };
  }
  return {
    status: row.status,
    open: row.status === "OPEN" && event?.lifecycleStatus === "ENDED",
    questions: row.questions,
    version: row.version,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    updatedAt: row.updatedAt,
    updatedByDisplayName: localUsers.find((user) => user.userId === row.updatedBy)?.displayName ?? null,
    responseCount: row.responses.size,
    participantCount,
    locked: row.responses.size > 0,
  };
}

function writeGate(eventId: string, actorId: string): SurveyFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (!perms.effective.includes("EVENT_UPDATE")) return { status: 403, code: "FORBIDDEN" };
  return null;
}

function ensure(eventId: string, actorId: string): Stored {
  let row = stored.get(eventId);
  if (!row) {
    row = {
      status: "DRAFT",
      questions: defaults(eventId),
      version: 1,
      openedAt: null,
      closedAt: null,
      notified: false,
      updatedAt: new Date().toISOString(),
      updatedBy: actorId,
      responses: new Map(),
    };
    stored.set(eventId, row);
  }
  return row;
}

export function readSurvey(eventId: string, actorId: string) {
  const gate = requireEventRead(eventId, actorId);
  if (gate) return gate;
  return view(eventId);
}

export function writeSurveyQuestions(eventId: string, actorId: string, input: unknown) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const list = Array.isArray(record.questions) ? (record.questions as Record<string, unknown>[]) : null;
  if (!list || list.length === 0 || list.length > 20) return { status: 400, code: "VALIDATION_FAILED" };
  const expected = record.expectedVersion;
  if (typeof expected !== "number") return { status: 400, code: "VALIDATION_FAILED" };
  if (eventById(eventId)?.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  const current = stored.get(eventId)?.version ?? 0;
  if (current !== expected) return { status: 409, code: "CONCURRENT_MODIFICATION", version: current };
  const row = ensure(eventId, actorId);
  row.questions = list.map((item, position) => {
    const options = Array.isArray((item.config as Record<string, unknown> | undefined)?.options)
      ? ((item.config as Record<string, unknown>).options as Record<string, unknown>[]).map((option, index) => ({
          group: null,
          hidden: false,
          showWhen: null,
          ...option,
          optionId: typeof option.optionId === "string" ? option.optionId : `opt_new${position}${index}`,
        }))
      : undefined;
    return {
      fieldId: typeof item.fieldId === "string" ? item.fieldId : crypto.randomUUID(),
      kind: "CUSTOM",
      systemKey: null,
      label: String(item.label ?? ""),
      position,
      answerType: String(item.answerType),
      required: Boolean(item.required),
      description: (item.description as string | null) ?? null,
      config: { ...((item.config as Record<string, unknown>) ?? {}), ...(options ? { options } : {}) },
      showWhen: item.showWhen ?? null,
      hidden: false,
      presetKey: null,
      presetActive: null,
    };
  });
  if (expected > 0) row.version += 1;
  row.updatedAt = new Date().toISOString();
  row.updatedBy = actorId;
  return view(eventId);
}

export function setSurveyStatus(eventId: string, actorId: string, action: "open" | "close") {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  const status = eventById(eventId)?.lifecycleStatus;
  if (status === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  if (action === "open" && status !== "ENDED") return { status: 409, code: "INVALID_STATE_TRANSITION" };
  const row = ensure(eventId, actorId);
  const next = action === "open" ? "OPEN" : "CLOSED";
  if (action === "close" && row.status !== "OPEN") return view(eventId);
  if (row.status === next) return view(eventId);
  row.status = next;
  row.version += 1;
  const now = new Date().toISOString();
  if (next === "OPEN") row.openedAt = now;
  else row.closedAt = now;
  bumpFeed(eventId, "home");
  if (next === "OPEN" && !row.notified) {
    row.notified = true;
    notifyParticipants(
      eventId,
      checkInCandidates(eventId).map((person) => person.participantId),
      { kind: "SURVEY_OPENED", target: { type: "SURVEY", id: eventId }, title: "설문이 열렸어요", body: null },
    );
  }
  return view(eventId);
}

/** Test and mock-click seam: answers already in. */
export function addSurveyResponse(eventId: string, participantId: string, answers: { fieldId: string; value: Record<string, unknown> }[]): void {
  const row = stored.get(eventId);
  if (!row) return;
  const now = new Date().toISOString();
  row.responses.set(participantId, { answers, submittedAt: now, updatedAt: now });
}

export function surveyResults(eventId: string, actorId: string) {
  const gate = requireEventRead(eventId, actorId);
  if (gate) return gate;
  const row = stored.get(eventId);
  const questions = row?.questions ?? defaults(eventId);
  const responses = row ? [...row.responses.values()] : [];
  return {
    responseCount: responses.length,
    participantCount: checkInCandidates(eventId).length,
    questions: questions.map((item) => {
      const values = responses.map((response) => response.answers.find((answer) => answer.fieldId === item.fieldId)?.value).filter(Boolean) as Record<string, unknown>[];
      const options = Array.isArray(item.config.options) ? (item.config.options as { optionId: string; label: string }[]) : null;
      const yesNo = item.answerType === "YES_NO";
      return {
        fieldId: item.fieldId,
        label: item.label,
        answerType: item.answerType,
        answered: values.length,
        options: options
          ? options.map((option) => ({
              optionId: option.optionId,
              label: option.label,
              count: values.filter((value) => value.optionId === option.optionId || (Array.isArray(value.optionIds) && value.optionIds.includes(option.optionId))).length,
            }))
          : null,
        yes: yesNo ? values.filter((value) => value.value === true).length : null,
        no: yesNo ? values.filter((value) => value.value === false).length : null,
        texts: values.filter((value) => typeof value.text === "string").map((value) => String(value.text)),
      };
    }),
  };
}

export function participantSurvey(eventId: string, participantId: string) {
  const row = stored.get(eventId);
  const status = eventById(eventId)?.lifecycleStatus;
  if (!row || row.status === "DRAFT" || (status !== "ENDED" && status !== "ARCHIVED")) return null;
  return {
    open: row.status === "OPEN" && status === "ENDED",
    questions: row.questions,
    response: row.responses.get(participantId) ?? null,
  };
}

export function respondToSurvey(eventId: string, participantId: string, input: unknown): SurveyFailure | ReturnType<typeof participantSurvey> {
  const current = participantSurvey(eventId, participantId);
  if (!current) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (!current.open) return { status: 409, code: "SURVEY_CLOSED" };
  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const answers = Array.isArray(record.answers) ? (record.answers as { fieldId: string; value?: Record<string, unknown>; text?: string }[]) : [];
  const normalized = answers.map((answer) => ({ fieldId: answer.fieldId, value: answer.value ?? { text: answer.text ?? "" } }));
  for (const item of current.questions) {
    if (item.required && !normalized.some((answer) => answer.fieldId === item.fieldId)) return { status: 400, code: "APPLICATION_VALIDATION_FAILED" };
  }
  const row = stored.get(eventId)!;
  const before = row.responses.get(participantId);
  const now = new Date().toISOString();
  row.responses.set(participantId, { answers: normalized, submittedAt: before?.submittedAt ?? now, updatedAt: now });
  return participantSurvey(eventId, participantId);
}
