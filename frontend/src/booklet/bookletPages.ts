import type { EmergencyContact } from "../api/emergencyContacts";
import type { PublishedSchedule, PublishedScheduleItem } from "../api/schedule";

/**
 * 책자 (DEC-181): what goes on each A5 page. Pure, so the page count and the folding order can be tested
 * without a browser. Heights are millimetres of the page body; a block never breaks across pages.
 */
export type BookletSection = "schedule" | "sharing" | "contacts";

export type SharingPage = { itemId: string; title: string; when: string; questions: string[]; firstNumber: number };
export type BookletPage =
  | { kind: "cover" }
  | { kind: "day"; day: number; label: string; items: PublishedScheduleItem[] }
  | ({ kind: "sharing" } & SharingPage)
  | { kind: "memo" }
  | { kind: "contacts"; contacts: EmergencyContact[] }
  | { kind: "back" };

const BODY_MM = 167;
const ROW_MM = 9.4;
const LINE_MM = 5.4;
/** 질문 하나가 적을 자리까지 차지하는 최소 높이: 한 쪽에 셋까지. */
const QUESTION_MM = 55;

export const KOREA_TIME = " · 한국 시간";

export function buildPages(
  input: { schedule: PublishedSchedule; contacts: EmergencyContact[] },
  sections: ReadonlySet<BookletSection>,
): BookletPage[] {
  const inner: BookletPage[] = [];
  if (sections.has("schedule")) inner.push(...dayPages(input.schedule));
  if (sections.has("sharing")) inner.push(...sharingPages(input.schedule));

  // 비상 연락은 찾기 쉽게 안쪽 맨 끝에 둔다.
  const contacts = sections.has("contacts")
    ? chunk(input.contacts, (contact) => 6 + LINE_MM * (lines(contact.name, 20) + (contact.address ? lines(contact.address, 28) : 0))).map((page): BookletPage => ({ kind: "contacts", contacts: page }))
    : [];

  const pages: BookletPage[] = [{ kind: "cover" }, ...inner];
  // 접어 묶으려면 쪽 수가 4의 배수여야 한다. 남는 쪽은 메모로 쓴다.
  while ((pages.length + contacts.length + 1) % 4 !== 0) pages.push({ kind: "memo" });
  pages.push(...contacts, { kind: "back" });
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
      (item) => ROW_MM + LINE_MM * (Math.max(lines(item.title + (item.koreaTime ? KOREA_TIME : ""), 12), lines(item.place ?? "", 8)) - 1),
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
    let firstNumber = 1;
    return chunk(questionsOf(item), (question) => Math.max(QUESTION_MM, 30 + 6 * lines(question, 26))).map((questions): BookletPage => {
      const page: BookletPage = {
        kind: "sharing",
        itemId: item.itemId,
        title: item.title,
        when: `${label.get(item.day) ?? `${item.day}일차`} ${item.startTime}${item.koreaTime ? KOREA_TIME : ""}`,
        questions,
        firstNumber,
      };
      firstNumber += questions.length;
      return page;
    });
  });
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

/** 몇 줄이 될지 어림한다. `perLine`은 한글 글자 수이고 영문·숫자·빈칸은 그보다 좁다. */
function lines(text: string, perLine: number): number {
  const width = Array.from(text).reduce((sum, char) => sum + (char < "\u2e80" ? 0.6 : 1), 0);
  return Math.max(1, Math.ceil(width / perLine));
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
