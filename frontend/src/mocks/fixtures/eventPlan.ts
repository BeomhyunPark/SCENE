/**
 * A church's plan for last year's camp as the server reads it (DEC-191), names and contacts still
 * covered. Every name and number of the plan itself is made up.
 */
const row = (day: number, startTime: string | null, title: string, category: string, note: string | null = null) => ({
  day,
  startTime,
  endTime: null,
  title,
  place: null,
  note,
  category,
  page: 2,
});
const task = (title: string, daysBefore: number | null, note: string | null = null) => ({ title, note, daysBefore, page: 3 });
const question = (number: number, label: string, type: string, use: string | null, rest: object = {}) => ({
  number,
  label,
  description: "",
  type,
  required: true,
  options: [],
  allowOther: false,
  use,
  transport: [],
  when: null,
  ...rest,
});

export const PLAN_INFO = {
  name: "2026 전교인 여름캠프",
  eventType: "CAMP",
  startDate: "2026-08-06",
  days: 3,
  place: "푸른솔수양관",
  purpose: "세대가 함께 어울리고, 새로 온 가정이 공동체에 자리 잡도록 돕는다.",
  audience: "전교인 120명",
  budgetWon: 9_600_000,
};

export const PLAN_SCHEDULE = [
  row(1, "10:00", "교회 출발", "MOVE"),
  row(1, "12:30", "도착·점심 식사", "MEAL"),
  row(1, "14:00", "여는 예배", "WORSHIP", "[이름1] 목사"),
  row(1, "16:00", "조별 만남", "GROUP"),
  row(1, "18:00", "저녁 식사", "MEAL"),
  row(1, "19:30", "저녁집회", "WORSHIP", "강사 [이름6] 목사"),
  row(1, "21:30", "조 모임", "GROUP"),
  row(1, "23:00", "취침", "FREE"),
  row(2, "07:30", "아침 식사", "MEAL"),
  row(2, "09:00", "아침 묵상", "WORSHIP"),
  row(2, "10:00", "선택 활동", "PROGRAM", "물놀이·등산·공예"),
  row(2, "12:30", "점심 식사", "MEAL"),
  row(2, "14:00", "세대별 모임", "GROUP"),
  row(2, null, "가족 운동회", "PROGRAM"),
  row(2, "18:00", "바비큐", "MEAL"),
  row(2, "19:30", "찬양과 나눔", "WORSHIP", "인도 [이름3] 간사"),
  row(2, "21:30", "모닥불", "PROGRAM"),
  row(2, "23:00", "취침", "FREE"),
  row(3, "07:30", "아침 식사", "MEAL"),
  row(3, "09:00", "아침 묵상", "WORSHIP"),
  row(3, "10:00", "가족 나눔", "PROGRAM"),
  row(3, "11:30", "닫는 예배", "WORSHIP", "[이름1] 목사"),
  row(3, "12:30", "점심 식사", "MEAL"),
  row(3, "14:00", "출발", "MOVE"),
  row(3, "16:00", "교회 도착", "MOVE"),
];

export const PLAN_TASKS = [
  task("수양관 계약하고 계약금 보내기", 91, "방 32개, 가족실 우선 · 주차 20대 · 비 올 때 쓸 실내 체육관"),
  task("강사 섭외", 77),
  task("신청 받기 시작", 59),
  task("버스 3대 예약", 42),
  task("선택 활동 재료 사기", 28),
  task("신청 마감, 인원 확정", 21),
  task("단체 티셔츠 주문", 17),
  task("조 편성", 14),
  task("간식 장보기", 2),
  task("결산하고 감사 인사 보내기", -10),
];

export const PLAN_FORM = {
  notice: "회비는 어른 6만 원, 어린이 4만 원이에요.",
  questions: [
    question(1, "이름", "SHORT_TEXT", "NAME"),
    question(2, "전화번호", "PHONE", "PHONE"),
    question(3, "성별", "SINGLE_CHOICE", "GENDER", { options: ["남", "여"] }),
    question(4, "소속 교구", "DROPDOWN", "UNIT", { options: ["1교구", "2교구", "3교구", "청년부"] }),
    question(5, "참석하는 날", "MULTI_CHOICE", "ATTENDANCE", { options: ["첫째 날", "둘째 날", "셋째 날"] }),
    question(6, "이동 방법", "SINGLE_CHOICE", "TRANSPORT", { options: ["교회 버스", "자가용"], transport: ["GROUP_BUS", "CAR"] }),
    question(7, "티셔츠 크기", "SINGLE_CHOICE", null, { options: ["S", "M", "L", "XL"] }),
    question(8, "못 먹는 음식", "SHORT_TEXT", null, { required: false }),
    question(9, "선택 활동", "SINGLE_CHOICE", null, { options: ["물놀이", "등산", "공예"] }),
  ],
  page: 4,
};
