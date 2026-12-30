/** Reading and showing a time of day typed by hand. Values are "HH:mm", as `<input type="time">` gives. */

const HALF_DAY = 12 * 60;

function toValue(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Every half hour of the day, for the list. */
export const HALF_HOURS: string[] = Array.from({ length: 48 }, (_, index) => toValue(index * 30));

/** "18:30" → "오후 6:30". */
export function timeLabel(value: string): string {
  const [hour, minute] = value.split(":");
  if (!hour || !minute) return "";
  return `${Number(hour) >= 12 ? "오후" : "오전"} ${Number(hour) % 12 || 12}:${minute}`;
}

/**
 * The times that typed text can mean, likeliest first; empty when it is not a time. Reads "18:30",
 * "1830", "오후 6:30", "6시 반", "6:30pm". An hour of 1–12 without 오전/오후 can mean both halves of
 * the day, so the other half comes second.
 */
export function readTypedTime(text: string): string[] {
  let rest = text.trim().toLowerCase().replace(/\s+/g, "");
  let half: "am" | "pm" | null = null;
  const mark = /^(오전|오후|am|pm)|(오전|오후|am|pm)$/.exec(rest);
  if (mark) {
    half = mark[0] === "오후" || mark[0] === "pm" ? "pm" : "am";
    rest = rest.replace(mark[0], "");
  }
  const match =
    /^(\d{1,2})(?::(\d{2}))?$/.exec(rest) ??
    /^(\d{1,2}?)(\d{2})$/.exec(rest) ??
    /^(\d{1,2})시(?:(\d{1,2})분?|(반))?$/.exec(rest);
  if (!match) return [];
  const hour = Number(match[1]);
  const minute = match[3] ? 30 : Number(match[2] ?? 0);
  if (hour > 23 || minute > 59) return [];
  if (half) {
    if (hour > 12) return half === "pm" ? [toValue(hour * 60 + minute)] : [];
    return [toValue((hour % 12) * 60 + minute + (half === "pm" ? HALF_DAY : 0))];
  }
  const first = hour * 60 + minute;
  if (hour === 0 || hour > 12 || match[1]!.length === 2 && match[1]!.startsWith("0")) return [toValue(first)];
  return [toValue(first), toValue((first + HALF_DAY) % (2 * HALF_DAY))];
}
