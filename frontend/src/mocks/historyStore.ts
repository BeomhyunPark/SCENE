import type { HistoryCategory } from "../api/history";
import { checkInHistoryOf } from "./checkInStore";
import { localEvent, localUsers } from "./fixtures/seed";
import { submittedApplicationIdOf } from "./participantStore";

/**
 * 기록 mock (I7 #280, DEC-094), shaped like `GET …/history`. Check-in and cancel lines come from the
 * check-in mock as they happen; the seed event also carries a fixed demo of the other kinds so the
 * screen shows every line shape. Nothing else writes here.
 */
type Line = {
  entryId: string;
  kind: string;
  category: HistoryCategory;
  occurredAt: string;
  actor: { type: "OPERATOR" | "PARTICIPANT"; name: string | null };
  participant: { participantId: string; applicationId: string | null; name: string } | null;
  from: string | null;
  to: string | null;
  notice: { noticeId: string; title: string | null } | null;
  changedFields: string[];
  changes?: { label: string; from: string | null; to: string | null }[];
};

const OWNER = localUsers[0].displayName;
const MANAGER = localUsers[1].displayName;

function person(index: number, name: string): Line["participant"] {
  return { participantId: `00000000-0000-4000-8000-0000000004${String(index).padStart(2, "0")}`, applicationId: null, name };
}

/** Fixed demo for the seed event, minutes before the first read. */
function demo(now: number): Line[] {
  const rows: Omit<Line, "entryId" | "occurredAt">[] = [
    { kind: "GROUP_MOVED", category: "GROUP", actor: { type: "OPERATOR", name: MANAGER }, participant: person(2, "박서준"), from: "1조", to: "3조", notice: null, changedFields: [] },
    { kind: "SCHEDULE_PUBLISHED", category: "PUBLICATION", actor: { type: "OPERATOR", name: OWNER }, participant: null, from: null, to: null, notice: null, changedFields: [] },
    { kind: "APPLICATION_REVISED", category: "APPLICATION", actor: { type: "PARTICIPANT", name: "이수아" }, participant: person(3, "이수아"), from: null, to: null, notice: null, changedFields: ["이동 수단", "식사"], changes: [{ label: "이동 수단", from: "교회 버스", to: "자차" }, { label: "식사", from: "", to: "금 저녁, 토 아침" }] },
    { kind: "ROOM_MOVED", category: "ROOM", actor: { type: "OPERATOR", name: MANAGER }, participant: person(6, "최예린"), from: "201호", to: "203호", notice: null, changedFields: [] },
    { kind: "NOTICE_PUBLISHED", category: "PUBLICATION", actor: { type: "OPERATOR", name: OWNER }, participant: null, from: null, to: null, notice: { noticeId: "00000000-0000-4000-8000-000000000701", title: "첫날 버스 시간 안내" }, changedFields: [] },
    { kind: "GROUP_LEADER_SET", category: "GROUP", actor: { type: "OPERATOR", name: MANAGER }, participant: person(0, "김하늘"), from: null, to: "1조", notice: null, changedFields: [] },
    { kind: "APPLICATION_REVISED", category: "APPLICATION", actor: { type: "OPERATOR", name: OWNER }, participant: person(7, "한지우"), from: null, to: null, notice: null, changedFields: ["숙박"], changes: [{ label: "숙박", from: "2박", to: "1박" }] },
    { kind: "GROUPS_PUBLISHED", category: "PUBLICATION", actor: { type: "OPERATOR", name: OWNER }, participant: null, from: null, to: null, notice: null, changedFields: [] },
    { kind: "APPLICATION_WITHDRAWN", category: "APPLICATION", actor: { type: "OPERATOR", name: OWNER }, participant: person(5, "정민호"), from: null, to: null, notice: null, changedFields: [] },
    { kind: "GROUP_MOVED", category: "GROUP", actor: { type: "OPERATOR", name: MANAGER }, participant: person(1, "김하람"), from: null, to: "2조", notice: null, changedFields: [] },
    { kind: "PARTICIPANT_ADDED", category: "APPLICATION", actor: { type: "OPERATOR", name: MANAGER }, participant: person(4, "이수아"), from: null, to: null, notice: null, changedFields: [] },
  ];
  return rows.map((row, index) => ({
    ...row,
    entryId: `00000000-0000-4000-a000-${String(index).padStart(12, "0")}`,
    occurredAt: new Date(now - (index + 1) * 17 * 60_000).toISOString(),
  }));
}

let seeded: { at: number; lines: Line[] } | null = null;

export function resetHistoryStore(): void {
  seeded = null;
}

function linesOf(eventId: string): Line[] {
  const checkIns: Line[] = checkInHistoryOf(eventId).map((log) => ({
    entryId: log.id,
    kind: log.action === "CHECKED_IN" ? "CHECKED_IN" : "CHECKIN_CANCELLED",
    category: "CHECKIN",
    occurredAt: log.at,
    actor: { type: "OPERATOR", name: localUsers.find((user) => user.userId === log.actorId)?.displayName ?? null },
    participant: { participantId: log.participantId, applicationId: submittedApplicationIdOf(eventId, log.participantId), name: log.name },
    from: null,
    to: null,
    notice: null,
    changedFields: [],
  }));
  let fixed: Line[] = [];
  if (eventId === localEvent.eventId) {
    seeded ??= { at: Date.now(), lines: demo(Date.now()) };
    fixed = seeded.lines;
  }
  return [...checkIns, ...fixed].sort((a, b) =>
    a.occurredAt === b.occurredAt ? b.entryId.localeCompare(a.entryId) : b.occurredAt.localeCompare(a.occurredAt),
  );
}

/** One page newest first; the cursor is the last line's id (the mock list is small and stable). */
export function historyPage(eventId: string, category: HistoryCategory | null, cursor: string | null, limit: number) {
  const all = linesOf(eventId).filter((line) => category === null || line.category === category);
  const start = cursor === null ? 0 : all.findIndex((line) => line.entryId === cursor) + 1;
  const items = all.slice(start, start + limit);
  const more = start + limit < all.length;
  return { items, nextCursor: more ? items[items.length - 1].entryId : null };
}
