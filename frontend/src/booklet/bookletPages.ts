import type { EmergencyContact } from "../api/emergencyContacts";
import type { Printout } from "../api/printout";
import type { PublishedSchedule, PublishedScheduleItem } from "../api/schedule";

/**
 * 책자 (DEC-181): what goes on each A5 page. Pure, so the page count and the folding order can be tested
 * without a browser. Heights are millimetres of the page body; a block never breaks across pages.
 */
export type BookletSection = "schedule" | "groups" | "rooms" | "sharing" | "contacts";

export type NameBlock = { key: string; title: string; note: string | null; names: string[] };
export type SharingPage = { itemId: string; title: string; when: string; questions: string[]; firstNumber: number };
export type BookletPage =
  | { kind: "cover" }
  | { kind: "day"; day: number; label: string; items: PublishedScheduleItem[] }
  | { kind: "groups" | "rooms"; blocks: NameBlock[] }
  | ({ kind: "sharing" } & SharingPage)
  | { kind: "memo" }
  | { kind: "back"; contacts: EmergencyContact[] };

export const NAMES_PER_ROW = 5;
const BODY_MM = 167;
const ROW_MM = 9.4;
const LINE_MM = 5.4;
const NAME_ROW_MM = 5.8;
const BLOCK_HEAD_MM = 10.2;
const QUESTIONS_PER_PAGE = 3;
/** 조·방 이름 줄에서 긴 이름은 두 칸을 쓴다. */
const NAME_CELL_CHARS = 6;

export function buildPages(
  input: { printout: Printout; schedule: PublishedSchedule; contacts: EmergencyContact[]; leaderWord: string },
  sections: ReadonlySet<BookletSection>,
): BookletPage[] {
  const inner: BookletPage[] = [];
  if (sections.has("schedule")) inner.push(...dayPages(input.schedule));
  if (sections.has("groups")) {
    const blocks = input.printout.groups.groups.map((group): NameBlock => {
      const leaders = group.members.filter((member) => member.leader).map((member) => member.name);
      return {
        key: group.groupId,
        title: group.name,
        note: leaders.length > 0 ? `${input.leaderWord} ${leaders.join(", ")}` : null,
        names: group.members.filter((member) => !member.leader).map((member) => member.name),
      };
    });
    inner.push(...chunk(withPeople(blocks), blockHeight).map((page): BookletPage => ({ kind: "groups", blocks: page })));
  }
  if (sections.has("rooms")) {
    const blocks = input.printout.rooms.rooms.map(
      (room): NameBlock => ({ key: room.roomId, title: room.name, note: room.locationNote, names: room.members.map((member) => member.name) }),
    );
    inner.push(...chunk(withPeople(blocks), blockHeight).map((page): BookletPage => ({ kind: "rooms", blocks: page })));
  }
  if (sections.has("sharing")) inner.push(...sharingPages(input.schedule));

  const pages: BookletPage[] = [{ kind: "cover" }, ...inner];
  // 접어 묶으려면 쪽 수가 4의 배수여야 한다. 남는 쪽은 메모로 쓴다.
  while ((pages.length + 1) % 4 !== 0) pages.push({ kind: "memo" });
  pages.push({ kind: "back", contacts: sections.has("contacts") ? input.contacts : [] });
  return pages;
}

/** 참가자에게 나눠 주는 책자라 조장·운영진 일정은 뺀다. */
function forEveryone(schedule: PublishedSchedule): PublishedScheduleItem[] {
  return schedule.items.filter((item) => item.audience === "ALL");
}

function dayPages(schedule: PublishedSchedule): BookletPage[] {
  const items = forEveryone(schedule);
  return schedule.days.flatMap((day) =>
    chunk(
      items.filter((item) => item.day === day.day),
      (item) => ROW_MM + LINE_MM * (Math.max(lines(item.title, 16), lines(item.place ?? "", 9)) - 1),
    ).map((page): BookletPage => ({ kind: "day", day: day.day, label: day.dayLabel, items: page })),
  );
}

/** 조 모임 일정: 설명을 한 줄에 질문 하나로 읽는다. */
export function sharingItems(schedule: PublishedSchedule): PublishedScheduleItem[] {
  return forEveryone(schedule).filter((item) => item.category === "GROUP");
}

export function questionsOf(item: PublishedScheduleItem): string[] {
  return (item.description ?? "")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:Q\s*)?\d{1,2}\s*[.)]\s*/i, "").trim())
    .filter(Boolean);
}

function sharingPages(schedule: PublishedSchedule): BookletPage[] {
  const label = new Map(schedule.days.map((day) => [day.day, day.dayLabel]));
  return sharingItems(schedule).flatMap((item) => {
    const questions = questionsOf(item);
    const pages: BookletPage[] = [];
    for (let at = 0; at < questions.length; at += QUESTIONS_PER_PAGE) {
      pages.push({
        kind: "sharing",
        itemId: item.itemId,
        title: item.title,
        when: `${label.get(item.day) ?? `${item.day}일차`} ${item.startTime}`,
        questions: questions.slice(at, at + QUESTIONS_PER_PAGE),
        firstNumber: at + 1,
      });
    }
    return pages;
  });
}

/** 아무도 없는 조·방은 책자에 싣지 않는다. */
function withPeople(blocks: NameBlock[]): NameBlock[] {
  return blocks.filter((block) => block.names.length > 0 || block.note !== null);
}

function blockHeight(block: NameBlock): number {
  const cells = block.names.reduce((sum, name) => sum + (name.length > NAME_CELL_CHARS ? 2 : 1), 0);
  return BLOCK_HEAD_MM + Math.max(1, Math.ceil(cells / NAMES_PER_ROW)) * NAME_ROW_MM;
}

function chunk<T>(items: readonly T[], height: (item: T) => number): T[][] {
  const pages: T[][] = [];
  let used = BODY_MM;
  for (const item of items) {
    const tall = height(item);
    if (used + tall > BODY_MM) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(item);
    used += tall;
  }
  return pages;
}

function lines(text: string, perLine: number): number {
  return Math.max(1, Math.ceil(text.length / perLine));
}

/**
 * A4 가로 한 장에 두 쪽씩, 반으로 접어 겹치면 순서가 맞는 배열. 한 장이 앞면·뒷면 두 줄이다.
 * 8쪽이면 [8,1] [2,7] [6,3] [4,5].
 */
export function foldSides(count: number): [number, number][] {
  const sides: [number, number][] = [];
  for (let at = 0; at < count / 2; at += 2) {
    sides.push([count - 1 - at, at], [at + 1, count - 2 - at]);
  }
  return sides;
}
