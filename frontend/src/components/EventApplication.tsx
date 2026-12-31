import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { BackLink } from "./BackLink";
import {
  getApplication,
  getApplicationRevisions,
  getApplicationTable,
  withdrawnByText,
  type ApplicationDetail,
  type ApplicationOperation,
  type ApplicationTable,
} from "../api/applications";
import { getMyPermissions } from "../api/operators";
import { getMe } from "../api/session";
import { OperationDrawer } from "./OperationDrawer";
import { ApplicationRevisionHistory } from "./ApplicationRevisions";
import { applicantBack } from "./applicantBack";
import { useCurrentApplicationId } from "./useCurrentApplicationId";
import { isApiError } from "../api/errors";
import { getEvent, type EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { EventWordsProvider } from "./EventWordsProvider";
import { eventWords } from "../api/eventWords";
import { answerLabel, formatAnswer } from "./answerDisplay";
import { applicantName, formatSubmittedAt } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { ParticipantDelete } from "./ParticipantDelete";
import { editBlocked, useEffectivePermissions, type EditNotice } from "./operatorAnswers";
import "./EventHome.css";
import "./ApplicationWithdraw.css";
import "./ApplicationChange.css";
import { changesBetween, highlightLines, highlightRange } from "./changeHighlight";
import { cameFromNotification } from "./notificationHref";
import type { DiffLine } from "./revisionDiff";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { SidePanel } from "./SidePanel";
import { StateStatus } from "./applicantTable/StateStatus";
import { rowState } from "./applicantTable/model";
import { FIELD_STATE_LABELS } from "./fieldState";
import "./EventApplication.css";
import { useSay } from "./eventWordsContext";

/**
 * One application with every answer. It has its own address under the participation screen, like
 * a task detail under the task list, so a refresh or a shared link reopens the same application.
 */
export function EventApplication() {
  const { eventId = "", applicationId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <Detail event={event} spaceName={spaceName} applicationId={applicationId} />}
    </EventScreen>
  );
}

/**
 * The same application as a 옆 창 over 참가 현황 (#1279): the list page shows it on a desktop when the
 * application was opened from the list or by its address. The event is the one the list already read.
 */
export function EventApplicationPanel() {
  const { eventId = "", applicationId = "" } = useParams();
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId), enabled: eventId.length > 0 });
  if (!event.data || !applicationId) return null;
  // Beside the list, outside EventScreen: the event's own words (반·교사 …) are given here (#1440).
  return (
    <EventWordsProvider words={eventWords(event.data.words, event.data.features?.includes("groups"))}>
      <Detail key={applicationId} event={event.data} applicationId={applicationId} panel />
    </EventWordsProvider>
  );
}

const STATE_LABEL = new Map(FIELD_STATE_LABELS);

/** 도착 상태와 조, one line under the name (#1279). Nothing for a cancelled or an older application. */
function StatusLine({ eventId, applicationId }: { eventId: string; applicationId: string }) {
  const t = useSay();
  const table = useQuery({
    queryKey: queryKeys.applicationTable(eventId),
    queryFn: ({ signal }) => getApplicationTable(eventId, signal),
  });
  const row = table.data?.rows.find((item) => item.applicationId === applicationId);
  if (!table.data || !row) return null;
  return (
    <p className="application-status">
      <StateStatus row={row} label={STATE_LABEL.get(rowState(row))!} />
      {table.data.groupVisible ? <span className="application-status__group">{row.group ? row.group.name : t`조 미배정`}</span> : null}
    </p>
  );
}

function Detail({
  event,
  spaceName,
  applicationId,
  panel = false,
}: {
  event: EventDetail;
  spaceName?: string;
  applicationId: string;
  panel?: boolean;
}) {
  const t = useSay();
  const navigate = useNavigate();
  const eventId = event.eventId;
  const listPath = `/events/${eventId}/participants`;
  const application = useQuery({
    queryKey: queryKeys.application(eventId, applicationId),
    // No abort signal (#859): this read records what the operator has seen and answers with what they
    // had seen before. Cancelling it (a quick remount) would start a second read that already counts as
    // seen and loses the highlight, so an in-flight read is always joined, never cut off.
    queryFn: () => getApplication(eventId, applicationId),
    retry: false,
  });
  const queryClient = useQueryClient();
  const seenId = application.data?.applicationId;
  const seenRevision = application.data?.revision;
  useEffect(() => {
    if (seenId === undefined || seenRevision === undefined) return;
    // The server recorded this read (#844): the table drops 수정됨 for this operator at once.
    queryClient.setQueryData<ApplicationTable>(queryKeys.applicationTable(eventId), (before) =>
      before && before.rows.some((row) => row.applicationId === seenId && row.seenRevision < seenRevision)
        ? {
            ...before,
            rows: before.rows.map((row) =>
              row.applicationId === seenId ? { ...row, seenRevision } : row,
            ),
          }
        : before,
    );
  }, [queryClient, eventId, seenId, seenRevision]);
  const nameAnswer = application.data?.answers.find((answer) => answer.systemKey === "NAME");
  const nameText = typeof nameAnswer?.value.text === "string" ? nameAnswer.value.text : null;
  const title = application.data ? applicantName(nameText) : "신청 내용";
  const superseded = application.data?.status === "SUPERSEDED";
  const currentId = useCurrentApplicationId(eventId, applicationId, superseded);
  const { effective } = useEffectivePermissions(eventId);
  const location = useLocation();
  const notice = (location.state as EditNotice | null)?.edited ?? null;
  // Opened from 현장 운영·조 편성·숙소 (I6 #348): the back arrow returns there.
  const back = applicantBack(location.state, eventId);
  // 신청 수정하기 (DEC-088): shown only when this operator can save it now.
  const mayEdit = application.data ? editBlocked(event, application.data, effective) === null : false;
  const changed = useChangeHighlight(
    eventId,
    applicationId,
    application.isFetchedAfterMount ? application.data : undefined,
  );
  // From a notification (#859): bring the first changed question into view once.
  const fromNotification = cameFromNotification(location.state);
  const firstChanged = application.data?.answers.find((answer) => changed.has(answer.fieldId))?.fieldId;
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!fromNotification || !firstChanged || scrolledFor.current === applicationId) return;
    scrolledFor.current = applicationId;
    document.getElementById(changeRowId(firstChanged))?.scrollIntoView?.({ block: "start" });
  }, [fromNotification, firstChanged, applicationId]);

  const body = (
      <div className="event-home">
        {application.data ? <StatusLine eventId={eventId} applicationId={applicationId} /> : null}
        {application.isPending ? <p>불러오는 중이에요.</p> : null}
        {application.isError ? <Failure error={application.error} onRetry={() => reloadQuery(application)} /> : null}
        {notice ? (
          <p className="withdrawn__notice" role="status">
            {notice === "saved"
              ? sentenceLines(t`고친 내용을 저장하고 참가자에게 알렸어요. 집계·조 편성·식수·숙소·엑셀에도 반영했어요.`)
              : notice === "added"
                ? "직접 추가한 참가자예요."
                : "바뀐 답이 없어 그대로 두었어요."}
          </p>
        ) : null}
        {application.data?.status === "WITHDRAWN" ? (
          <section className="withdrawn" aria-labelledby="withdrawn-status-title">
            <h2 id="withdrawn-status-title" className="withdrawn__title">
              취소 이력
            </h2>
            <p className="withdrawn__lead">
              {application.data.withdrawal?.withdrawnAt ? `${formatSubmittedAt(application.data.withdrawal.withdrawnAt)} 취소` : "취소됨"}
              {withdrawnByText(application.data.withdrawal)}
              {application.data.withdrawal?.reapplyBlocked ? " · 다시 신청 막음" : ""}
            </p>
            <p className="withdrawn__reason">사유: {application.data.withdrawal?.reason ?? "사유 없음"}</p>
            <p className="withdrawn__lead">
              {sentenceLines(t('집계·조 편성·체크인·엑셀 다운로드에서 빠져 있어요. 참가 현황의 "취소 이력"에서 되돌릴 수 있어요.'))}
            </p>
          </section>
        ) : null}
        {superseded ? (
          <p className="withdrawn__notice">
            수정 전의 신청이에요.{" "}
            {currentId && currentId !== applicationId ? (
              <Link to={`/events/${eventId}/participants/${currentId}`}>지금 신청 열기</Link>
            ) : (
              "최신 신청은 참가 현황에서 열어 주세요."
            )}
          </p>
        ) : null}
        {application.data ? (
          <OperationSection event={event} applicationId={applicationId} operation={application.data.operation} />
        ) : null}
        {application.data ? (
          <section className="event-home__answers" aria-labelledby="answers-title">
            <div className="event-home__applicants-head">
              <h2 id="answers-title">신청 내용</h2>
              <span className="event-home__applicant-time">{formatSubmittedAt(application.data.submittedAt)}</span>
              {mayEdit ? (
                <Link
                  className="scene-button scene-button--secondary scene-button--size-32"
                  to={`/events/${eventId}/participants/${applicationId}/edit`}
                >
                  신청 수정하기
                </Link>
              ) : null}
            </div>
            {application.data.answers.length === 0 ? <p>받은 답변이 없어요.</p> : null}
            <dl>
              {application.data.answers.map((answer) => {
                const line = changed.get(answer.fieldId);
                if (!line) {
                  return (
                    <div key={answer.fieldId}>
                      <dt>{answerLabel(answer)}</dt>
                      <dd>{formatAnswer(answer)}</dd>
                    </div>
                  );
                }
                return (
                  <div key={answer.fieldId} id={changeRowId(answer.fieldId)} className="application-change">
                    <dt>
                      {answerLabel(answer)}
                      <span className="application-change__tag">변경됨</span>
                    </dt>
                    <dd>
                      <ChangeBox line={line} />
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ) : null}
        {application.data ? <ApplicationRevisionHistory eventId={eventId} applicationId={applicationId} /> : null}
        {application.data && !superseded ? (
          <ParticipantDelete eventId={eventId} participantId={application.data.participantId} name={title} />
        ) : null}
      </div>
  );
  if (panel) {
    return (
      <SidePanel label={title} onClose={() => navigate(listPath)}>
        <div className="application-panel">
          <h2 className="side-panel__title">{title}</h2>
          {body}
        </div>
      </SidePanel>
    );
  }
  return (
    <OperatorShell
      title={title}
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={<BackLink to={back} label={back === listPath ? "신청자 목록" : "이전 화면"} />}
    >
      {body}
    </OperatorShell>
  );
}

function changeRowId(fieldId: string): string {
  return `changed-${fieldId}`;
}

/**
 * The questions changed since this operator last opened the participant's application (#859), by
 * field id. `fresh` is the detail as read on this screen (not cached from an earlier visit): its
 * first read fixes the range, so a refetch while the screen is open (that read already recorded the
 * revision as seen) keeps the highlight, and a later visit, which reads it as seen, shows the usual
 * answers.
 */
function useChangeHighlight(eventId: string, applicationId: string, fresh: ApplicationDetail | undefined): Map<string, DiffLine> {
  const [held, setHeld] = useState<{ applicationId: string; range: { from: number; to: number } | null; detail: ApplicationDetail } | null>(null);
  if (fresh && fresh.applicationId === applicationId && held?.applicationId !== applicationId) {
    setHeld({ applicationId, range: highlightRange(fresh), detail: fresh });
  }
  const range = held?.applicationId === applicationId ? held.range : null;
  const detail = range ? held?.detail : undefined;
  const revisions = useQuery({
    queryKey: queryKeys.applicationRevisions(eventId, applicationId),
    queryFn: ({ signal }) => getApplicationRevisions(eventId, applicationId, signal),
    enabled: range !== null,
    retry: false,
  });
  const baselineId = range ? revisions.data?.find((item) => item.revision === range.from)?.applicationId : undefined;
  const baseline = useQuery({
    queryKey: queryKeys.application(eventId, baselineId ?? ""),
    queryFn: ({ signal }) => getApplication(eventId, baselineId!, signal),
    enabled: baselineId !== undefined,
    retry: false,
  });
  return useMemo(() => {
    if (!range || !detail || !revisions.data || !baseline.data) return NO_CHANGES;
    return highlightLines(changesBetween(revisions.data, range.from, range.to), baseline.data, detail);
  }, [range, detail, revisions.data, baseline.data]);
}

const NO_CHANGES = new Map<string, DiffLine>();

/** 변경 전 / 변경 후 in the answer's place (Figma 266:36344): no strike-through, the new value in brand. */
function ChangeBox({ line }: { line: DiffLine }) {
  return (
    <div className="application-change__box">
      <div className="application-change__row application-change__row--before">
        <span className="application-change__label">변경 전</span>
        <span className="application-change__value">{line.before}</span>
      </div>
      <div className="application-change__divider" aria-hidden="true" />
      <div className="application-change__row application-change__row--after">
        <span className="application-change__label">변경 후</span>
        <span className="application-change__value">{line.after}</span>
      </div>
    </div>
  );
}

/**
 * 운영 메모 on the detail (#337, DEC-075): everyone who reads the detail sees it; 수정 opens the same
 * drawer as the table, fed by the table row (it carries the group and participant id).
 */
function OperationSection({
  event,
  applicationId,
  operation,
}: {
  event: EventDetail;
  applicationId: string;
  operation: ApplicationOperation;
}) {
  const eventId = event.eventId;
  const [open, setOpen] = useState(false);
  const table = useQuery({
    queryKey: queryKeys.applicationTable(eventId),
    queryFn: ({ signal }) => getApplicationTable(eventId, signal),
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const effective = permissions.data?.effective ?? [];
  const row = table.data?.rows.find((item) => item.applicationId === applicationId);
  const mayEdit =
    effective.includes("PARTICIPANT_WRITE") || Boolean(table.data?.groupVisible && effective.includes("GROUP_WRITE"));
  // The table row is fresher after a save from the drawer; the detail refetches behind it.
  const shown = row?.operation ?? operation;
  return (
    <section className="event-home__answers" aria-labelledby="operation-title">
      <div className="event-home__applicants-head">
        <h2 id="operation-title">운영 메모</h2>
        {shown.version > 0 && shown.updatedAt ? (
          <span className="event-home__applicant-time">
            {formatSubmittedAt(shown.updatedAt)}
            {shown.updatedByDisplayName ? ` · ${shown.updatedByDisplayName}` : ""}
          </span>
        ) : null}
        {mayEdit && row ? (
          <Button type="button" variant="secondary" size={32} onClick={() => setOpen(true)}>
            수정
          </Button>
        ) : null}
      </div>
      <p className="event-home__memo">{shown.memo || "아직 메모가 없어요."}</p>
      {open && row && table.data ? (
        <OperationDrawer
          eventId={eventId}
          eventStatus={event.lifecycleStatus}
          table={table.data}
          row={row}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return <p role="alert">신청을 찾을 수 없어요.</p>;
  if (isApiError(error, "FORBIDDEN")) return <p role="alert">이 신청을 볼 권한이 없어요.</p>;
  return (
    <>
      <p role="alert">불러오지 못했어요.</p>
      <RetryButton onClick={onRetry}>
        다시 시도
      </RetryButton>
    </>
  );
}
