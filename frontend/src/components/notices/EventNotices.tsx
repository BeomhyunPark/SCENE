import { useState, type ReactNode } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import { BackLink } from "../BackLink";
import type { EventDetail } from "../../api/events";
import { isApiError } from "../../api/errors";
import { listNotices, NOTICE_PIN_LIMIT, patchNotice, pinLimitIds, type NoticeStatus, type OperatorNotice } from "../../api/notices";
import { reloadQuery } from "../../api/queryClient";
import { queryKeys } from "../../api/queryKeys";
import { ButtonLink } from "../ButtonLink";
import { EventScreen } from "../EventScreen";
import { PinIcon, PlusIcon } from "../Icon";
import { IconButton } from "../IconButton";
import { OperatorShell } from "../OperatorShell";
import { audienceLabel, noticesHref, noticeStamp, PIN_LIMIT_COPY, readsCopy } from "./noticeCopy";
import { useNoticeAccess } from "./noticeAccess";
import "./Notices.css";
import { RetryButton } from "../RetryButton";
import { LoadMoreButton } from "../LoadMoreButton";
import { sentenceLines } from "../sentenceLines";
import { useSay } from "../eventWordsContext";

const FILTERS: { status: NoticeStatus; label: string; empty: string }[] = [
  { status: "PUBLISHED", label: "발행", empty: "발행한 공지가 없어요." },
  { status: "DRAFT", label: "초안", empty: "저장한 초안이 없어요." },
  { status: "ARCHIVED", label: "보관", empty: "보관한 공지가 없어요." },
];

/** The operator frame every notice screen shares: the event menus and, below the list, a back arrow. */
export function NoticeShell({
  event,
  spaceName,
  title,
  back,
  backLabel,
  children,
}: {
  event: EventDetail;
  spaceName?: string;
  title: string;
  /** Where ← goes and what it reads; none on the notice list, a sidebar menu (#873). */
  back?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  const eventHref = `/events/${event.eventId}`;
  return (
    <OperatorShell
      title={title}
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
      leading={back && backLabel ? <BackLink to={back} label={backLabel} /> : undefined}
    >
      {children}
    </OperatorShell>
  );
}

export function EventNotices() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <NoticeList event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function NoticeList({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const [search, setSearch] = useSearchParams();
  const filter = FILTERS.find((item) => item.status === search.get("status")) ?? FILTERS[0];
  const access = useNoticeAccess(event);
  // Read on entry, on window focus (React Query default) and after every write (invalidation).
  const notices = useInfiniteQuery({
    queryKey: queryKeys.noticeList(eventId, filter.status),
    queryFn: ({ pageParam, signal }) => listNotices(eventId, { status: [filter.status], before: pageParam, limit: 30 }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items = notices.data?.pages.flatMap((page) => page.items) ?? [];
  const pinnedCount = notices.data?.pages[0]?.pinnedCount ?? 0;
  const queryClient = useQueryClient();
  const [pinning, setPinning] = useState<string | null>(null);
  const [pinLine, setPinLine] = useState<{ text: string; failed: boolean } | null>(null);

  // 고정·고정 풀기 right on the list, the same request the detail's ⋯ menu sends.
  async function togglePin(notice: OperatorNotice) {
    const pin = !notice.pinned;
    setPinning(notice.noticeId);
    setPinLine(null);
    try {
      const result = await patchNotice(eventId, notice.noticeId, { expectedVersion: notice.version, pinned: pin });
      queryClient.setQueryData(queryKeys.notice(eventId, notice.noticeId), result.notice);
      setPinLine({ text: pin ? "고정했어요." : "고정을 풀었어요.", failed: false });
    } catch (error) {
      let text = "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
      if (pinLimitIds(error)) text = PIN_LIMIT_COPY;
      else if (isApiError(error, "CONCURRENT_MODIFICATION")) text = "다른 운영자가 먼저 고쳤어요. 목록을 다시 불러왔어요.";
      else if (isApiError(error, "FORBIDDEN")) text = "공지를 바꿀 권한이 없어요.";
      else if (isApiError(error, "EVENT_ARCHIVED")) text = "보관한 행사라 공지를 바꿀 수 없어요.";
      setPinLine({ text, failed: true });
    } finally {
      setPinning(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.notices(eventId) });
    }
  }
  const pinnable = access.canWrite && filter.status === "PUBLISHED";

  return (
    <NoticeShell event={event} spaceName={spaceName} title="공지">
      <div className="notices">
        <div className="notices__head">
          {/* Only the pinned count; who sees a notice is chosen per notice (#495). */}
          <p className="notices__support">고정 {pinnedCount}/3</p>
          {access.canWrite ? (
            <ButtonLink variant="primary" size={40} to={noticesHref(eventId, "new")}>
              <PlusIcon />
              공지 쓰기
            </ButtonLink>
          ) : null}
        </div>
        {access.readOnlyNote ? <p className="notices__note">{access.readOnlyNote}</p> : null}
        <div className="notices__filters" role="group" aria-label="공지 거르기">
          {FILTERS.map((item) => (
            <button
              key={item.status}
              type="button"
              className="notices__filter scene-press scene-press--chip"
              aria-pressed={item.status === filter.status}
              onClick={() => setSearch(item.status === "PUBLISHED" ? {} : { status: item.status }, { replace: true })}
            >
              {item.label}
            </button>
          ))}
        </div>
        {pinLine ? (
          <p className={pinLine.failed ? "notices__note" : "notices__support"} role={pinLine.failed ? "alert" : "status"}>
            {sentenceLines(pinLine.text)}
          </p>
        ) : null}
        {notices.isPending ? <p className="notices__support">불러오는 중이에요.</p> : null}
        {notices.isError ? (
          <div className="notices__retry">
            <p className="notices__support">불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(notices)}>
              다시 시도
            </RetryButton>
          </div>
        ) : null}
        {notices.isSuccess && items.length === 0 ? <p className="notices__empty">{filter.empty}</p> : null}
        {items.length > 0 ? (
          <ul className="notices__rows">
            {items.map((notice) => (
              <li key={notice.noticeId} className={pinnable ? "notices__row--pinnable" : undefined}>
                <NoticeRow eventId={eventId} notice={notice} pinShown={pinnable} />
                {pinnable ? (
                  <IconButton
                    className={`notice-row__pin${notice.pinned ? " notice-row__pin--on" : ""}`}
                    variant="tertiary"
                    size={40}
                    label={`${notice.title} ${notice.pinned ? "고정 풀기" : "고정"}`}
                    icon={<PinIcon filled={notice.pinned} />}
                    disabled={pinning !== null || (!notice.pinned && pinnedCount >= NOTICE_PIN_LIMIT)}
                    onClick={() => void togglePin(notice)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {notices.hasNextPage ? (
          <LoadMoreButton loading={notices.isFetchingNextPage} onClick={() => void notices.fetchNextPage()} />
        ) : null}
      </div>
    </NoticeShell>
  );
}

export function NoticeBadges({
  notice,
  pinShown = false,
}: {
  notice: Pick<OperatorNotice, "pinned" | "important" | "audience" | "picks" | "status">;
  /** The row already shows the pin button, so the 고정 badge would say it twice. */
  pinShown?: boolean;
}) {
  const t = useSay();
  return (
    <span className="notice-badges">
      {notice.pinned && notice.status === "PUBLISHED" && !pinShown ? <span className="notice-badge notice-badge--pin">고정</span> : null}
      {notice.important ? <span className="notice-badge notice-badge--important">중요</span> : null}
      {/* 기본 대상(전체)은 붙이지 않는다: 제목 앞 "전체"가 "전체 첫째 날 …"처럼 읽혔다(#483). */}
      {notice.audience !== "EVERYONE" && audienceLabel(notice) ? <span className="notice-badge notice-badge--audience">{t(audienceLabel(notice))}</span> : null}
      {notice.status === "DRAFT" ? <span className="notice-badge">초안</span> : null}
      {notice.status === "ARCHIVED" ? <span className="notice-badge">보관</span> : null}
    </span>
  );
}

function NoticeRow({ eventId, notice, pinShown }: { eventId: string; notice: OperatorNotice; pinShown: boolean }) {
  const when =
    notice.status === "DRAFT"
      ? `저장 ${noticeStamp(notice.updatedAt)}`
      : notice.publishedAt
        ? `발행 ${noticeStamp(notice.publishedAt)}`
        : `보관 ${noticeStamp(notice.archivedAt)}`;
  return (
    <Link className={`notice-row scene-press scene-press--row${notice.important ? " notice-row--important" : ""}`} to={noticesHref(eventId, notice.noticeId)}>
      <NoticeBadges notice={notice} pinShown={pinShown} />
      <span className="notice-row__title">{notice.title}</span>
      <span className="notice-row__preview">{notice.body}</span>
      <span className="notice-row__meta">
        {when}
        {notice.editedAt ? ` · 수정됨 ${noticeStamp(notice.editedAt)}` : ""}
        {notice.reads ? ` · ${readsCopy(notice.reads)}` : ""}
      </span>
    </Link>
  );
}
