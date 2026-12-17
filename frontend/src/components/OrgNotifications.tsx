import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import type { OperatorNotification } from "../api/operatorNotifications";
import { isApiError } from "../api/errors";
import { reloadQuery, retryRead } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { listSpaceNotifications, markSpaceNotificationsRead, type SpaceNotificationReadBody } from "../api/spaceNotifications";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { Button } from "./Button";
import { FROM_NOTIFICATION } from "./notificationHref";
import { NotificationRow } from "./EventNotifications";
import { LoadMoreButton } from "./LoadMoreButton";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import "./EventNotifications.css";
import "./MenuPending.css";

/** Notification kind → the screen it opens. A kind missing here shows its text and cannot be opened. */
const ROUTES: Record<string, (id: string) => string> = {
  SPACE_EVENT_CREATED: (id) => `/events/${id}`,
  SPACE_MEMBER_JOINED: () => "/members",
  SPACE_MEMBER_LEFT: () => "/members",
};

function hrefOf(item: OperatorNotification): string | null {
  const route = Object.hasOwn(ROUTES, item.kind) ? ROUTES[item.kind] : undefined;
  return route && item.target.id ? route(item.target.id) : null;
}

/**
 * 알림 in the organization menu (#604): what happened in the organization, for its OWNER only — a
 * new event, a member who accepted an invitation, a member who left. Event notifications stay inside
 * each event. Same list as an event's: newest first, 모두 읽음, unread dot.
 */
export function OrgNotifications() {
  const { space, isPending: spacePending } = useCurrentSpace();
  const spaceId = space?.spaceId ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const owner = space?.role === "OWNER";
  const list = useInfiniteQuery({
    queryKey: queryKeys.spaceNotifications(spaceId),
    queryFn: ({ pageParam, signal }) => listSpaceNotifications(spaceId, pageParam, 30, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled: owner,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const unread = list.data?.pages[0]?.unreadCount ?? 0;

  const read = useMutation({
    mutationFn: (body: SpaceNotificationReadBody) => markSpaceNotificationsRead(spaceId, body),
    // Marking read again changes nothing, so a lost answer may be sent once more (#1030).
    retry: retryRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.spaceNotifications(spaceId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.spaceNotificationsBadge(spaceId) });
    },
  });

  function open(item: OperatorNotification) {
    const href = hrefOf(item);
    if (item.readAt === null) read.mutate({ notificationIds: [item.notificationId] });
    if (href) navigate(href, { state: FROM_NOTIFICATION });
  }

  const forbidden = list.isError && isApiError(list.error) && list.error.status === 403;
  return (
    <OperatorShell
      title="알림"
      spaceName={space?.name}
      framed
      action={
        owner && unread > 0 ? (
          <Button
            type="button"
            variant="secondary"
            size={40}
            disabled={read.isPending || items.length === 0}
            onClick={() => read.mutate({ upToSeq: items[0].seq })}
          >
            모두 읽음
          </Button>
        ) : undefined
      }
    >
      {spacePending ? (
        <p role="status" className="event-notifications">
          불러오는 중이에요.
        </p>
      ) : !owner || forbidden ? (
        // Only an OWNER has organization notifications; the menu hides 알림 for the others.
        <div className="menu-pending">
          <section className="menu-pending__card">
            <h2 className="menu-pending__title">조직 대표 관리자만 볼 수 있어요</h2>
            <Link className="menu-pending__link scene-press scene-press--text" to="/events">
              행사 목록으로
            </Link>
          </section>
        </div>
      ) : (
        <div className="event-notifications">
          {unread > 0 ? <p className="event-notifications__lead">읽지 않은 알림 {unread > 99 ? "99+" : unread}개</p> : null}
          {list.isPending ? (
            <p role="status">불러오는 중이에요.</p>
          ) : list.isError ? (
            <div className="event-notifications__empty" role="alert">
              <p>알림을 불러오지 못했어요.</p>
              <RetryButton onClick={() => reloadQuery(list)}>다시 시도</RetryButton>
            </div>
          ) : items.length === 0 ? (
            <p className="event-notifications__empty" role="status">
              {sentenceLines("아직 알림이 없어요. 새 행사가 생기거나 멤버가 들어오고 나가면 여기에 알려 드려요.")}
            </p>
          ) : (
            <ul className="event-notifications__list" aria-label="알림 목록">
              {items.map((item) => (
                <li key={item.notificationId}>
                  <NotificationRow item={item} href={hrefOf(item)} onOpen={() => open(item)} />
                </li>
              ))}
            </ul>
          )}
          {read.isError ? (
            <p className="event-notifications__error" role="alert">
              {sentenceLines("읽음으로 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.")}
            </p>
          ) : null}
          {list.hasNextPage ? <LoadMoreButton loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} /> : null}
        </div>
      )}
    </OperatorShell>
  );
}
