/**
 * The birth date of the exception path (DEC-120 §5): eight digits `YYYYMMDD` of a real day from
 * 1900-01-01 to today. The server checks the same and answers `VALIDATION_FAILED` (`birthDate`);
 * this copy only lets the screen say why before sending.
 */
export function birthDateProblem(value: string, today: Date = new Date()): string | null {
  if (!/^\d{8}$/.test(value)) return "생년월일 8자리를 넣어 주세요. 예: 20050315";
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  const limit = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (!real || year < 1900 || date.getTime() > limit) return "생년월일을 다시 확인해 주세요.";
  return null;
}

/** Keeps only digits, at most eight: `2005.03.15` and `2005-03-15` become `20050315`. */
export function birthDateInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, 8);
}

/**
 * How long a phone lock still lasts (DEC-078 §2: 5 minutes, 30 minutes, then 24 hours), from the
 * problem's `retryAfterSeconds`. Minutes below an hour, hours above.
 */
export function lockWait(retryAfterSeconds: unknown): string {
  const seconds = Number(retryAfterSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) return "잠시";
  if (seconds < 3600) return `${Math.ceil(seconds / 60)}분`;
  return `${Math.ceil(seconds / 3600)}시간`;
}
