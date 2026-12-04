import { apiRequest } from "./client";
import { ApiError } from "./errors";
import { parseNotificationPage, type NotificationPage } from "./operatorNotifications";

/**
 * Organization notifications (#604): what happened in the organization, for its OWNER only. Same
 * item and page shape as an event's list; `important` and `count` are always false and 1 here.
 * Another role gets 403.
 */
export type SpaceNotificationReadBody = { notificationIds: string[] } | { upToSeq: number };

export function listSpaceNotifications(
  spaceId: string,
  before: number | null,
  limit = 30,
  signal?: AbortSignal,
): Promise<NotificationPage> {
  return apiRequest<unknown>(`/api/v1/operator/spaces/${spaceId}/notifications`, {
    query: { before: before ?? undefined, limit },
    signal,
  }).then(parseNotificationPage);
}

export function markSpaceNotificationsRead(spaceId: string, body: SpaceNotificationReadBody): Promise<number> {
  return apiRequest<unknown>(`/api/v1/operator/spaces/${spaceId}/notifications/read`, {
    method: "POST",
    body,
  }).then((value) => {
    if (typeof value !== "object" || value === null || typeof (value as { unreadCount?: unknown }).unreadCount !== "number") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return (value as { unreadCount: number }).unreadCount;
  });
}
