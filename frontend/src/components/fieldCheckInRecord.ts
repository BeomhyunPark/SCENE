import type { RosterItem } from "../api/checkIns";
import { formatPublishedAt } from "./eventFormat";

/** "떠남 1월 16일 13:05 · Local staff" (#964) while a departure is recorded, else the arrival record. */
export function departureRecord(item: RosterItem): string | null {
  const departure = item.departure;
  if (departure?.status !== "DEPARTED" || !departure.departedAt) return null;
  return [
    `떠남 ${formatPublishedAt(departure.departedAt, new Date())}`,
    departure.departedByDisplayName ?? "",
    departure.method === "QR" ? "QR" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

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