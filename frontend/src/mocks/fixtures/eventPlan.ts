/** A church's plan for last year's camp, as the AI would read it. Every name and number is made up. */
export type PlanRow = { day: number; start: string; title: string; sub?: string; page: number };
export type PlanTask = { title: string; before: number; sub?: string; page: number };
export type PlanQuestion = { title: string; sub?: string; chip: string; fixed?: boolean; page: number };

export const PLAN_FILE = "2026 전교인 여름캠프 기획서.pdf";
export const PLAN_PAGES = 4;

export const PLAN_INFO = {
  name: "2026 전교인 여름캠프",
  type: "CAMP",
  start: "2026-08-06",
  days: 3,
  place: "푸른솔수양관",
  purpose: "세대가 함께 어울리고, 새로 온 가정이 공동체에 자리 잡도록 돕는다.",
  audience: "전교인 120명",
  budget: "960",
};

const at = (day: number, start: string, title: string, sub?: string): PlanRow => ({ day, start, title, sub, page: 2 });

export const PLAN_SCHEDULE: PlanRow[] = [
  at(1, "10:00", "교회 출발"),
  at(1, "12:30", "도착·점심 식사"),
  at(1, "14:00", "여는 예배", "한지훈 목사"),
  at(1, "16:00", "조별 만남"),
  at(1, "18:00", "저녁 식사"),
  at(1, "19:30", "저녁집회", "강사 서강민 목사"),
  at(1, "21:30", "조 모임"),
  at(1, "23:00", "취침"),
  at(2, "07:30", "아침 식사"),
  at(2, "09:00", "아침 묵상"),
  at(2, "10:00", "선택 활동", "물놀이·등산·공예"),
  at(2, "12:30", "점심 식사"),
  at(2, "14:00", "세대별 모임"),
  at(2, "16:00", "가족 운동회"),
  at(2, "18:00", "바비큐"),
  at(2, "19:30", "찬양과 나눔", "인도 오민재 간사"),
  at(2, "21:30", "모닥불"),
  at(2, "23:00", "취침"),
  at(3, "07:30", "아침 식사"),
  at(3, "09:00", "아침 묵상"),
  at(3, "10:00", "가족 나눔"),
  at(3, "11:30", "닫는 예배", "한지훈 목사"),
  at(3, "12:30", "점심 식사"),
  at(3, "14:00", "출발"),
  at(3, "16:00", "교회 도착"),
];

const todo = (title: string, before: number, sub?: string): PlanTask => ({ title, before, sub, page: 3 });

export const PLAN_TASKS: PlanTask[] = [
  todo("수양관 계약하고 계약금 보내기", 91, "방 32개, 가족실 우선 · 주차 20대 · 비 올 때 쓸 실내 체육관"),
  todo("강사 섭외", 77),
  todo("신청 받기 시작", 59),
  todo("버스 3대 예약", 42),
  todo("선택 활동 재료 사기", 28),
  todo("신청 마감, 인원 확정", 21),
  todo("단체 티셔츠 주문", 17),
  todo("조 편성", 14),
  todo("식단 확정하고 식재료 주문", 10),
  todo("여행자 보험 가입", 7),
  todo("명찰과 책자 인쇄", 3),
];

export const PLAN_FORM: PlanQuestion[] = [
  { title: "시작 안내", sub: "회비는 어른 6만 원, 초등학생까지 3만 원이에요.", chip: "", page: 4 },
  { title: "이름", chip: "기본 질문", fixed: true, page: 4 },
  { title: "연락처", chip: "기본 질문", fixed: true, page: 4 },
  { title: "성별", chip: "기본 질문", page: 4 },
  { title: "참가 구분", sub: "어른, 초등학생까지", chip: "단수선택", page: 4 },
  { title: "참석 일정", sub: "전체 참석, 부분 참석", chip: "기본 질문", page: 4 },
  { title: "이동 방법", sub: "교회 버스, 자차", chip: "기본 질문", page: 4 },
  { title: "선택 활동", sub: "물놀이, 등산, 공예", chip: "단수선택", page: 4 },
  { title: "티셔츠 사이즈", sub: "아동 M, 아동 L, S, M, L, XL", chip: "드롭다운", page: 4 },
  { title: "개인정보 수집·이용 동의", chip: "기본 질문", fixed: true, page: 4 },
];
