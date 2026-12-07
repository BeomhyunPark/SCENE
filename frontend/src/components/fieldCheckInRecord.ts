import type { RosterItem } from "../api/checkIns";
import { formatPublishedAt } from "./eventFormat";

/** "1월 15일 10:42 · Local staff · QR" (the year only when it is not this year, #656) for a check-in, a short line for a cancelled one. */
export function checkInRecord(item: RosterItem): string | null {
  if (item.checkIn?.status === "CHECKED_IN") {
    return [
      formatPublishedAt(item.checkIn.checkedInAt, new Date()),
      item.checkIn.checkedInByDisplayName ?? "",
      item.checkIn.method === "QR" ? "QR" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (item.checkIn?.status === "CANCELLED") return "체크인을 취소했어요";
  return null;
}