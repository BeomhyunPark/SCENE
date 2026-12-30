import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 결과 보고서 (DEC-183): the head counts of the event. `attended` is people checked in, 0 when no arrival was
 * recorded. `peopleCleared`: 개인정보 삭제 ran, so the counts are the kept ones, and what hung on a person
 * (fee payments, survey answers) is gone.
 */
export type EventReportCounts = { applied: number; attended: number; peopleCleared: boolean };

export function getEventReport(eventId: string, signal?: AbortSignal): Promise<EventReportCounts> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/report`, { signal }).then((value) => {
    const v = value as Partial<EventReportCounts> | null;
    if (typeof v?.applied !== "number" || typeof v.attended !== "number" || typeof v.peopleCleared !== "boolean") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return { applied: v.applied, attended: v.attended, peopleCleared: v.peopleCleared };
  });
}
