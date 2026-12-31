import { EVENT_FEATURES, FEATURE_LABEL, type EventFeature } from "../api/eventFeatures";
import type { WatchStep, WatchView } from "../api/watch";

/** `ai_usage.feature` as the owner reads it. */
const AI_LABEL: Record<string, string> = {
  TASK_SUGGEST: "할 일 추천",
  TASK_CHECKLIST: "체크리스트 추천",
  SCHEDULE_DRAFT: "일정표 만들기",
  FORM_IMPORT: "구글 폼 옮기기",
  EVENT_PLAN: "기획서로 행사 만들기",
  SCHEDULE_PASTE: "일정표 붙여넣기",
  GROUP_AUTO: "조 자동 편성",
  NOTICE_POLISH: "공지 다듬기",
  NAME_TAG_SUGGEST: "명찰 추천",
  NAME_TAG_REFERENCE: "명찰 사진 읽기",
  NEXT_STEPS: "다음 할 일",
  SHEET_CHAT: "명단 표 도우미",
  RETRO_DRAFT: "회고 초안",
  RECEIPT_READ: "영수증 읽기",
  DESIGN_BRIEF: "디자인 구상",
  DESIGN_PICTURE: "디자인 그림",
  DESIGN_LETTERS: "디자인 글자",
  ONE_LINE: "참가자 빠른 수정",
  ASK: "AI에게 묻기",
  ANSWER_DRAFT: "질문 답변 쓰기",
};

const STEP_LABEL: Record<string, string> = {
  SPACE_CREATED: "조직 만듦",
  SPACE_INVITATION_CREATED: "멤버 초대",
  SPACE_INVITATION_ACCEPTED: "멤버 들어옴",
  EVENT_CREATED: "행사 만듦",
  EVENT_ACTIVATE: "행사 시작",
  EVENT_END: "행사 끝",
  EVENT_TRASHED: "행사 지움",
  FORM_CREATED: "신청서 만듦",
  FORM_OPENED: "신청 열기",
  FIRST_APPLICATION: "첫 신청",
  FIRST_SCHEDULE_ITEM: "첫 일정 넣음",
  SCHEDULE_PUBLISHED: "일정 공개",
  GROUPS_PUBLISHED: "조 공개",
  ROOMS_PUBLISHED: "숙소 공개",
  RIDES_PUBLISHED: "차량 공개",
  NOTICE_PUBLISHED: "공지 올림",
  EVENT_SURVEY_OPENED: "설문 열기",
};

export function aiLabel(feature: string): string {
  return AI_LABEL[feature] ?? feature;
}

function featureLabel(feature: string | null): string {
  return FEATURE_LABEL[feature as EventFeature] ?? feature ?? "";
}

export function stepLabel(step: WatchStep): string {
  if (step.kind === "EVENT_FEATURE_ENABLED") return `${featureLabel(step.detail)} 켬`;
  if (step.kind === "EVENT_FEATURE_DISABLED") return `${featureLabel(step.detail)} 끔`;
  if (step.kind === "AI") return `AI ${aiLabel(step.detail ?? "")}`;
  if (step.kind === "ERROR") return `오류 ${step.detail ?? ""}`;
  return STEP_LABEL[step.kind] ?? step.kind;
}

/** Every feature with how many events chose it, unused ones too. 할 일 is on in every new event, so it says nothing. */
export function featureUse(used: WatchView["features"]): { label: string; events: number }[] {
  const counts = new Map(used.map(({ feature, events }) => [feature, events]));
  return EVENT_FEATURES.filter((feature) => feature !== "tasks")
    .map((feature) => ({ label: FEATURE_LABEL[feature], events: counts.get(feature) ?? 0 }))
    .sort((a, b) => b.events - a.events);
}

/** Time since, like "3분 전". */
export function agoLabel(at: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}시간 전` : `${Math.floor(hours / 24)}일 전`;
}

const ACCESS_LABEL: Record<string, string> = {
  SIGN_IN: "로그인",
  SIGN_IN_FAILED: "로그인 실패",
  SIGN_OUT: "로그아웃",
  APPLICANT_CONTACTS_VIEWED: "연락처 보기",
  APPLICATIONS_EXPORTED: "명단 다운로드",
  NAME_TAGS_READ: "명찰 출력",
  EVENT_SURVEY_EXPORTED: "설문 다운로드",
};

const FAILURE_LABEL: Record<string, string> = {
  GOOGLE_ERROR: "Google 오류",
  EMAIL_UNVERIFIED: "확인 안 된 이메일",
};

/** One 접속 기록 row as the owner reads it (#1396). */
export function accessLabel(row: { kind: string; reason: string | null }): string {
  const label = ACCESS_LABEL[row.kind] ?? row.kind;
  return row.reason ? `${label} (${FAILURE_LABEL[row.reason] ?? row.reason})` : label;
}
