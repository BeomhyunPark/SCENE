import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { isApiError } from "../../api/errors";
import type { EventDetail } from "../../api/events";
import {
  conflictEditor,
  deleteNotice,
  getNotice,
  listNotices,
  noticeCommand,
  noticePhotoUrl,
  patchNotice,
  pinLimitIds,
  remindNotice,
  type NoticeCommand,
  type OperatorNotice,
} from "../../api/notices";
import { reloadQuery } from "../../api/queryClient";
import { queryKeys } from "../../api/queryKeys";
import { ButtonLink } from "../ButtonLink";
import { Button } from "../Button";
import { CopyButton } from "../CopyButton";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { EventScreen } from "../EventScreen";
import { RowMenu, type RowMenuItem } from "../RowMenu";
import { useEntryAddress } from "../useEntryAddress";
import { NoticeBadges, NoticeShell } from "./EventNotices";
import type { NoticeFlash } from "./NoticeEditor";
import {
  audienceLabel,
  noticesHref,
  noticeShareable,
  noticeShareText,
  noticeStamp,
  notifiedCopy,
  PIN_LIMIT_COPY,
  readsCopy,
} from "./noticeCopy";
import { useNoticeAccess } from "./noticeAccess";
import { NoticePhotos } from "./NoticePhotos";
import { NoticeText } from "./NoticeText";
import "./Notices.css";
import { RetryButton } from "../RetryButton";
import { sentenceLines } from "../sentenceLines";
import { useSay } from "../eventWordsContext";

const READS_REFRESH_MS = 30_000;

export function NoticeDetail() {
  const { eventId = "", noticeId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <DetailBody key={noticeId} event={event} spaceName={spaceName} noticeId={noticeId} />}
    </EventScreen>
  );
}

type Action = "publish" | "archive" | "unarchive" | "delete" | "pin" | "unpin" | "remind";

function DetailBody({ event, spaceName, noticeId }: { event: EventDetail; spaceName?: string; noticeId: string }) {
  const t = useSay();
  const eventId = event.eventId;
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  // #555: the share text ends with the event's one short address, the same one 주소·QR shows.
  const { address: shareAddress } = useEntryAddress(eventId);
  const access = useNoticeAccess(event);
  const notice = useQuery({
    queryKey: queryKeys.notice(eventId, noticeId),
    queryFn: ({ signal }) => getNotice(eventId, noticeId, signal),
    // D6: the read count grows without a notice write, so a visible detail with a count reads again
    // every 30 seconds (stops while the tab is hidden). Few operators look at it.
    refetchInterval: (query) => (query.state.data?.reads ? READS_REFRESH_MS : false),
  });
  const arrived = (location.state as NoticeFlash | null) ?? null;
  const [message, setMessage] = useState<string | null>(() => flashCopy(arrived));
  const [alert, setAlert] = useState<{ text: string; pinned?: string[] } | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  // One press per visit: the button leaves after it is used, so nobody gets the same push twice in a row.
  const [reminded, setReminded] = useState(false);
  const pinnedList = useQuery({
    queryKey: queryKeys.noticeList(eventId, "PUBLISHED-head"),
    queryFn: ({ signal }) => listNotices(eventId, { status: ["PUBLISHED"], limit: 10 }, signal),
    enabled: Boolean(alert?.pinned),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notices(eventId) });
  }

  async function run(action: Action, current: OperatorNotice) {
    setPending(action);
    setAlert(null);
    setMessage(null);
    try {
      if (action === "delete") {
        await deleteNotice(eventId, current.noticeId, current.version);
        queryClient.removeQueries({ queryKey: queryKeys.notice(eventId, current.noticeId) });
        invalidate();
        navigate(`${noticesHref(eventId)}?status=DRAFT`, { replace: true });
        return;
      }
      if (action === "pin" || action === "unpin") {
        const result = await patchNotice(eventId, current.noticeId, { expectedVersion: current.version, pinned: action === "pin" });
        queryClient.setQueryData(queryKeys.notice(eventId, current.noticeId), result.notice);
        setMessage(action === "pin" ? "고정했어요." : "고정을 풀었어요.");
      } else if (action === "remind") {
        const result = await remindNotice(eventId, current.noticeId);
        queryClient.setQueryData(queryKeys.notice(eventId, current.noticeId), result.notice);
        setReminded(true);
        setMessage(notifiedCopy(result.notifiedCount));
      } else {
        const result = await noticeCommand(eventId, current.noticeId, action as NoticeCommand, current.version);
        queryClient.setQueryData(queryKeys.notice(eventId, current.noticeId), result.notice);
        setMessage(commandCopy(result.result, result.notifiedCount));
      }
      invalidate();
    } catch (error) {
      const ids = pinLimitIds(error);
      if (ids) setAlert({ text: PIN_LIMIT_COPY, pinned: ids });
      else if (isApiError(error, "CONCURRENT_MODIFICATION")) {
        const editor = conflictEditor(error);
        setAlert({ text: `${editor ? `${editor}님이` : "다른 운영자가"} 먼저 고쳤어요. 지금 내용을 다시 불러왔어요. 확인하고 다시 눌러 주세요.` });
        invalidate();
      } else if (isApiError(error, "FORBIDDEN")) setAlert({ text: "공지를 바꿀 권한이 없어요." });
      else if (isApiError(error, "EVENT_ARCHIVED")) setAlert({ text: "보관한 행사라 공지를 바꿀 수 없어요." });
      else if (isApiError(error, "INVALID_STATE_TRANSITION", "RESOURCE_NOT_FOUND")) {
        setAlert({ text: "공지 상태가 바뀌었어요. 지금 상태를 다시 불러왔어요." });
        invalidate();
      } else setAlert({ text: "처리하지 못했어요. 잠시 후 다시 시도해 주세요." });
    } finally {
      setPending(null);
      setConfirm(null);
    }
  }

  let content;
  if (notice.isPending) content = <p className="notices__support">불러오는 중이에요.</p>;
  else if (isApiError(notice.error, "RESOURCE_NOT_FOUND")) {
    content = (
      <div className="notices__retry">
        <p className="notices__support">{sentenceLines("공지를 찾을 수 없어요. 다른 운영자가 지웠을 수 있어요.")}</p>
        <Link className="notices__link scene-press scene-press--text" to={noticesHref(eventId)}>
          공지 목록으로
        </Link>
      </div>
    );
  } else if (notice.isError || !notice.data) {
    content = (
      <div className="notices__retry">
        <p className="notices__support">불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(notice)}>
          다시 시도
        </RetryButton>
      </div>
    );
  } else {
    const current = notice.data;
    const pinnedTitles = alert?.pinned
      ? (pinnedList.data?.items ?? []).filter((item) => alert.pinned!.includes(item.noticeId))
      : [];
    // Managing the notice (수정하기, and 고정·보관·지우기 in the ⋯ menu) sits next to the title; the one thing to
    // do next with it (문구 복사 once published, 발행 for a draft, 보관 해제 when archived) is the button below.
    const menu: RowMenuItem[] = [];
    if (access.canWrite && current.status === "PUBLISHED") {
      menu.push({ label: current.pinned ? "고정 풀기" : "고정", onSelect: () => void run(current.pinned ? "unpin" : "pin", current) });
    }
    if (access.canWrite && current.status !== "ARCHIVED") menu.push({ label: "보관", onSelect: () => setConfirm("archive") });
    if (access.canWrite && current.status === "DRAFT") menu.push({ label: "지우기", danger: true, onSelect: () => setConfirm("delete") });
    const shareable = noticeShareable(current);
    const publishable = access.canWrite && current.status === "DRAFT";
    const unreadCount = current.reads ? current.reads.total - current.reads.read : 0;
    const remindable = access.canWrite && current.status === "PUBLISHED" && unreadCount > 0 && !reminded;
    const unarchivable = access.canWrite && current.status === "ARCHIVED";
    content = (
      <article className="notice-detail">
        <div className="notice-detail__head">
          <div className="notice-detail__heading">
            <NoticeBadges notice={current} />
            <h2 className="notice-detail__title">{current.title}</h2>
            <p className="notice-detail__meta">{metaLine(current)}</p>
          </div>
          {access.canWrite && current.status !== "ARCHIVED" ? (
            <div className="notice-detail__tools">
              <ButtonLink
                variant="secondary"
                size={40}
                disabled={pending !== null}
                to={noticesHref(eventId, current.noticeId, "edit")}
              >
                수정하기
              </ButtonLink>
              <RowMenu label="공지 더보기" items={menu} disabled={pending !== null} />
            </div>
          ) : null}
        </div>
        <NoticeText text={current.body} className="notice-text notice-detail__body" />
        <NoticePhotos compact urls={current.photoIds.map((photoId) => noticePhotoUrl(eventId, current.noticeId, photoId))} />
        <p className="notice-form__hint">받는 사람 · {t(audienceLabel(current)) || "없음"}</p>
        {message ? (
          <p className="notice-detail__message" role="status">
            {sentenceLines(message)}
          </p>
        ) : null}
        {alert ? (
          <div className="notice-form__alert" role="alert">
            <p>{sentenceLines(alert.text)}</p>
            {pinnedTitles.length > 0 ? (
              <ul className="notice-form__pinned">
                {pinnedTitles.map((item) => (
                  <li key={item.noticeId}>
                    <Link className="notices__link scene-press scene-press--text" to={noticesHref(eventId, item.noticeId)}>
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {access.readOnlyNote ? <p className="notices__note">{access.readOnlyNote}</p> : null}
        {shareable || remindable || publishable || unarchivable ? (
          <div className="notice-form__actions">
            {/* D5: text for the group chat. Reading the notice is enough; it writes nothing. */}
            {shareable ? (
              <CopyButton
                label="문구 복사"
                copy={noticeShareText(current, shareAddress ?? "")}
                disabled={pending !== null || !shareAddress}
              />
            ) : null}
            {remindable ? (
              <Button type="button" variant="secondary" size={40} loading={pending === "remind"} disabled={pending !== null} onClick={() => void run("remind", current)}>
                안 읽은 {unreadCount.toLocaleString("ko-KR")}명에게 다시 알리기
              </Button>
            ) : null}
            {publishable ? (
              <Button type="button" variant="primary" size={40} loading={pending === "publish"} disabled={pending !== null} onClick={() => void run("publish", current)}>
                발행
              </Button>
            ) : null}
            {unarchivable ? (
              <Button type="button" variant="secondary" size={40} loading={pending === "unarchive"} disabled={pending !== null} onClick={() => void run("unarchive", current)}>
                보관 해제
              </Button>
            ) : null}
          </div>
        ) : null}
        {confirm ? (
          <ConfirmDialog
            title={confirm === "delete" ? "초안을 지울까요?" : "공지를 보관할까요?"}
            onClose={() => {
              if (pending === null) setConfirm(null);
            }}
            dismiss="취소"
            dismissDisabled={pending !== null}
            actions={
              <>
                <DialogAction
                  variant={confirm === "delete" ? "danger" : "primary"}
                  loading={pending === confirm}
                  disabled={pending !== null}
                  onClick={() => void run(confirm, current)}
                >
                  {confirm === "delete" ? "지우기" : "보관"}
                </DialogAction>
              </>
            }
          >
            <p className="notices__support">
              {sentenceLines(
                confirm === "delete"
                  ? "지운 초안은 되돌릴 수 없어요."
                  : "참가자 목록과 행사 홈에서 사라져요. 보관 목록에서 다시 꺼낼 수 있어요.",
              )}
            </p>
          </ConfirmDialog>
        ) : null}
      </article>
    );
  }

  return (
    <NoticeShell event={event} spaceName={spaceName} title="공지" back={noticesHref(eventId)} backLabel="공지 목록">
      <div className="notices">{content}</div>
    </NoticeShell>
  );
}

function metaLine(notice: OperatorNotice): string {
  const parts: string[] = [];
  if (notice.createdByDisplayName) parts.push(`${notice.createdByDisplayName} 작성`);
  if (notice.publishedAt) parts.push(`발행 ${noticeStamp(notice.publishedAt)}`);
  else parts.push(`저장 ${noticeStamp(notice.updatedAt)}`);
  if (notice.editedAt) parts.push(`수정됨 ${noticeStamp(notice.editedAt)}`);
  const reads = readsCopy(notice.reads);
  if (reads) parts.push(reads);
  if (notice.archivedAt) parts.push(`보관 ${noticeStamp(notice.archivedAt)}`);
  if (notice.updatedByDisplayName && notice.updatedByDisplayName !== notice.createdByDisplayName) {
    parts.push(`마지막 변경 ${notice.updatedByDisplayName}`);
  }
  return parts.join(" · ");
}

function flashCopy(flash: NoticeFlash | null): string | null {
  if (!flash) return null;
  if (flash.saved === "edited" && flash.notified !== undefined) return `저장했어요. ${notifiedCopy(flash.notified)}`;
  if (flash.notified !== undefined) return `발행했어요. ${notifiedCopy(flash.notified)}`;
  if (flash.saved === "draft") return "초안으로 저장했어요.";
  if (flash.saved === "edited") return "저장했어요.";
  return null;
}

function commandCopy(result: string, notified: number): string {
  if (result === "PUBLISHED") return `발행했어요. ${notifiedCopy(notified)}`;
  if (result === "ALREADY_PUBLISHED") return "이미 발행한 공지예요.";
  if (result === "ARCHIVED") return "보관했어요. 참가자 화면에서도 내렸어요.";
  if (result === "ALREADY_ARCHIVED") return "이미 보관한 공지예요.";
  return "보관을 해제했어요.";
}
