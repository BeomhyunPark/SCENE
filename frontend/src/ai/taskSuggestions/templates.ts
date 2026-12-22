import { eventKind } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import type { DurationBucket } from "./types";

/**
 * One suggested task. `daysBefore` is how many days before the event's first day it should be done
 * (DEC-127, #1186): a tip of when it is usually done, not a rule (user 2026-12-14). The screen
 * turns it into a due date the operator can change, so someone who has never run an event sees what
 * comes first and roughly when.
 */
export type TaskDraft = { title: string; checklist: string[]; daysBefore: number };

function draft(title: string, daysBefore: number, checklist: string[]): TaskDraft {
  return { title, checklist, daysBefore };
}

/** Who hears the final count; an event nobody sleeps at tells the meals alone (#1343). */
const FINAL_COUNT_TELL = "식사·숙소 쪽에 인원 알리기";
const FINAL_COUNT_TELL_DAY = "식사 쪽에 인원 알리기";

/**
 * The spine every event shares, in the order it happens: place, people, sign-up, the notice before,
 * the final count and the day before. A type adds its own tasks between these.
 */
export const COMMON_TASKS: TaskDraft[] = [
  draft("장소 확정", 60, ["날짜·인원에 맞는 곳 알아보기", "예약하기", "쓸 수 있는 시간 확인"]),
  draft("역할 나누기", 45, ["필요한 역할 적기", "맡을 사람 정하기", "운영 멤버로 초대"]),
  draft("신청 받기 시작", 30, ["신청서 만들기", "신청 링크 알리기", "마감일 정하기"]),
  draft("준비물·모이는 곳 공지", 7, ["준비물", "모이는 시간과 장소", "공지 올리기"]),
  draft("최종 인원 확인", 3, ["신청 마감", FINAL_COUNT_TELL]),
  draft("전날 점검", 1, ["물품 챙기기", "담당자에게 연락", "명단 인쇄"]),
];

/**
 * Each kind's own tasks. 조·조장·조원·집회 are said in the event's words on screen (#1343, useSay), so a
 * 성경학교 reads 교사 모집 and 반 편성 as its menus do.
 */
export const TASK_TEMPLATES: Record<EventType, TaskDraft[]> = {
  RETREAT: [
    draft("프로그램 순서표", 21, ["세션 목록", "진행 담당"]),
    draft("회비 안내", 21, ["금액", "내는 방법", "마감"]),
    draft("차량 배차", 10, ["탑승 장소", "출발 시각", "운행 담당"]),
    draft("간식 준비", 5, ["수량", "알레르기"]),
  ],
  VISION_TRIP: [
    draft("회비 안내", 30, ["금액", "내는 방법", "마감"]),
    draft("일정표 확정", 21, ["이동 구간", "모임 시간"]),
    draft("보험 안내", 14, ["가입 여부", "보장 범위"]),
    draft("현지 연락처 정리", 14, ["담당 이름", "비상 연락"]),
  ],
  OUTREACH: [
    draft("대상 확인", 30, ["만남 대상", "장소"]),
    draft("준비물 목록", 14, ["나눔 물품", "수량"]),
    draft("현장 동선 확인", 7, ["집합 장소", "이동 방법"]),
    draft("나눔 시간 정리", 7, ["순서", "진행 담당"]),
  ],
  SHORT_TERM_MISSION: [
    draft("항공 일정 확인", 60, ["출발", "도착", "집합"]),
    draft("회비 안내", 45, ["금액", "내는 방법", "마감"]),
    draft("필수 서류 안내", 30, ["여권", "비자", "서류 마감"]),
    draft("현지 일정 확인", 21, ["사역 시간", "이동"]),
    draft("보험 가입", 21, ["가입 명단", "보장 범위"]),
    draft("안전 안내", 10, ["비상 연락", "주의 사항"]),
  ],
  BIBLE_SCHOOL: [
    draft("조장 모집", 30, ["필요한 조장 수", "맡을 조"]),
    draft("교재 준비", 21, ["부수", "배부 방법"]),
    draft("순서표 정리", 14, ["찬양", "말씀", "조 활동"]),
    draft("보호자 동의 받기", 14, ["동의서", "비상 연락처"]),
    draft("조 편성", 10, ["조 수", "조원 명단"]),
    draft("간식 준비", 5, ["수량", "배부 시간"]),
  ],
  CAMP: [
    draft("프로그램 순서표", 21, ["활동", "진행 담당"]),
    draft("회비 안내", 21, ["금액", "내는 방법", "마감"]),
    draft("보호자 동의 받기", 14, ["동의서", "비상 연락처"]),
    draft("조 편성 초안", 10, ["조 수", "조장"]),
    draft("안전 안내", 10, ["비상 연락", "주의 장소"]),
    draft("간식 준비", 5, ["수량", "배부 시간"]),
  ],
  WORKSHOP: [
    draft("강사 섭외", 45, ["강사", "주제", "사례비"]),
    draft("시간표 정리", 21, ["세션", "쉬는 시간"]),
    draft("자료 준비", 7, ["자료 목록", "인쇄"]),
    draft("장소 세팅", 1, ["자리", "장비"]),
  ],
  OTHER: [
    draft("목표 정리", 60, ["이번 행사에서 끝낼 일", "담당"]),
    draft("준비물 확인", 7, ["물품", "수량"]),
  ],
};

const LODGING = draft("숙소 확정", 90, ["방 수·인원 확인", "예약 확정", "안내문 반영"]);

/**
 * A place for a stay is booked far ahead, often months to a year (user 2026-12-14): half a year
 * before. A late start makes it today, which is the point: book it now.
 */
const OVERNIGHT_PLACE_DAYS = 180;

/**
 * The spine plus the type's own tasks, earliest first. Two days or more follow the kind's `stay`
 * (#1297): 성경학교 goes home each day, so it gets no 숙소 task and no early booking.
 */
export function draftsFor(eventType: EventType | null, bucket: DurationBucket): TaskDraft[] {
  const stay = eventKind(eventType).stay;
  const overnight = (bucket === "TWO_TO_THREE_DAYS" || bucket === "FOUR_PLUS_DAYS") && stay !== "DAY";
  const lodging = overnight && stay === "LODGING" ? LODGING : undefined;
  const own = eventType ? TASK_TEMPLATES[eventType] : [];
  const spine = COMMON_TASKS.map((item) => {
    if (overnight && item.title === "장소 확정") return { ...item, daysBefore: OVERNIGHT_PLACE_DAYS };
    if (!lodging && item.checklist.includes(FINAL_COUNT_TELL)) {
      return { ...item, checklist: item.checklist.map((line) => (line === FINAL_COUNT_TELL ? FINAL_COUNT_TELL_DAY : line)) };
    }
    return item;
  });
  const all = [...spine, ...own, ...(lodging ? [lodging] : [])];
  // Stable: tasks due the same day keep the spine first, then the type's order.
  return all
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.daysBefore - a.item.daysBefore || a.index - b.index)
    .map(({ item }) => item);
}
