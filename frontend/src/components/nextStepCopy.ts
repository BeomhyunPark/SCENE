import type { EventFeature } from "../api/eventFeatures";
import type { NextStepAction } from "../api/nextSteps";

/**
 * The words and the way in for each 지금 할 일 action (DEC-122, api.md "다음 할 일" table). One short sentence
 * with the step's one number, and the button named after the screen it opens, in the menu's and the
 * screen's own words (조 편성·숙소·현장 운영 …). The sentence says what to do, not how it was worked out.
 * START_EVENT has no path: its button is 행사 운영 시작 itself (EventStartButton). SHARE_ADDRESS has none either: its
 * button opens 주소·QR in place (#1440).
 */
export type NextStepCopy = {
  text: (count: number | null, context: { today: string; startDate: string | null; place: string | null }) => string;
  button: string;
  /** Under /events/{id}; null for START_EVENT and SHARE_ADDRESS. */
  path: string | null;
};

/** "{n}명" when the server sent a number, otherwise the words without it, so no line reads half-made. */
const n = (count: number | null, withCount: (people: string) => string, without: string) =>
  count === null ? without : withCount(`${count}명`);

export const NEXT_STEP_COPY: Record<NextStepAction, NextStepCopy> = {
  START_EVENT: {
    text: (_, { today, startDate }) => (today === startDate ? "오늘 행사 첫날이에요" : "행사 기간이에요"),
    button: "행사 운영 시작",
    path: null,
  },
  END_EVENT: { text: () => "행사 기간이 끝났어요", button: "행사 종료", path: "end" },
  EVENT_INFO: {
    // Says only what is missing.
    text: (_, { startDate, place }) =>
      startDate && !place ? "행사 장소를 정하세요" : !startDate && place ? "행사 날짜를 정하세요" : "행사 날짜와 장소를 정하세요",
    button: "행사 설정",
    path: "settings",
  },
  TASKS_OVERDUE: {
    text: (count) => (count === null ? "마감이 지난 할 일이 있어요" : `마감이 지난 할 일이 ${count}개 있어요`),
    button: "할 일",
    path: "tasks",
  },
  TASKS_DUE: {
    text: (count) => (count === null ? "곧 마감인 할 일이 있어요" : `곧 마감인 할 일이 ${count}개 있어요`),
    button: "할 일",
    path: "tasks",
  },
  SET_UP_FORM: { text: () => "신청서를 만들어 신청을 받으세요", button: "신청서 설정", path: "participants/setup" },
  OPEN_REGISTRATION: { text: () => "신청서가 닫혀 있어요", button: "신청서 설정", path: "participants/setup" },
  SHARE_ADDRESS: { text: () => "참가 주소를 보내 신청을 받으세요", button: "주소·QR", path: null },
  PRINT_SHEETS: { text: () => "내일 쓸 명단과 일정표를 인쇄하세요", button: "인쇄본", path: "print" },
  PRINT_NAME_TAGS: {
    text: (count) => (count === null ? "명찰을 준비하세요" : `명찰 ${count}장을 준비하세요`),
    button: "명찰",
    path: "participants/name-tags",
  },
  // Off: the applicants to check in. On (진행 중): the 현장 운영 chips' 미도착.
  CHECK_IN: {
    text: (count) => n(count, (p) => `미도착 ${p}을 확인하세요`, "도착을 확인하세요"),
    button: "현장 운영",
    path: "field",
  },
  ADD_SCHEDULE: { text: () => "일정표에 일정을 넣으세요", button: "일정표", path: "schedule" },
  PUBLISH_SCHEDULE: {
    text: (count) => (count === null ? "일정표에 공개하지 않은 변경이 있어요" : `일정표에 공개하지 않은 변경이 ${count}개 있어요`),
    button: "일정표",
    path: "schedule",
  },
  INVITE_OPERATORS: { text: () => "함께 준비할 운영진을 초대하세요", button: "운영 멤버", path: "operators" },
  ASSIGN_GROUPS: { text: (count) => n(count, (p) => `조에 넣을 사람이 ${p} 있어요`, `조에 넣을 사람이 있어요`), button: `조 편성`, path: "groups" },
  PUBLISH_GROUPS: { text: (count) => n(count, (p) => `조 편성에 공개하지 않은 변경이 ${p} 있어요`, `조 편성에 공개하지 않은 변경이 있어요`), button: `조 편성`, path: "groups" },
  ASSIGN_ROOMS: { text: (count) => n(count, (p) => `방을 배정할 사람이 ${p} 있어요`, "방을 배정할 사람이 있어요"), button: "숙소", path: "rooms" },
  PUBLISH_ROOMS: { text: (count) => n(count, (p) => `숙소에 공개하지 않은 변경이 ${p} 있어요`, "숙소에 공개하지 않은 변경이 있어요"), button: "숙소", path: "rooms" },
  ASSIGN_RIDES: { text: (count) => n(count, (p) => `차량에 태울 사람이 ${p} 있어요`, "차량에 태울 사람이 있어요"), button: "차량", path: "rides" },
  PUBLISH_RIDES: { text: (count) => n(count, (p) => `차량에 공개하지 않은 변경이 ${p} 있어요`, "차량에 공개하지 않은 변경이 있어요"), button: "차량", path: "rides" },
  CHECK_ATTENDANCE: {
    text: (count) => n(count, (p) => `참가자 ${p}의 참석을 다시 확인하세요`, "참석을 다시 확인하세요"),
    button: "참석 확인",
    path: "participants?check=start",
  },
  SEND_NOTICE: {
    text: (count) => n(count, (p) => `참가자 ${p}에게 안내 공지를 보내세요`, "참가자에게 안내 공지를 보내세요"),
    button: "공지 쓰기",
    path: "notices/new",
  },
  MEAL_COUNTS: { text: () => "끼니별 식사 인원을 확인하세요", button: "식수 현황", path: "meals" },
  OPEN_SURVEY: {
    text: (count) => n(count, (p) => `참가자 ${p}에게 설문을 여세요`, "참가자 설문을 여세요"),
    button: "설문",
    path: "survey",
  },
  WRITE_RETROSPECTIVE: { text: () => "운영진 회고를 남기세요", button: "회고", path: "retrospective" },
  CLEAN_UP_PRIVACY: {
    text: (count) => n(count, (p) => `참가자 ${p}의 개인정보가 남아 있어요`, "참가자 개인정보가 남아 있어요"),
    button: "개인정보 삭제",
    path: "privacy",
  },
};

/**
 * The words for a feature step that is still off, when the sentence above would read wrong before the
 * screen has been used: the count is then everyone who applied (or who asked for a bed or a ride).
 */
export const OFF_TEXT: Partial<Record<NextStepAction, (count: number | null) => string>> = {
  CHECK_IN: (count) => n(count, (p) => `신청한 ${p}의 도착을 QR로 확인하세요`, "도착을 QR로 확인하세요"),
  ASSIGN_GROUPS: (count) => n(count, (p) => `신청한 ${p}을 조로 나눠 보세요`, `신청한 사람을 조로 나눠 보세요`),
  ASSIGN_ROOMS: (count) => n(count, (p) => `숙박 신청이 ${p} 있어요`, "숙박 신청이 있어요"),
  ASSIGN_RIDES: (count) => n(count, (p) => `차량이 필요한 사람이 ${p} 있어요`, "차량이 필요한 사람이 있어요"),
  MEAL_COUNTS: (count) => n(count, (p) => `신청한 ${p}의 식사 인원을 끼니별로 보세요`, "끼니별 식사 인원을 확인하세요"),
};

/**
 * The button of a line that turns a feature on as it opens it (사용자 결정 2026-12-11): the screen's name
 * and "시작", one phrase per feature whichever line offers it. A line whose screen is already there keeps
 * the plain screen name above.
 */
export const START_BUTTON: Record<EventFeature, string> = {
  groups: `조 편성 시작`,
  rooms: "숙소 배정 시작",
  rides: "차량 배정 시작",
  meals: "식수 현황 시작",
  checkin: "체크인 시작",
  tasks: "할 일 시작",
  wrapup: "설문·회고 시작",
  fees: "회비 시작",
  teams: "팀 시작",
  questions: "질문·답변 시작",
  expenses: "지출 시작",
};
