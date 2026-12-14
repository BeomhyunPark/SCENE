/**
 * A template's due date (DEC-127): `daysBefore` days before the first day, but never before today,
 * so a late start reads "오늘까지" rather than a date already gone. Null without a start date.
 */
export function templateDueDate(startDate: string | null, daysBefore: number, today: string): string | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const [year, month, day] = startDate.split("-").map(Number);
  const due = new Date(Date.UTC(year, month - 1, day - daysBefore)).toISOString().slice(0, 10);
  return due < today ? today : due;
}
