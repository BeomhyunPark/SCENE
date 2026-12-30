import type { AskAnswer, AskOutcome, AskRow } from "../api/ask";
import { feeCardOn, feePeople } from "./feeStore";
import { workingGroupOf } from "./groupStore";
import { nextStepsInOrder } from "./handlers/nextSteps";
import { readRoster } from "./checkInStore";
import { oneLineAvailable, previewLine } from "./oneLineStore";
import { eventById } from "./operatorStore";
import { readRideBoard } from "./rideBoardStore";
import { eventRoleOf, permissionsFor, tasksFor } from "./taskStore";

/**
 * AI에게 묻기 (DEC-193) without an AI: a few words of the ask pick what to look up, and the answers are made of the
 * mock's own stores, in the server's words. Anything else goes to 참가자 빠른 수정. The backend tests are the source of
 * truth for what is found and who sees it.
 */
type Turn = {
  eventId: string;
  userId: string;
  turnId: string;
  text: string;
  answer: Partial<AskAnswer>;
  outcome: AskOutcome | null;
  askedAt: string;
};

let turns: Turn[] = [];

export function resetAskStore(): void {
  turns = [];
}

const LATE = "아직 안 온 사람 누구야?";
const TASKS = "아직 안 끝난 할 일 뭐야?";
const NEXT = "지금 뭐부터 하면 돼?";
const BY_RIDE = "차량별로 몇 명이야?";

const told = (say: string): Partial<AskAnswer> => ({ kind: "TOLD", say });

export function readTalk(eventId: string, userId: string) {
  const event = eventById(eventId);
  if (!event || event.lifecycleStatus === "ARCHIVED") return { available: false, mayChange: false, starts: [], turns: [] };
  return {
    available: true,
    mayChange: oneLineAvailable(eventId, userId),
    starts: [...(event.lifecycleStatus === "ACTIVE" ? [LATE] : []), TASKS, NEXT, BY_RIDE],
    turns: own(eventId, userId).map(shape),
  };
}

export function askNow(eventId: string, userId: string, text: string, sheetOpen: boolean) {
  const turn: Turn = {
    eventId,
    userId,
    turnId: crypto.randomUUID(),
    text,
    answer: answerTo(eventId, userId, text, sheetOpen),
    outcome: null,
    askedAt: new Date().toISOString(),
  };
  turns.push(turn);
  return shape(turn);
}

export function keepOutcome(eventId: string, userId: string, turnId: string, outcome: AskOutcome | null): boolean {
  const turn = own(eventId, userId).find((item) => item.turnId === turnId);
  if (turn) turn.outcome = outcome;
  return turn !== undefined;
}

export function clearTalk(eventId: string, userId: string): void {
  turns = turns.filter((turn) => turn.eventId !== eventId || turn.userId !== userId);
}

const own = (eventId: string, userId: string) => turns.filter((turn) => turn.eventId === eventId && turn.userId === userId);
const shape = ({ turnId, text, answer, outcome, askedAt }: Turn) => ({ turnId, text, answer, outcome, askedAt });

function answerTo(eventId: string, userId: string, text: string, sheetOpen: boolean): Partial<AskAnswer> {
  if (/회비/.test(text)) return fees(eventId, userId);
  if (/표 만들|탭|열 (하나|추가|만들)|수식|시트/.test(text) || (sheetOpen && /표|필터|추천|자동|예쁘|바꿔/.test(text))) return { kind: "SHEET" };
  if (/뭐부터/.test(text)) {
    const steps = nextStepsInOrder(eventId, userId);
    return steps.length > 0 ? { kind: "NEXT", say: null, steps } : told("지금 할 일이 없어요.");
  }
  if (/할 ?일|업무/.test(text)) return tasks(eventId, userId);
  if (/차량별/.test(text)) return byRide(eventId, userId);
  const ride = /(\S*호차)\S* 몇/.exec(text)?.[1];
  if (ride) return oneRide(eventId, userId, ride);
  if (/안 ?온 사람|안 ?왔/.test(text)) return late(eventId, userId);
  if (!oneLineAvailable(eventId, userId)) return told("무엇을 찾을지 알 수 없어요. 다시 적어 주세요.");
  return { kind: "CHANGE", change: previewLine(eventId, userId, text, []) };
}

function late(eventId: string, userId: string): Partial<AskAnswer> {
  const people = [];
  for (let page = 0; ; page++) {
    const read = readRoster(eventId, userId, new URL(`http://mock/?checkedIn=false&size=100&page=${page}`));
    if (!("items" in read)) return told("현장 운영을 볼 수 있는 권한이 없어요.");
    people.push(...read.items);
    if (page + 1 >= read.page.totalPages) break;
  }
  const coming = people.filter((person) => person.arrival?.status === "COMING");
  const missing = people.filter((person) => !coming.includes(person));
  if (missing.length === 0) return told(coming.length > 0 ? `아직 안 온 ${coming.length}명은 모두 도착 예정이에요.` : "아직 안 온 사람은 없어요.");
  return {
    kind: "FOUND",
    say: `아직 안 온 사람은 ${missing.length}명이에요.` + (coming.length > 0 ? `\n도착 예정인 ${coming.length}명은 뺐어요.` : ""),
    rows: missing.map((person): AskRow => ({
      title: [person.cohort, person.name].filter(Boolean).join(" "),
      meta: workingGroupOf(eventId, person.participantId)?.name ?? "미배정",
      late: false,
      to: person.applicationId ? { screen: "PARTICIPANT", id: person.applicationId } : null,
    })),
    to: { screen: "FIELD", id: null },
  };
}

function tasks(eventId: string, userId: string): Partial<AskAnswer> {
  const listed = tasksFor(eventId, userId);
  if (!Array.isArray(listed)) return told("할 일을 볼 수 있는 권한이 없어요.");
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  const open = listed.filter((task) => task.status !== "DONE").sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"));
  if (open.length === 0) return told("아직 안 끝난 할 일은 없어요.");
  const overdue = open.filter((task) => task.dueDate !== null && task.dueDate < today).length;
  return {
    kind: "FOUND",
    say: `아직 안 끝난 할 일은 ${open.length}개예요.` + (overdue > 0 ? `\n${overdue}개는 날짜가 지났어요.` : ""),
    rows: open.map((task): AskRow => ({
      title: task.title,
      meta: [task.dueDate ? near(task.dueDate, today) : "날짜 없음", task.assignees[0]?.displayName].filter(Boolean).join(" · "),
      late: task.dueDate !== null && task.dueDate < today,
      to: { screen: "TASK", id: task.taskId },
    })),
    to: { screen: "TASKS", id: null },
  };
}

function near(date: string, today: string): string {
  const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
  if (days === 0) return "오늘";
  if (days === 1) return "내일";
  if (days === -1) return "어제";
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;
}

function rides(eventId: string, userId: string) {
  const board = readRideBoard(eventId, userId, new URL("http://mock/?leg=OUTBOUND")) as {
    rides?: { name: string; capacity: number | null; memberCount: number }[];
    counts?: { unassignedCount: number };
  };
  return board.rides ?? null;
}

function byRide(eventId: string, userId: string): Partial<AskAnswer> {
  const found = rides(eventId, userId);
  if (!found) return told("차량을 볼 수 있는 권한이 없어요.");
  if (found.length === 0) return told("아직 만든 차량이 없어요.");
  return {
    kind: "FOUND",
    say: "차량별 인원이에요.",
    table: { head: ["차량", "인원"], rows: found.map((ride) => [ride.name, String(ride.memberCount)]) },
    to: { screen: "RIDES", id: null },
  };
}

function oneRide(eventId: string, userId: string, name: string): Partial<AskAnswer> {
  const ride = rides(eventId, userId)?.find((item) => item.name === name);
  if (!ride) return told(`‘${name}’를 찾지 못했어요.`);
  const left = ride.capacity === null ? null : ride.capacity - ride.memberCount;
  return {
    kind: "FOUND",
    fact: {
      value: `${ride.memberCount}명`,
      label: ride.name,
      meta: left === null ? null : `${ride.capacity}인승 · ${left < 0 ? `${-left}명 넘음` : `${left}자리 남음`}`,
    },
    to: { screen: "RIDES", id: null },
  };
}

function fees(eventId: string, userId: string): Partial<AskAnswer> {
  const permissions = permissionsFor(eventId, userId, userId);
  if (eventRoleOf(eventId, userId) === null || "status" in permissions || !permissions.effective.includes("FINANCE_READ")) {
    return told("회비를 볼 수 있는 권한이 없어요.");
  }
  if (!feeCardOn(eventId)) return told("이 행사에서는 회비를 쓰지 않아요.");
  const unpaid = feePeople(eventId).filter((person) => !person.paid);
  if (unpaid.length === 0) return told("회비를 안 낸 사람은 없어요.");
  return {
    kind: "FOUND",
    say: `회비를 안 낸 사람은 ${unpaid.length}명이에요.`,
    rows: unpaid.map((person): AskRow => ({ title: [person.cohort, person.name].filter(Boolean).join(" "), meta: null, late: false, to: null })),
    to: { screen: "FEES", id: null },
  };
}
