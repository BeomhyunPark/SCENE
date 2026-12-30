import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes, useParams } from "react-router";
import { isApiError } from "../../api/errors";
import { getParticipantNotice, markNoticeRead, participantNoticePhotoUrl, type ParticipantNotice } from "../../api/notices";
import { reloadQuery } from "../../api/queryClient";
import { noticeClock, noticeStamp } from "../notices/noticeCopy";
import { NoticePhotos } from "../notices/NoticePhotos";
import { NoticeText } from "../notices/NoticeText";
import "../notices/Notices.css";
import { EmptyNote } from "./HomeCard";
import { markReadInList, participantNoticeDetail, useParticipantNoticeList } from "./noticeQuery";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { RetryButton } from "../RetryButton";
import { LoadMoreButton } from "../LoadMoreButton";
import { BackLink } from "../BackLink";
import { sentenceLines } from "../sentenceLines";
import { useSay } from "../eventWordsContext";
import { NoticesSwitch, ParticipantQuestions } from "./ParticipantQuestions";

/** 공지 tab (`/participate/{eventId}/notices`, D4): the list, and a notice at `notices/{noticeId}`. */
export function NoticesTab() {
  return (
    <Routes>
      <Route index element={<NoticeListView />} />
      {/* 질문 (DEC-157) lives under the 공지 tab; the area is on only while home.features.questions is. */}
      <Route path="questions/*" element={<QuestionsArea />} />
      <Route path=":noticeId" element={<NoticeDetailView />} />
    </Routes>
  );
}

function QuestionsArea() {
  const { eventId, features } = useParticipantFeed();
  return features?.questions ? <ParticipantQuestions /> : <Navigate to={participantPath(eventId, "notices")} replace />;
}

function NoticeListView() {
  const { eventId } = useParticipantFeed();
  const list = useParticipantNoticeList(eventId);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="participant-tab" aria-labelledby="participant-notices-title">
      <h1 id="participant-notices-title" className="participant-tab__title">
        공지
      </h1>
      <NoticesSwitch current="notices" />
      {list.isPending ? <EmptyNote>불러오는 중이에요.</EmptyNote> : null}
      {list.isError && items.length === 0 ? (
        <div className="notices__retry">
          <EmptyNote>공지를 불러오지 못했어요.</EmptyNote>
          <RetryButton onClick={() => reloadQuery(list)}>
            다시 시도
          </RetryButton>
        </div>
      ) : null}
      {list.isSuccess && items.length === 0 ? <EmptyNote>{sentenceLines("아직 올라온 공지가 없어요. 공지가 올라오면 여기에 보여요.")}</EmptyNote> : null}
      {items.length > 0 ? (
        <ul className="notices__rows">
          {items.map((notice) => (
            <li key={notice.noticeId}>
              <ParticipantNoticeRow eventId={eventId} notice={notice} />
            </li>
          ))}
        </ul>
      ) : null}
      {list.hasNextPage ? (
        <LoadMoreButton loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
      ) : null}
    </section>
  );
}

export function ParticipantNoticeBadges({ notice }: { notice: ParticipantNotice }) {
  const t = useSay();
  if (!notice.unread && !notice.pinned && !notice.important && !notice.leadersOnly) return null;
  return (
    <span className="notice-badges">
      {notice.unread ? <span className="notice-badge notice-badge--new">새 공지</span> : null}
      {notice.pinned ? <span className="notice-badge notice-badge--pin">고정</span> : null}
      {notice.important ? <span className="notice-badge notice-badge--important">중요</span> : null}
      {notice.leadersOnly ? <span className="notice-badge notice-badge--audience">{t`조장 공지`}</span> : null}
    </span>
  );
}

export function ParticipantNoticeRow({ eventId, notice, compact = false }: { eventId: string; notice: ParticipantNotice; compact?: boolean }) {
  return (
    <Link
      className={`notice-row scene-press scene-press--row${notice.important ? " notice-row--important" : ""}`}
      to={participantPath(eventId, "notices", notice.noticeId)}
    >
      <ParticipantNoticeBadges notice={notice} />
      <span className="notice-row__title">{notice.title}</span>
      {compact ? null : <span className="notice-row__preview">{notice.bodyPreview}</span>}
      <span className="notice-row__meta">
        {noticeStamp(notice.publishedAt)}
        {notice.editedAt ? ` · 수정됨 ${noticeClock(notice.editedAt)}` : ""}
      </span>
    </Link>
  );
}

function NoticeDetailView() {
  const { noticeId = "" } = useParams();
  const { eventId, reportUnread } = useParticipantFeed();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: participantNoticeDetail(eventId, noticeId),
    queryFn: ({ signal }) => getParticipantNotice(noticeId, signal),
    ...participantCardQuery,
  });
  useSessionGuard(detail.error);
  // Reading does not mark it read (api.md): opening the notice does, once per notice.
  const marked = useRef<string | null>(null);
  const shown = detail.data?.noticeId;
  useEffect(() => {
    if (!shown || marked.current === shown) return;
    marked.current = shown;
    markNoticeRead(shown)
      .then(({ unreadCount }) => {
        // The 알림함 bell drops now, not at the next `updates` (B5 #463).
        reportUnread(unreadCount);
        markReadInList(queryClient, eventId, shown);
      })
      .catch(() => {
        // Not fatal: the next open tries again; "새 공지" stays until then.
        marked.current = null;
      });
  }, [shown, eventId, queryClient, reportUnread]);

  const back = <BackLink className="participant-tab__back" label="공지 목록" to={participantPath(eventId, "notices")} />;

  if (detail.isPending) {
    return (
      <section className="participant-tab">
        <EmptyNote>불러오는 중이에요.</EmptyNote>
      </section>
    );
  }
  if (isApiError(detail.error, "RESOURCE_NOT_FOUND")) {
    return (
      <section className="participant-tab" aria-labelledby="participant-notice-missing">
        <div className="participant-tab__head">
          {back}
          <h1 id="participant-notice-missing" className="participant-tab__title">
            공지를 볼 수 없어요
          </h1>
        </div>
        <EmptyNote>내린 공지이거나 열람 대상이 아니에요.</EmptyNote>
      </section>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <section className="participant-tab">
        <EmptyNote>공지를 불러오지 못했어요.</EmptyNote>
        <RetryButton onClick={() => reloadQuery(detail)}>
          다시 시도
        </RetryButton>
        {back}
      </section>
    );
  }
  const notice = detail.data;
  return (
    <article className="participant-tab notice-detail" aria-labelledby="participant-notice-title">
      <div className="participant-tab__head">
        {back}
        <h1 id="participant-notice-title" className="participant-tab__title notice-detail__title">
          {notice.title}
        </h1>
      </div>
      <ParticipantNoticeBadges notice={{ ...notice, unread: false }} />
      <p className="notice-detail__meta">
        {noticeStamp(notice.publishedAt)}
        {notice.editedAt ? ` · 수정됨 ${noticeClock(notice.editedAt)}` : ""}
      </p>
      <NoticeText text={notice.body} className="notice-text notice-detail__body" />
      <NoticePhotos urls={notice.photoIds.map((photoId) => participantNoticePhotoUrl(notice.noticeId, photoId))} />
    </article>
  );
}
