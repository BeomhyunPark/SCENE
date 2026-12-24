import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import type { LifecycleStatus } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { CATEGORY_LABEL, getScheduleBoard, type ScheduleBoard, type ScheduleChanges, type ScheduleItem, type SchedulePublishResult } from "../api/schedule";
import { getSchedulePasteAvailable } from "../api/schedulePaste";
import { getMe } from "../api/session";
import { useOperatorUpdatesValue } from "./useOperatorUpdates";

/**
 * Shared by the 일정표 board and the item editor (C4). The board is read on entering, on window focus
 * (React Query's default), after each write, and when the operator `updates.schedule` (the working
 * copy's `boardVersion`, polled by the shell, I3) changes — so another operator's edit shows up.
 * The editor keeps its own draft; a reload there only refreshes the days, slots and conflict checks.
 */
export function useScheduleBoard(eventId: string) {
  const queryClient = useQueryClient();
  const version = useOperatorUpdatesValue(eventId)?.schedule;
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (version === undefined) return;
    if (seen.current !== undefined && seen.current !== version) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
    }
    seen.current = version;
  }, [eventId, version, queryClient]);
  return useQuery({
    queryKey: queryKeys.scheduleBoard(eventId),
    queryFn: ({ signal }) => getScheduleBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
}

/** Same way as 조 편성: the screen asks for my effective permissions and looks for SCHEDULE_WRITE. */
export function useScheduleWrite(eventId: string): { mayWrite: boolean; pending: boolean; mayWriteNotices: boolean } {
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  return {
    mayWrite: permissions.data?.effective.includes("SCHEDULE_WRITE") ?? false,
    /** "공지도 올리기" (C7) needs NOTICE_WRITE too. */
    mayWriteNotices: permissions.data?.effective.includes("NOTICE_WRITE") ?? false,
    pending: me.isPending || (permissions.isPending && Boolean(me.data?.userId)),
  };
}

/** 일정표 "AI로 만들기" (DEC-104, DEC-149): false when the server has no AI key, and the board shows no button. */
export function useSchedulePasteAvailable(): boolean {
  const available = useQuery({
    queryKey: queryKeys.schedulePaste,
    queryFn: ({ signal }) => getSchedulePasteAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return available.data === true;
}

/** Why this screen cannot write, or null. Reading is never blocked by the event state. */
export function writeBlocked(board: Pick<ScheduleBoard, "eventStatus" | "days">, mayWrite: boolean, pending: boolean): string | null {
  const status: LifecycleStatus = board.eventStatus;
  if (status === "ENDED") return "종료한 행사라 일정을 바꿀 수 없어요. 일정표는 볼 수 있어요.";
  if (status === "ARCHIVED") return "보관한 행사라 일정을 바꿀 수 없어요. 일정표는 볼 수 있어요.";
  if (pending) return null;
  if (!mayWrite) return "일정 쓰기 권한이 없어 일정표만 볼 수 있어요. 행사 Owner에게 권한을 요청해 주세요.";
  return null;
}

/** Failures every schedule write can meet. */
export function commonFailure(error: unknown): string | null {
  if (isApiError(error, "EVENT_ENDED")) return "종료한 행사라 저장하지 않았어요.";
  if (isApiError(error, "EVENT_ARCHIVED")) return "보관한 행사라 저장하지 않았어요.";
  if (isApiError(error, "FORBIDDEN")) return "일정 쓰기 권한이 없어 저장하지 않았어요.";
  if (isApiError(error, "NETWORK_ERROR", "UNEXPECTED") || (isApiError(error) && error.status >= 500)) {
    return "결과를 확인하지 못했어요. 일정표를 다시 불러왔으니 바꾼 내용이 맞는지 확인해 주세요.";
  }
  return null;
}

export function categoryLabel(item: Pick<ScheduleItem, "category">): string {
  return CATEGORY_LABEL[item.category];
}

/** "09:30–11:00", "22:00–00:30 (다음 날)", or "09:30". */
export function itemTime(item: Pick<ScheduleItem, "startTime" | "endTime" | "endsNextDay">): string {
  if (!item.endTime) return item.startTime;
  return `${item.startTime}–${item.endTime}${item.endsNextDay ? " (다음 날)" : ""}`;
}

/** "추가 2 · 삭제 1": only the kinds that changed, so the line carries no zeros. */
export function countsLine(added: number, changed: number, removed: number): string {
  const parts: string[] = [];
  if (added > 0) parts.push(`추가 ${added}`);
  if (changed > 0) parts.push(`변경 ${changed}`);
  if (removed > 0) parts.push(`삭제 ${removed}`);
  return parts.join(" · ");
}

export function changesLine(changes: ScheduleChanges): string {
  return countsLine(changes.added.length, changes.changed.length, changes.removed.length);
}

/** The short report after a publish ("공개 결과를 짧게"). */
export function publishedText(result: SchedulePublishResult, notify: boolean, lead: string): string {
  if (result.result === "ALREADY_PUBLISHED") return `${lead} 공개한 내용과 같아 새로 공개하지 않았어요.`;
  const notified = notify ? ` · 알림 ${result.notifiedCount}명` : " · 알림 보내지 않음";
  const counts = changesLine(result.changes);
  return counts ? `${lead} ${counts}${notified}` : `${lead}${notified.replace(/^ · /, " ")}`;
}
