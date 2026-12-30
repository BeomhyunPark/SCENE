import type { AnswerType } from "./forms";
import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { PasteImage } from "./schedulePaste";

/**
 * 쓰던 구글 폼 옮기기 (DEC-175, api.md "쓰던 신청서 옮기기"). Reading saves nothing: the screen shows the
 * questions, and 확인 makes them through the ordinary question calls. The server has checked every
 * question against what a form holds.
 */
export const IMPORT_TEXT_MAX = 10_000;

/** What an imported question is to the app: one the form asks anyway, or part of the setup. */
const USES = ["NAME", "PHONE", "COHORT", "GENDER", "UNIT", "ATTENDANCE", "LODGING", "TRANSPORT", "CONSENT"] as const;
export type ImportUse = (typeof USES)[number];
export type ImportTransport = "GROUP_BUS" | "CAR" | "PUBLIC_TRANSIT";
const TYPES = ["SHORT_TEXT", "LONG_TEXT", "SINGLE_CHOICE", "MULTI_CHOICE", "DROPDOWN", "DATE", "NUMBER", "YES_NO", "PHONE", "CONSENT"] as const;

/** One question the AI read from the operator's old form. */
export type ImportedQuestion = {
  number: number;
  label: string;
  description: string;
  type: Exclude<AnswerType, "DATE_RANGE"> | "PHONE" | "CONSENT";
  required: boolean;
  options: string[];
  allowOther: boolean;
  use: ImportUse | null;
  transport: ImportTransport[];
  /** Asked only after one of these answers to the earlier question; 예 or 아니요 for a yes/no. */
  when: { question: number; answers: string[] } | null;
};

export type ImportedForm = { notice: string; questions: ImportedQuestion[] };

export function getFormImportAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/form-import", { signal }).then(
    (value) => typeof value === "object" && value !== null && (value as { available?: unknown }).available === true,
  );
}

export function readOldForm(eventId: string, text: string, images: PasteImage[]): Promise<ImportedForm> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/form-import`, { method: "POST", body: { text, images } }).then(parseForm);
}

export function parseForm(value: unknown): ImportedForm {
  const form = value as { notice?: unknown; questions?: unknown } | null;
  if (!Array.isArray(form?.questions)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return { notice: typeof form.notice === "string" ? form.notice : "", questions: form.questions.map(parseQuestion) };
}

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function parseQuestion(value: unknown): ImportedQuestion {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const when = (typeof raw.when === "object" ? raw.when : null) as { question?: unknown; answers?: unknown } | null;
  if (typeof raw.number !== "number" || typeof raw.label !== "string" || raw.label === "") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return {
    number: raw.number,
    label: raw.label,
    description: typeof raw.description === "string" ? raw.description : "",
    type: TYPES.find((type) => type === raw.type) ?? "SHORT_TEXT",
    required: raw.required === true,
    options: strings(raw.options),
    allowOther: raw.allowOther === true,
    use: USES.find((use) => use === raw.use) ?? null,
    transport: strings(raw.transport) as ImportTransport[],
    when: typeof when?.question === "number" ? { question: when.question, answers: strings(when.answers) } : null,
  };
}
