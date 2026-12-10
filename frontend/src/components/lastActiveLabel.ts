/** 접속 중 lasts this long after the last recorded request (#955). */
export const ONLINE_WINDOW_MS = 5 * 60_000;

/**
 * Status text for an operator's last activity (#955): 접속 중 within 5 minutes, then n분 전,
 * n시간 전, n일 전, and 접속 기록 없음 when there is none. The server writes the time at most once a
 * minute, so minutes are the finest unit.
 */
export function lastActiveLabel(lastActiveAt: string | null | undefined, now: number): { online: boolean; text: string } {
  if (!lastActiveAt) return { online: false, text: "접속 기록 없음" };
  const at = Date.parse(lastActiveAt);
  if (Number.isNaN(at)) return { online: false, text: "접속 기록 없음" };
  const elapsed = now - at;
  if (elapsed < ONLINE_WINDOW_MS) return { online: true, text: "접속 중" };
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return { online: false, text: `${minutes}분 전` };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { online: false, text: `${hours}시간 전` };
  return { online: false, text: `${Math.floor(hours / 24)}일 전` };
}
