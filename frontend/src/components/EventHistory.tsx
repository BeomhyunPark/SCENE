import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import { listHistory, type HistoryEntry } from "../api/history";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { ApplicantFrom } from "./applicantBack";
import { LoadMoreButton } from "./LoadMoreButton";
import { RetryButton } from "./RetryButton";
import { formatPublishedAt } from "./eventFormat";
import { EventScreen } from "./EventScreen";
import { HISTORY_FILTERS, historyAction, historyActor, historyCategory, historyHref } from "./eventHistory";
import { OperatorShell } from "./OperatorShell";
import { NO_ANSWER } from "./revisionDiff";
import "./EventHistory.css";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/**
 * 기록 (I7 #280, DEC-094): who changed what and when in this event, newest first. Read only; a line
 * opens the person, the notice or the published screen. The filter lives in the address so the
 * back arrow of a 신청 상세 returns to the same list.
 */
export function EventHistory() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <Body event={event} spaceName={spaceName} />}</EventScreen>;
}

function Body({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const t = useSay();
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const category = historyCategory(search.get("category"));
  const list = useInfiniteQuery({
    queryKey: queryKeys.history(eventId, category),
    queryFn: ({ pageParam, signal }) => listHistory(eventId, category, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const forbidden = isApiError(list.error) && list.error.status === 403;
  const from: ApplicantFrom = { from: `${location.pathname}${location.search}` };

  return (
    <OperatorShell title="기록" spaceName={spaceName} eventName={event.name} eventHref={eventHref} framed>
      <div className="event-history">
        {forbidden ? (
          <div className="event-history__empty" role="status">
            <p>{sentenceLines("기록을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}</p>
          </div>
        ) : (
          <>
            <div className="event-history__filters" role="group" aria-label="기록 거르기">
              {HISTORY_FILTERS.map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  className="event-history__filter scene-press scene-press--chip"
                  aria-pressed={category === value}
                  onClick={() => setSearch(value ? { category: value } : {}, { replace: true })}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            {list.isPending ? (
              <p role="status">불러오는 중이에요.</p>
            ) : list.isError ? (
              <div className="event-history__empty" role="alert">
                <p>기록을 불러오지 못했어요.</p>
                <RetryButton onClick={() => reloadQuery(list)}>다시 시도</RetryButton>
              </div>
            ) : items.length === 0 ? (
              <p className="event-history__empty" role="status">
                아직 기록이 없어요.
              </p>
            ) : (
              <ul className="event-history__list" aria-label="기록 목록">
                {items.map((entry) => (
                  <li key={entry.entryId}>
                    <HistoryRow entry={entry} href={historyHref(eventId, entry)} from={from} />
                  </li>
                ))}
              </ul>
            )}
            {list.hasNextPage ? (
              <LoadMoreButton loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
            ) : null}
          </>
        )}
      </div>
    </OperatorShell>
  );
}

function HistoryRow({ entry, href, from }: { entry: HistoryEntry; href: string | null; from: ApplicantFrom }) {
  const t = useSay();
  const content = (
    <span className="event-history__text">
      <span className="event-history__what">
        {entry.participant ? <strong className="event-history__name">{entry.participant.name ?? "이름 없음"} </strong> : null}
        {historyAction(entry, t)}
      </span>
      {entry.kind === "APPLICATION_REVISED"
        ? entry.changes.map((change, index) => {
            const values = change.from === null || change.to === null ? null : `${change.from || NO_ANSWER} → ${change.to || NO_ANSWER}`;
            return (
              <span key={index} className="event-history__change" title={values ?? undefined}>
                <span className="event-history__change-label">{change.label}</span>
                {values}
              </span>
            );
          })
        : null}
      <span className="event-history__meta">
        {historyActor(entry)} ·{" "}
        <time dateTime={entry.occurredAt}>{formatPublishedAt(entry.occurredAt, new Date())}</time>
      </span>
    </span>
  );
  if (!href) return <div className="event-history__item">{content}</div>;
  return (
    <Link className="event-history__item scene-press scene-press--row scene-press--inset" to={href} state={from}>
      {content}
    </Link>
  );
}
