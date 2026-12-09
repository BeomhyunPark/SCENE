/**
 * 공지 "다듬기" 말투 (DEC-099 10). 서버가 받는 값과 같은 다섯 개. 마지막으로 고른 말투는 이 브라우저에만 기억한다.
 * 저장소가 막혀 있거나 이상한 값이 들어 있으면 조용히 기본으로 돌아간다.
 */
export const NOTICE_POLISH_TONES = [
  { value: "DEFAULT", label: "기본" },
  { value: "FORMAL", label: "격식 있게" },
  { value: "FRIENDLY", label: "친근하게" },
  { value: "BRIEF", label: "짧고 굵게" },
  { value: "OWN", label: "내 말투 + 이모지" },
] as const;

export type NoticePolishTone = (typeof NOTICE_POLISH_TONES)[number]["value"];

export const NOTICE_POLISH_TONE_KEY = "scene.noticePolish.tone";

function isTone(value: unknown): value is NoticePolishTone {
  return NOTICE_POLISH_TONES.some((tone) => tone.value === value);
}

export function readNoticePolishTone(): NoticePolishTone {
  try {
    const stored = window.localStorage.getItem(NOTICE_POLISH_TONE_KEY);
    return isTone(stored) ? stored : "DEFAULT";
  } catch {
    return "DEFAULT";
  }
}

export function rememberNoticePolishTone(tone: NoticePolishTone): void {
  try {
    window.localStorage.setItem(NOTICE_POLISH_TONE_KEY, tone);
  } catch {
    // 기억하지 못해도 이번 화면에서는 고른 대로 쓴다.
  }
}
