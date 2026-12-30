import type { OneLineChange, OneLinePerson, OneLinePreview, OneLineRow } from "../api/oneLine";
import type { FormField } from "../api/forms";
import { attendedSlotIds, attendanceMode, eventMeeting, formSlots, type MockSlot } from "./attendedSlots";
import { eventFormDetail } from "./formStore";
import { localUsers } from "./fixtures/seed";
import { roomBoardPeople, workingGroupOf } from "./groupStore";
import { permissionsFor } from "./taskStore";
import { eventById } from "./operatorStore";
import { operatorReviseApplication, submittedApplication, submittedApplicationIdOf } from "./participantStore";
import { assignRides, readRideBoard } from "./rideBoardStore";
import { assignRooms, readRoomBoard, roomPublications } from "./roomBoardStore";

/**
 * Shaped like OneLineReader, OneLinePlanner and OneLineApplier (DEC-179), so the card can be seen and clicked.
 * The mock calls no AI: it looks for roster names, "못 온", a vehicle or room name and 아침·점심·저녁 with
 * 오늘·내일·모레 in the line, on a RANGE form. The backend tests are the source of truth.
 */
type Failure = { status: number; code: string; reason?: string };
type Person = Omit<ReturnType<typeof roomBoardPeople>[number], "applicationId"> & { applicationId: string };
type Pick = { word: string; participantId: string };
type Leg = "OUTBOUND" | "RETURN";

const LEGS: { leg: Leg; label: string }[] = [
  { leg: "OUTBOUND", label: "갈 때 차량" },
  { leg: "RETURN", label: "올 때 차량" },
];
const NONE = "미배정";
const WEEKDAYS = "일월화수목금토";

const told = (message: string): OneLinePreview => ({ message, question: null, people: [] });
const failed = (value: object): value is Failure => "status" in value && "code" in value;

function applicants(eventId: string): Person[] {
  return roomBoardPeople(eventId).flatMap((person) => {
    const applicationId = person.submitted ? (person.applicationId ?? submittedApplicationIdOf(eventId, person.participantId)) : null;
    return applicationId ? [{ ...person, applicationId }] : [];
  });
}

export function oneLineAvailable(eventId: string, actorId: string): boolean {
  const status = eventById(eventId)?.lifecycleStatus;
  const permissions = permissionsFor(eventId, actorId, actorId);
  return (
    (status === "DRAFT" || status === "ACTIVE") &&
    !("status" in permissions) &&
    permissions.effective.includes("PARTICIPANT_WRITE") &&
    applicants(eventId).length > 0
  );
}

export function previewLine(eventId: string, actorId: string, text: string, picks: Pick[]): OneLinePreview {
  const people = applicants(eventId);
  const words = new Set(people.flatMap(({ name }) => (text.includes(name) ? [name] : name.length > 2 && text.includes(name.slice(1)) ? [name.slice(1)] : [])));
  if (words.size === 0) return told("명단에서 이름을 찾지 못했어요.");
  const named: Person[] = [];
  for (const word of words) {
    const found = people.filter(({ name }) => name === word || name.slice(1) === word);
    const chosen = found.length === 1 ? found[0] : found.find(({ participantId }) => picks.some((pick) => pick.word === word && pick.participantId === participantId));
    if (!chosen) {
      return {
        message: null,
        question: {
          text: words.size === 1 ? "누구인가요?" : `${word}, 누구인가요?`,
          choices: found.map((person) => ({
            label: [person.cohort, person.name].filter(Boolean).join(" ") + (groupOf(eventId, person) ? ` · ${groupOf(eventId, person)}` : ""),
            next: { text, picks: [...picks, { word, participantId: person.participantId }] },
          })),
        },
        people: [],
      };
    }
    named.push(chosen);
  }
  const out = named.map((person) => change(eventId, actorId, person, text));
  return out.some((person) => person.rows.some((row) => row.after !== null)) ? { message: null, question: null, people: out } : told("무엇을 고칠지 알 수 없어요. 다시 적어 주세요.");
}

function groupOf(eventId: string, person: Person): string | null {
  return workingGroupOf(eventId, person.participantId)?.name ?? null;
}

function change(eventId: string, actorId: string, person: Person, text: string): OneLinePerson {
  const id = person.participantId;
  const attendance = attendanceOf(eventId, person);
  const boards = LEGS.map(({ leg, label }) => ({ leg, label, board: rideBoard(eventId, actorId, leg) }));
  const roomBoard = readRoomBoard(eventId, actorId);
  const rooms = failed(roomBoard) ? [] : roomBoard.rooms;
  const roomId = failed(roomBoard) ? null : (roomBoard.participants.find((item) => item.participantId === id)?.roomId ?? null);
  const riding = boards.map(({ board }) => {
    const rideId = board?.participants.find((item) => item.participantId === id)?.rideId ?? null;
    return board?.rides.find((ride) => ride.rideId === rideId) ?? null;
  });
  const room = rooms.find((item) => item.roomId === roomId) ?? null;
  const base = {
    participantId: id,
    applicationId: person.applicationId,
    name: person.name,
    cohort: person.cohort,
    group: groupOf(eventId, person),
  };
  if (/(못|안) ?(온|와|가)/.test(text)) {
    const leaves = [base.group, ...riding.map((ride) => ride?.name), room?.name].filter((name, at, all) => name && all.indexOf(name) === at);
    return {
      ...base,
      withdraw: true,
      note: leaves.length > 0 ? `${leaves.join(", ")}에서도 빠져요.` : null,
      rows: [row("ATTENDANCE", "신청", attendance.now, "취소", [])],
    };
  }
  const rows: OneLineRow[] = [];
  const later = attendance.from(text);
  if (later) rows.push(row("ATTENDANCE", "참석", attendance.now, later.label === attendance.now ? null : later.label, later.changes));
  boards.forEach(({ leg, label, board }, at) => {
    const from = riding[at];
    // Only the way there follows a line without "올 때", and only a later arrival empties it.
    const written = board?.rides.find((ride) => text.includes(ride.name));
    const to = written && (leg === "RETURN") === text.includes("올 때") ? written : later && leg === "OUTBOUND" ? null : from;
    if (!from && !to) return;
    const moved = from?.rideId !== to?.rideId;
    rows.push(
      row("RIDE", label, from?.name ?? NONE, moved ? (to?.name ?? NONE) : null, [{ type: "RIDE", participantId: id, leg, kind: "VEHICLE", from: from?.rideId ?? null, to: to?.rideId ?? null }], moved ? full(to) : null),
    );
  });
  const written = rooms.find((item) => text.includes(item.name) || text.includes(item.name.split(" ").at(-1)!)) ?? room;
  if (room || written) {
    const moved = room?.roomId !== written?.roomId;
    rows.push(row("ROOM", "방", room?.name ?? NONE, moved ? written!.name : null, [{ type: "ROOM", participantId: id, from: roomId, to: written?.roomId ?? null }], moved ? full(written) : null));
  }
  return { ...base, withdraw: false, note: null, rows };
}

function row(kind: OneLineRow["kind"], label: string, before: string, after: string | null, changes: OneLineChange[], blocked: string | null = null): OneLineRow {
  return { kind, label, before, after, blocked, warning: null, changes: after === null || blocked ? [] : changes };
}

function full(place: { capacity: number | null; memberCount: number } | null): string | null {
  return place?.capacity != null && place.memberCount >= place.capacity ? `정원 ${place.capacity}명이 다 찼어요.` : null;
}

function rideBoard(eventId: string, actorId: string, leg: Leg) {
  const board = readRideBoard(eventId, actorId, new URL(`http://mock/?leg=${leg}&kind=VEHICLE`));
  return failed(board) ? null : board;
}

/** The person's attendance in words, and what "내일 저녁" would make of it on a RANGE form. */
function attendanceOf(eventId: string, person: Person): { now: string; from: (text: string) => { label: string; changes: OneLineChange[] } | null } {
  const form = eventFormDetail(eventId);
  const slots = form ? formSlots(form, eventMeeting(eventId)) : null;
  const detail = submittedApplication(eventId, person.applicationId);
  if (!form || !slots || !detail) return { now: "전체 참석", from: () => null };
  const answers = new Map(detail.answers.map((answer) => [answer.fieldId, answer.value]));
  const attended = attendedSlotIds(form, slots, answers) ?? [];
  const now = spanText(slots, attended);
  const field = (key: string): FormField | undefined => form.fields.find((item) => item.presetKey === key);
  const [attendance, arrival, departure] = [field("ATTENDANCE"), field("ARRIVAL_SLOT"), field("DEPARTURE_SLOT")];
  if (attendanceMode(form) !== "RANGE" || !attendance || !arrival || !departure) return { now, from: () => null };
  return {
    now,
    from: (text) => {
      const meal = ["아침", "점심", "저녁"].find((word) => text.includes(word));
      const days = text.includes("모레") ? 2 : text.includes("내일") ? 1 : 0;
      const date = new Date(Date.now() + (9 + days * 24) * 3_600_000).toISOString().slice(0, 10);
      const at = slots.findIndex((slot) => slot.date === date && slot.label === meal);
      if (at < 0) return null;
      const last = attended.length > 0 ? slots.findIndex((slot) => slot.slotId === attended.at(-1)) : slots.length - 1;
      const answer = (item: FormField, optionId: string) => ({ fieldId: item.fieldId, value: { optionId } });
      return {
        label: spanText(slots, slots.slice(at, last + 1).map((slot) => slot.slotId)),
        changes: [
          {
            type: "ANSWERS",
            participantId: person.participantId,
            applicationId: detail.applicationId,
            expectedRevision: detail.revision,
            answers: [answer(attendance, "opt_partial"), answer(arrival, slots[at].slotId), answer(departure, slots[last].slotId)],
          },
        ],
      };
    },
  };
}

function spanText(slots: MockSlot[], attended: string[]): string {
  if (attended.length === 0 || attended.length === slots.length) return "전체 참석";
  const word = (slotId: string) => {
    const slot = slots.find((item) => item.slotId === slotId)!;
    const date = new Date(`${slot.date}T00:00:00Z`);
    return `${date.getUTCDate()}일(${WEEKDAYS[date.getUTCDay()]}) ${slot.label}`;
  };
  const end = attended.at(-1)!;
  const open = attended[0] !== slots[0].slotId ? `${word(attended[0])}부터` : "";
  const close = end !== slots.at(-1)!.slotId ? `${word(end)}까지` : "";
  return [open, close].filter(Boolean).join(" ");
}

export function applyLine(eventId: string, actorId: string, changes: OneLineChange[]) {
  const of = (type: string) => changes.filter((item) => item.type === type);
  const undo: OneLineChange[] = [];
  for (const item of of("ANSWERS")) {
    const before = submittedApplication(eventId, String(item.applicationId));
    if (!before) return { status: 404, code: "RESOURCE_NOT_FOUND" };
    const set = new Map((item.answers as { fieldId: string; value: Record<string, unknown> | null }[]).map((answer) => [answer.fieldId, answer.value]));
    const answers = [
      ...before.answers.filter((answer) => !set.has(answer.fieldId)).map(({ fieldId, value }) => ({ fieldId, value })),
      ...[...set].filter(([, value]) => value !== null).map(([fieldId, value]) => ({ fieldId, value })),
    ];
    const revised = operatorReviseApplication(eventId, before.applicationId, { expectedRevision: item.expectedRevision, answers }, { userId: actorId, displayName: localUsers.find((user) => user.userId === actorId)?.displayName ?? null });
    if (!("applicationId" in revised)) return revised;
    const old = new Map(before.answers.map((answer) => [answer.fieldId, answer.value]));
    undo.push({ ...item, applicationId: revised.applicationId, expectedRevision: revised.revision, answers: [...set.keys()].map((fieldId) => ({ fieldId, value: old.get(fieldId) ?? null })) });
  }
  let ridesUnpublished = false;
  for (const { leg } of LEGS) {
    const moves = of("RIDE").filter((item) => item.leg === leg);
    if (moves.length === 0) continue;
    const saved = assignRides(eventId, actorId, { leg, kind: "VEHICLE", changes: moves.map((item) => ({ participantId: item.participantId, fromRideId: item.from, toRideId: item.to })) });
    if (failed(saved)) return saved;
    const publication = rideBoard(eventId, actorId, leg)?.publication;
    ridesUnpublished ||= publication?.lastPublishedAt != null && publication.hasUnpublishedChanges;
  }
  const rooms = of("ROOM");
  if (rooms.length > 0) {
    const saved = assignRooms(eventId, actorId, { changes: rooms.map((item) => ({ participantId: item.participantId, fromRoomId: item.from, toRoomId: item.to })) });
    if (failed(saved)) return saved;
  }
  for (const item of [...of("RIDE"), ...rooms]) undo.push({ ...item, from: item.to, to: item.from });
  return { undo, ridesUnpublished, roomsUnpublished: rooms.length > 0 && roomPublications(eventId).length > 0 };
}
