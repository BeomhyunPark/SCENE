import { useQuery } from "@tanstack/react-query";
import { badgeText } from "../api/operatorNotifications";
import { queryKeys } from "../api/queryKeys";
import { listSpaceNotifications } from "../api/spaceNotifications";
import { listMySpaces } from "../api/spaces";

/** How often the organization's unread count is read again while a screen is open and visible. */
const REFRESH_MS = 30_000;

/**
 * The organization's own notifications for the menu (#604). Only an OWNER receives them, so for
 * anyone else, or while the role is not known yet, this is `undefined` and the menu has no 알림.
 * The badge is read as one item of the list (its page carries the unread count). Inside an event
 * (`enabled` false) nothing is read.
 */
export function useOrgNotifications(enabled: boolean): { spaceId: string; badge: string | null } | undefined {
  // The same query and key as useCurrentSpace (the first space), read only outside an event.
  const { data: spaces } = useQuery({ queryKey: queryKeys.spaces, queryFn: listMySpaces, enabled });
  const space = spaces?.items[0];
  const owner = enabled && space?.role === "OWNER" ? space.spaceId : undefined;
  const { data } = useQuery({
    queryKey: queryKeys.spaceNotificationsBadge(owner ?? ""),
    queryFn: ({ signal }) => listSpaceNotifications(owner!, null, 1, signal),
    enabled: owner !== undefined,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
  if (!owner) return undefined;
  return { spaceId: owner, badge: data ? badgeText(data.unreadCount) : null };
}
