import { apiRequest } from "./client";
import { ApiError } from "./errors";

/** 집회장 큰 화면 (DEC-186, backend/docs/api.md "집회장 큰 화면"): what the hall sees of one schedule item. */
export type HallScreen = {
  title: string;
  /** "19:30", as the timetable says it. */
  start: string;
  end: string | null;
  /** Epoch ms; null while the event has no dates. */
  startsAt: number | null;
  eventName: string;
  spaceName: string;
  /** The saved design's version, 0 for none: an open screen reads the design again when it changes. */
  designVersion: number;
  /** The server's clock minus this device's. */
  clockOffset: number;
};

export async function getHallScreen(eventId: string, itemId: string, signal?: AbortSignal): Promise<HallScreen> {
  const value = await apiRequest<Record<string, unknown> | null>(`/api/v1/operator/events/${eventId}/schedule/items/${itemId}/hall-screen`, { signal });
  if (!value || typeof value.title !== "string" || typeof value.startTime !== "string") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  const time = (at: unknown) => (typeof at === "string" ? Date.parse(at) : Number.NaN);
  const startsAt = time(value.startsAt);
  const serverTime = time(value.serverTime);
  return {
    title: value.title,
    start: value.startTime,
    end: typeof value.endTime === "string" ? value.endTime : null,
    startsAt: Number.isNaN(startsAt) ? null : startsAt,
    eventName: typeof value.eventName === "string" ? value.eventName : "",
    spaceName: typeof value.spaceName === "string" ? value.spaceName : "",
    designVersion: typeof value.designVersion === "number" ? value.designVersion : 0,
    clockOffset: Number.isNaN(serverTime) ? 0 : serverTime - Date.now(),
  };
}
