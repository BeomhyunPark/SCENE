import { apiRequest } from "./client";
import { ApiError } from "./errors";

/** Filter chips of the event history (DEC-094 §6). */
export type HistoryCategory = "CHECKIN" | "GROUP" | "ROOM" | "PUBLICATION" | "APPLICATION";

/**
 * One line of `GET …/events/{eventId}/history` (I7 #280, DEC-094): who, when, what. Names and titles
 * only; a kind the screen does not know still shows who and when.
 */
export type HistoryEntry = {
  entryId: string;
  kind: string;
  category: HistoryCategory;
  occurredAt: string;
  actor: { type: "OPERATOR" | "PARTICIPANT"; name: string | null };
  participant: { participantId: string; applicationId: string | null; name: string | null } | null;
  from: string | null;
  to: string | null;
  notice: { noticeId: string; title: string | null } | null;
  changedFields: string[];
  /**
   * `APPLICATION_REVISED` for a reader who may read applicants (#1279): each changed question with its
   * answer before and after as text. "" is no answer; both null when the answer is withheld (a phone).
   */
  changes: HistoryChange[];
};

export type HistoryChange = { label: string; from: string | null; to: string | null };

export type HistoryPage = { items: HistoryEntry[]; nextCursor: string | null };

const CATEGORIES: readonly HistoryCategory[] = ["CHECKIN", "GROUP", "ROOM", "PUBLICATION", "APPLICATION"];

export function listHistory(
  eventId: string,
  category: HistoryCategory | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<HistoryPage> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/history`, {
    query: { category: category ?? undefined, cursor: cursor ?? undefined, limit: 50 },
    signal,
  }).then(parseHistoryPage);
}

export function parseHistoryPage(value: unknown): HistoryPage {
  if (!isRecord(value) || !Array.isArray(value.items)) throw unexpected();
  const items = value.items.map((item): HistoryEntry => {
    if (
      !isRecord(item) ||
      typeof item.entryId !== "string" ||
      typeof item.kind !== "string" ||
      typeof item.occurredAt !== "string" ||
      !CATEGORIES.includes(item.category as HistoryCategory)
    ) {
      throw unexpected();
    }
    const actor = isRecord(item.actor) ? item.actor : {};
    const participant = isRecord(item.participant) ? item.participant : null;
    const notice = isRecord(item.notice) ? item.notice : null;
    return {
      entryId: item.entryId,
      kind: item.kind,
      category: item.category as HistoryCategory,
      occurredAt: item.occurredAt,
      actor: { type: actor.type === "PARTICIPANT" ? "PARTICIPANT" : "OPERATOR", name: text(actor.name) },
      participant:
        participant && typeof participant.participantId === "string"
          ? { participantId: participant.participantId, applicationId: text(participant.applicationId), name: text(participant.name) }
          : null,
      from: text(item.from),
      to: text(item.to),
      notice: notice && typeof notice.noticeId === "string" ? { noticeId: notice.noticeId, title: text(notice.title) } : null,
      changedFields: Array.isArray(item.changedFields) ? item.changedFields.filter((label): label is string => typeof label === "string") : [],
      changes: Array.isArray(item.changes)
        ? item.changes.filter(isRecord).flatMap((change) =>
            typeof change.label === "string" ? [{ label: change.label, from: text(change.from), to: text(change.to) }] : [],
          )
        : [],
    };
  });
  return { items, nextCursor: typeof value.nextCursor === "string" ? value.nextCursor : null };
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
