import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 참가자 빠른 수정 (DEC-179, #1494, api.md "참가자 빠른 수정"). A line like "하늘이 내일 저녁에 온대" comes back as what it
 * would change, person by person; nothing is saved until the kept rows go back with `applyOneLine`.
 */

/** What a choice sends next. Built by the server and sent back as it is. */
export type OneLineNext = { text?: string | null; picks?: unknown[] | null; wants?: unknown[] | null };

export type OneLineQuestion = { text: string; choices: { label: string; next: OneLineNext }[] };

/** One stored change, either way. The screen never reads into it. */
export type OneLineChange = Record<string, unknown>;

export type OneLineRow = {
  kind: "ATTENDANCE" | "RIDE" | "ROOM";
  label: string;
  before: string;
  /** Null: stays as it is. */
  after: string | null;
  /** Why this row cannot be applied. */
  blocked: string | null;
  warning: string | null;
  changes: OneLineChange[];
};

export type OneLinePerson = {
  participantId: string;
  applicationId: string;
  name: string;
  cohort: string | null;
  group: string | null;
  /** They do not come: 신청 취소 instead of 고치기. */
  withdraw: boolean;
  /** With `withdraw`, what they leave besides. */
  note: string | null;
  rows: OneLineRow[];
};

export type OneLinePreview = { message: string | null; question: OneLineQuestion | null; people: OneLinePerson[] };

export type OneLineApplied = {
  /** Sent to `applyOneLine` to put everything back. */
  undo: OneLineChange[];
  /** The board was published before and now differs from what participants see. */
  ridesUnpublished: boolean;
  roomsUnpublished: boolean;
};

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/one-line`;

export function getOneLineAvailable(eventId: string, signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => isRecord(value) && value.available === true);
}

/** Calls the model, unless `body` is a choice about what was already read. */
export function previewOneLine(eventId: string, body: OneLineNext): Promise<OneLinePreview> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.people)) throw unexpected();
    return {
      message: text(value.message),
      question: readQuestion(value.question),
      people: value.people.map(readPerson),
    };
  });
}

export function applyOneLine(eventId: string, changes: OneLineChange[]): Promise<OneLineApplied> {
  return apiRequest<unknown>(`${base(eventId)}/apply`, { method: "POST", body: { changes } }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.undo)) throw unexpected();
    return {
      undo: value.undo.filter(isRecord),
      ridesUnpublished: value.ridesUnpublished === true,
      roomsUnpublished: value.roomsUnpublished === true,
    };
  });
}

function readQuestion(value: unknown): OneLineQuestion | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || typeof value.text !== "string" || !Array.isArray(value.choices)) throw unexpected();
  return {
    text: value.text,
    choices: value.choices.map((choice) => {
      if (!isRecord(choice) || typeof choice.label !== "string" || !isRecord(choice.next)) throw unexpected();
      return { label: choice.label, next: choice.next as OneLineNext };
    }),
  };
}

function readPerson(value: unknown): OneLinePerson {
  if (
    !isRecord(value) ||
    typeof value.participantId !== "string" ||
    typeof value.applicationId !== "string" ||
    typeof value.name !== "string" ||
    !Array.isArray(value.rows)
  ) {
    throw unexpected();
  }
  return {
    participantId: value.participantId,
    applicationId: value.applicationId,
    name: value.name,
    cohort: text(value.cohort),
    group: text(value.group),
    withdraw: value.withdraw === true,
    note: text(value.note),
    rows: value.rows.map(readRow),
  };
}

function readRow(value: unknown): OneLineRow {
  if (!isRecord(value) || typeof value.label !== "string" || typeof value.before !== "string") throw unexpected();
  const kind = value.kind;
  if (kind !== "ATTENDANCE" && kind !== "RIDE" && kind !== "ROOM") throw unexpected();
  return {
    kind,
    label: value.label,
    before: value.before,
    after: text(value.after),
    blocked: text(value.blocked),
    warning: text(value.warning),
    changes: Array.isArray(value.changes) ? value.changes.filter(isRecord) : [],
  };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
