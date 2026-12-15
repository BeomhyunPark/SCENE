import type { ActivationBlock } from "../api/lifecycle";
import { monthDay } from "./taskMonth";

/**
 * Whether 행사 운영 시작 can be pressed today (DEC-111 §3·§8): from the first event day through the last,
 * in the event zone (DEC-131). The screen predicts it only to show the button; the server decides on the press and
 * its `reason` (`activationBlock`) wins when the two disagree. `today` is `YYYY-MM-DD` (`localDate`).
 */
export function predictActivationBlock(
  event: { startDate: string | null; endDate: string | null },
  today: string,
): ActivationBlock | null {
  if (!event.startDate) return { reason: "NO_START_DATE" };
  if (today < event.startDate) return { reason: "BEFORE_START_DATE", startDate: event.startDate };
  if (event.endDate && today > event.endDate) return { reason: "AFTER_END_DATE", endDate: event.endDate };
  return null;
}

/** One line for a blocked start, in the DEC-111 §8 words. */
export function activationBlockText(block: ActivationBlock): string {
  if (block.reason === "NO_START_DATE") return "행사 날짜를 먼저 정해 주세요.";
  if (block.reason === "BEFORE_START_DATE") return `${monthDay(block.startDate)}부터 시작할 수 있어요.`;
  return "행사 기간이 지났어요. 행사를 종료해 주세요.";
}
