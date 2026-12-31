import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { isApiError } from "../../api/errors";
import { enabledFeatures } from "../../api/eventFeatures";
import type { EventDetail } from "../../api/events";
import { listTeams } from "../../api/teams";
import {
  conflictEditor,
  createNotice,
  getNotice,
  listNotices,
  NOTICE_BODY_MAX,
  NOTICE_PIN_LIMIT,
  NOTICE_TITLE_MAX,
  noticeCommand,
  patchNotice,
  pinLimitIds,
  audienceFromGroups,
  hasPicks,
  NO_PICKS,
  noticeGroups,
  noticePhotoUrl,
  type NoticeAudienceType,
  type NoticeGroup,
  type NoticeInput,
  type NoticePhotoInput,
  type NoticePicks,
  type OperatorNotice,
} from "../../api/notices";
import { reloadQuery } from "../../api/queryClient";
import { queryKeys } from "../../api/queryKeys";
import { Button } from "../Button";
import { EventScreen } from "../EventScreen";
import { NoticeShell } from "./EventNotices";
import { NoticePhotoField } from "./NoticePhotos";
import { NoticePolish } from "./NoticePolish";
import { NoticeReach, NoticeTargets, UnpaidChoice } from "./NoticeTargets";
import { noticesHref } from "./noticeCopy";
import { useNoticeAccess } from "./noticeAccess";
import { addSentence, type ScheduleNoticeDraftState } from "../scheduleNoticeDraft";
import "./Notices.css";
import { RetryButton } from "../RetryButton";
import { sentenceLines } from "../sentenceLines";
import { useSay } from "../eventWordsContext";

const EMPTY: NoticeInput = { title: "", body: "", important: false, pinned: false, audience: "EVERYONE", picks: NO_PICKS };
const GROUPS: { group: NoticeGroup; label: string }[] = [
  { group: "ALL", label: "참가자" },
  { group: "LEADERS", label: `조장` },
  { group: "STAFF", label: "운영진" },
];

/** State a write leaves for the detail screen: "N명에게 알렸어요". */
export type NoticeFlash = { notified?: number; saved?: "draft" | "edited" };

export function NoticeEditor() {
  const { eventId = "", noticeId } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <EditorBody key={noticeId ?? "new"} event={event} spaceName={spaceName} noticeId={noticeId} />}
    </EventScreen>
  );
}

function EditorBody({ event, spaceName, noticeId }: { event: EventDetail; spaceName?: string; noticeId?: string }) {
  const eventId = event.eventId;
  const access = useNoticeAccess(event);
  const stored = useQuery({
    queryKey: queryKeys.notice(eventId, noticeId ?? ""),
    queryFn: ({ signal }) => getNotice(eventId, noticeId!, signal),
    enabled: Boolean(noticeId),
  });
  const back = noticeId ? noticesHref(eventId, noticeId) : noticesHref(eventId);
  const title = noticeId ? "공지 수정하기" : "공지 쓰기";

  let content;
  if (noticeId && stored.isPending) content = <p className="notices__support">불러오는 중이에요.</p>;
  else if (noticeId && isApiError(stored.error, "RESOURCE_NOT_FOUND")) content = <Missing eventId={eventId} />;
  else if (noticeId && (stored.isError || !stored.data)) {
    content = (
      <div className="notices__retry">
        <p className="notices__support">불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(stored)}>
          다시 시도
        </RetryButton>
      </div>
    );
  } else if (!access.pending && !access.canWrite) {
    content = <p className="notices__note">{access.readOnlyNote}</p>;
  } else if (stored.data?.status === "ARCHIVED") {
    content = <p className="notices__note">{sentenceLines("보관한 공지는 고칠 수 없어요. 보관을 해제한 뒤 고쳐 주세요.")}</p>;
  } else {
    content = <NoticeForm event={event} notice={stored.data ?? null} />;
  }

  return (
    <NoticeShell event={event} spaceName={spaceName} title={title} back={back} backLabel={noticeId ? "공지" : "공지 목록"}>
      <div className="notices">{content}</div>
    </NoticeShell>
  );
}

function Missing({ eventId }: { eventId: string }) {
  return (
    <div className="notices__retry">
      <p className="notices__support">{sentenceLines("공지를 찾을 수 없어요. 다른 운영자가 지웠을 수 있어요.")}</p>
      <Link className="notices__link scene-press scene-press--text" to={noticesHref(eventId)}>
        공지 목록으로
      </Link>
    </div>
  );
}

type Failure =
  | { kind: "conflict"; editor: string | null; mine: { title: string; body: string } }
  | { kind: "pin"; ids: string[] }
  | { kind: "field"; field: string }
  | { kind: "forbidden" }
  | { kind: "archived" }
  | { kind: "state" }
  | { kind: "retry" };

function NoticeForm({ event, notice: loaded }: { event: EventDetail; notice: OperatorNotice | null }) {
  const eventId = event.eventId;
  // The notice as it was when 수정하기 opened (#674). A background refresh may bring a newer version into
  // the cache, but the form still holds the old text, so saving keeps this version and the server
  // answers with "먼저 고쳤어요". Only a conflict reload moves it forward.
  const [notice, setNotice] = useState(loaded);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // "공지도 올리기" from the schedule (C7): a new notice starts from the change draft. Nothing is saved yet.
  const location = useLocation();
  const scheduleDraft = notice ? null : ((location.state as Partial<ScheduleNoticeDraftState> | null)?.scheduleDraft ?? null);
  const initial: NoticeInput = notice
    ? {
        title: notice.title,
        body: notice.body,
        important: notice.important,
        pinned: notice.pinned,
        audience: notice.audience,
        picks: notice.picks,
        teamIds: notice.teamIds,
        photos: photosOf(eventId, notice),
      }
    : scheduleDraft
      ? { ...EMPTY, title: scheduleDraft.title, body: scheduleDraft.body }
      : EMPTY;
  const [value, setValue] = useState<NoticeInput>(initial);
  // Every box cleared (전체 off, or the last group off): nothing to send until a group is picked.
  const [noAudience, setNoAudience] = useState(false);
  const [notify, setNotify] = useState(false);
  const [pending, setPending] = useState<"publish" | "save" | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [missing, setMissing] = useState<"title" | "body" | null>(null);
  // Pinned count for the 고정 switch (pinnedCount is the whole event's, whatever the filter).
  const published = useQuery({
    queryKey: queryKeys.noticeList(eventId, "PUBLISHED-head"),
    queryFn: ({ signal }) => listNotices(eventId, { status: ["PUBLISHED"], limit: 10 }, signal),
  });
  const pinnedCount = published.data?.pinnedCount ?? 0;
  const isPublished = notice?.status === "PUBLISHED";
  const countsTowardPin = !(isPublished && notice?.pinned);
  const pinFull = pinnedCount >= NOTICE_PIN_LIMIT && countsTowardPin && !value.pinned;
  const contentChanged =
    notice !== null &&
    (value.title.trim() !== notice.title ||
      value.body.trim() !== notice.body ||
      value.important !== notice.important ||
      audienceChanged(notice, value) ||
      photosChanged(notice, value));

  const set = <K extends keyof NoticeInput>(key: K, next: NoticeInput[K]) => {
    setValue((current) => ({ ...current, [key]: next }));
    if (key === "title" || key === "body") setMissing(null);
  };

  // 골라 보내기 (DEC-178) narrows: 전체·참가자 already hold everyone, so a pick takes their place.
  function onPicks(picks: NoticePicks) {
    const groups = noAudience ? [] : noticeGroups(value.audience).filter((group) => group !== "ALL");
    const kept = hasPicks(value.picks) || value.audience !== "EVERYONE" ? groups : [];
    const next = audienceFromGroups(kept) ?? (hasPicks(picks) ? "PICKED" : null);
    setNoAudience(next === null);
    setValue((current) => ({ ...current, picks, ...(next ? { audience: next } : {}) }));
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notices(eventId) });
  }

  function onError(error: unknown) {
    if (isApiError(error, "CONCURRENT_MODIFICATION")) {
      setFailure({ kind: "conflict", editor: conflictEditor(error), mine: { title: value.title, body: value.body } });
      invalidate();
      // The 409 body is a summary without title or body: read the notice again and show it (#434 Follow-up 4).
      if (notice) {
        void queryClient
          .fetchQuery({ queryKey: queryKeys.notice(eventId, notice.noticeId), queryFn: () => getNotice(eventId, notice.noticeId) })
          .then((latest) => {
            setNotice(latest);
            setValue({
              title: latest.title,
              body: latest.body,
              important: latest.important,
              pinned: latest.pinned,
              audience: latest.audience,
              picks: latest.picks,
              teamIds: latest.teamIds,
              photos: photosOf(eventId, latest),
            });
            setNotify(false);
          })
          .catch(() => setFailure({ kind: "state" }));
      }
      return;
    }
    const ids = pinLimitIds(error);
    if (ids) {
      setFailure({ kind: "pin", ids });
      void reloadQuery(published);
      return;
    }
    if (isApiError(error, "VALIDATION_FAILED")) setFailure({ kind: "field", field: error.errors?.[0]?.field ?? "" });
    else if (isApiError(error, "FORBIDDEN")) setFailure({ kind: "forbidden" });
    else if (isApiError(error, "EVENT_ARCHIVED")) setFailure({ kind: "archived" });
    else if (isApiError(error, "INVALID_STATE_TRANSITION", "RESOURCE_NOT_FOUND")) setFailure({ kind: "state" });
    else setFailure({ kind: "retry" });
  }

  async function submit(mode: "publish" | "save") {
    const title = value.title.trim();
    const body = value.body.trim();
    if (!title) return setMissing("title");
    if (!body) return setMissing("body");
    if (noAudience) return;
    setFailure(null);
    setPending(mode);
    const input = { ...value, title, body };
    try {
      if (!notice) {
        const result = await createNotice(eventId, { ...input, publish: mode === "publish" });
        finish(result.notice, mode === "publish" ? { notified: result.notifiedCount } : { saved: "draft" });
        return;
      }
      const patch = changedKeys(notice, input);
      let current = notice;
      let notifiedCount = 0;
      if (Object.keys(patch).length > 0) {
        const result = await patchNotice(eventId, notice.noticeId, {
          ...patch,
          expectedVersion: notice.version,
          notify: isPublished && contentChanged && notify,
        });
        current = result.notice;
        notifiedCount = result.notifiedCount;
        // The patch is saved: move the form onto its version. If the publish below fails, the next try
        // must not send the same patch on the old version and meet a false "먼저 고쳤어요" (#1029).
        setNotice(result.notice);
      }
      if (mode === "publish" && current.status === "DRAFT") {
        const result = await noticeCommand(eventId, current.noticeId, "publish", current.version);
        finish(result.notice, { notified: result.notifiedCount });
        return;
      }
      finish(current, isPublished && notify && contentChanged ? { saved: "edited", notified: notifiedCount } : { saved: "edited" });
    } catch (error) {
      onError(error);
    } finally {
      setPending(null);
    }
  }

  function finish(saved: OperatorNotice, flash: NoticeFlash) {
    queryClient.setQueryData(queryKeys.notice(eventId, saved.noticeId), saved);
    invalidate();
    navigate(noticesHref(eventId, saved.noticeId), { replace: true, state: flash });
  }

  function onSubmit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    void submit(notice && notice.status !== "DRAFT" ? "save" : "publish");
  }

  // Enter in a text field must not submit the form: publishing notifies people, so only the button does (#675).
  function onKeyDown(key: KeyboardEvent<HTMLFormElement>) {
    if (key.key === "Enter" && key.target instanceof HTMLInputElement) key.preventDefault();
  }

  const pinnedTitles = failure?.kind === "pin" ? (published.data?.items ?? []).filter((item) => failure.ids.includes(item.noticeId)) : [];

  return (
    <form className="notice-form" onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate>
      {scheduleDraft ? (
        <p className="notice-form__from-schedule" role="status">
          {sentenceLines(addSentence(scheduleDraft.lead, "공지는 아직 올리지 않았어요."))}
        </p>
      ) : null}
      {failure?.kind === "conflict" ? (
        <div className="notice-form__alert" role="alert">
          <p>
            {sentenceLines(
              `${failure.editor ? `${failure.editor}님이` : "다른 운영자가"} 먼저 고쳤어요. 지금 내용을 다시 불러왔어요. 확인하고 다시 고쳐 주세요.`,
            )}
          </p>
          <details className="notice-form__mine">
            <summary>내가 쓴 내용 보기</summary>
            <p className="notice-text">{failure.mine.title}</p>
            <p className="notice-text">{failure.mine.body}</p>
          </details>
        </div>
      ) : null}
      <div className="notice-form__field">
        <label htmlFor="notice-title">제목</label>
        <input
          id="notice-title"
          value={value.title}
          maxLength={NOTICE_TITLE_MAX}
          autoComplete="off"
          aria-invalid={missing === "title"}
          aria-describedby={missing === "title" ? "notice-title-error" : undefined}
          onChange={(change) => set("title", change.target.value)}
        />
        {missing === "title" ? (
          <p id="notice-title-error" className="notice-form__error">
            제목을 적어 주세요.
          </p>
        ) : null}
      </div>
      <div className="notice-form__field">
        <label htmlFor="notice-body">내용</label>
        <textarea
          id="notice-body"
          value={value.body}
          maxLength={NOTICE_BODY_MAX}
          rows={7}
          aria-invalid={missing === "body"}
          aria-describedby="notice-body-count"
          onChange={(change) => set("body", change.target.value)}
        />
        <p id="notice-body-count" className="notice-form__hint">
          {missing === "body" ? <span className="notice-form__error">{"내용을 적어 주세요. "}</span> : null}
          {value.body.length.toLocaleString("ko-KR")} / {NOTICE_BODY_MAX.toLocaleString("ko-KR")}자 · 링크는 https://로 적어 주세요
        </p>
      </div>
      <NoticePolish
        eventId={eventId}
        value={value}
        audience={value.audience}
        disabled={pending !== null}
        onReplace={(next) => {
          setValue((current) => ({ ...current, title: next.title, body: next.body }));
          setMissing(null);
        }}
      />
      <NoticePhotoField value={value.photos ?? []} disabled={pending !== null} onChange={(photos) => set("photos", photos)} />
      <fieldset className="notice-form__field notice-form__audience">
        <legend>공개 대상</legend>
        <AudienceChoice
          value={noAudience ? null : value.audience}
          onChange={(audience) => {
            const picks = audience && noticeGroups(audience).includes("ALL") ? NO_PICKS : value.picks;
            const next = audience ?? (hasPicks(picks) ? "PICKED" : null);
            setNoAudience(next === null);
            setValue((current) => ({ ...current, picks, ...(next ? { audience: next } : {}) }));
          }}
        >
          <UnpaidChoice event={event} value={value.picks} onChange={onPicks} />
          <NoticeTeams event={event} value={value.teamIds ?? []} onChange={(teamIds) => set("teamIds", teamIds)} />
        </AudienceChoice>
        <NoticeTargets event={event} value={value.picks} onChange={onPicks} />
        <NoticeReach event={event} audience={noAudience ? null : value.audience} picks={value.picks} />
      </fieldset>
      <label className="notice-form__toggle">
        <input type="checkbox" checked={value.important} onChange={(change) => set("important", change.target.checked)} />
        <span>
          <strong>중요</strong>
          <span className="notice-form__hint">목록에서 강조해 보여 주고 알림도 '중요'로 보내요.</span>
        </span>
      </label>
      <label className="notice-form__toggle">
        <input
          type="checkbox"
          checked={value.pinned}
          disabled={pinFull}
          onChange={(change) => set("pinned", change.target.checked)}
        />
        <span>
          <strong>고정</strong>
          <span className="notice-form__hint">
            {sentenceLines(pinFull ? "고정은 3개까지예요. 다른 고정을 풀면 고정할 수 있어요." : "참가자 공지 맨 위에 둬요. 3개까지 고정해요.")}
          </span>
        </span>
      </label>
      {isPublished ? (
        <div className="notice-form__edited">
          <p className="notice-form__hint">고친 내용은 참가자에게 "수정됨"으로 보여요.</p>
          {contentChanged ? (
            <label className="notice-form__toggle">
              <input type="checkbox" checked={notify} onChange={(change) => setNotify(change.target.checked)} />
              <span>
                <strong>다시 알림</strong>
                <span className="notice-form__hint">{sentenceLines('중요한 정정이면 켜 주세요. 받는 사람에게 "공지 수정" 알림이 가요.')}</span>
              </span>
            </label>
          ) : null}
        </div>
      ) : null}
      {failure && failure.kind !== "conflict" ? (
        <div className="notice-form__alert" role="alert">
          <p>{sentenceLines(failureCopy(failure))}</p>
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
      <div className="notice-form__actions">
        {!notice || notice.status === "DRAFT" ? (
          <>
            <Button type="submit" variant="primary" size={40} loading={pending === "publish"} disabled={pending !== null || noAudience}>
              발행
            </Button>
            <Button
              type="button"
              variant="secondary"
              size={40}
              loading={pending === "save"}
              disabled={pending !== null || noAudience}
              onClick={() => void submit("save")}
            >
              초안으로 저장
            </Button>
          </>
        ) : (
          <Button type="submit" variant="primary" size={40} loading={pending === "save"} disabled={pending !== null || noAudience}>
            저장
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * 전체 + one box per group (#1218). 참가자 already holds the leaders, so 조장 shows checked and
 * locked under it. 전체 off, or the last box off, clears every box so any group can be picked next.
 */
function AudienceChoice({
  value,
  onChange,
  children,
}: {
  value: NoticeAudienceType | null;
  onChange: (audience: NoticeAudienceType | null) => void;
  /** 팀 (#1273): the event's teams, in the same row. */
  children?: ReactNode;
}) {
  const t = useSay();
  const groups = value ? noticeGroups(value) : [];
  const everyone = value === "EVERYONE";
  const toggle = (group: NoticeGroup, on: boolean) =>
    onChange(audienceFromGroups(on ? [...groups, group] : groups.filter((one) => one !== group)));
  return (
    <div className="notice-form__groups">
      <label className="notice-form__group">
        <input type="checkbox" checked={everyone} onChange={() => onChange(everyone ? null : "EVERYONE")} />
        <span>전체</span>
      </label>
      {GROUPS.map(({ group, label }) => {
        const covered = group === "LEADERS" && groups.includes("ALL");
        const checked = covered || groups.includes(group);
        return (
          <label key={group} className="notice-form__group">
            <input type="checkbox" checked={checked} disabled={covered} onChange={(change) => toggle(group, change.target.checked)} />
            <span>{t(label)}</span>
          </label>
        );
      })}
      {children}
    </div>
  );
}

function photosOf(eventId: string, notice: OperatorNotice): NoticePhotoInput[] {
  return notice.photoIds.map((photoId) => ({ photoId, url: noticePhotoUrl(eventId, notice.noticeId, photoId) }));
}

function photosChanged(notice: OperatorNotice, input: NoticeInput): boolean {
  const photos = input.photos ?? [];
  return photos.length !== notice.photoIds.length || photos.some((photo, index) => photo.photoId !== notice.photoIds[index]);
}

function audienceChanged(notice: OperatorNotice, input: NoticeInput): boolean {
  const ids = (picks: NoticePicks) => [...picks.items.map((one) => `${one.kind}:${one.id}`), String(picks.unpaid)].sort().join();
  return input.audience !== notice.audience || ids(input.picks) !== ids(notice.picks);
}

function changedKeys(notice: OperatorNotice, input: NoticeInput): Partial<NoticeInput> {
  const out: Partial<NoticeInput> = {};
  if (input.title !== notice.title) out.title = input.title;
  if (input.body !== notice.body) out.body = input.body;
  if (input.important !== notice.important) out.important = input.important;
  if (input.pinned !== notice.pinned) out.pinned = input.pinned;
  if (audienceChanged(notice, input)) {
    out.audience = input.audience;
    out.picks = input.picks;
  }
  const teams = input.teamIds ?? [];
  if (teams.length !== notice.teamIds.length || teams.some((one) => !notice.teamIds.includes(one))) out.teamIds = teams;
  if (photosChanged(notice, input)) out.photos = input.photos ?? [];
  return out;
}

/** 팀 (#1273): which teams also read the notice. The 준비팀 only, with teams on and made. */
function NoticeTeams({ event, value, onChange }: { event: EventDetail; value: string[]; onChange: (teamIds: string[]) => void }) {
  const on = enabledFeatures(event).has("teams") && !event.myTeamId;
  const teams = useQuery({
    queryKey: queryKeys.teams(event.eventId),
    queryFn: ({ signal }) => listTeams(event.eventId, signal),
    enabled: on,
  });
  const list = on ? (teams.data?.items ?? []) : [];
  return (
    <>
      {list.map((team) => (
        <label key={team.teamId} className="notice-form__group">
          <input
            type="checkbox"
            checked={value.includes(team.teamId)}
            onChange={(change) =>
              onChange(change.target.checked ? [...value, team.teamId] : value.filter((one) => one !== team.teamId))
            }
          />
          <span>{team.name}</span>
        </label>
      ))}
    </>
  );
}

function failureCopy(failure: Failure): string {
  if (failure.kind === "pin") return "고정은 3개까지예요. 다른 고정을 풀어 주세요.";
  if (failure.kind === "field") {
    if (failure.field === "title") return `제목은 ${NOTICE_TITLE_MAX}자까지 쓸 수 있어요.`;
    if (failure.field === "body") return `내용은 ${NOTICE_BODY_MAX.toLocaleString("ko-KR")}자까지 쓸 수 있어요.`;
    return "입력한 내용을 확인해 주세요.";
  }
  if (failure.kind === "forbidden") return "공지를 쓸 권한이 없어요.";
  if (failure.kind === "archived") return "보관한 행사라 공지를 쓸 수 없어요.";
  if (failure.kind === "state") return "공지 상태가 바뀌었어요. 목록에서 다시 열어 주세요.";
  return "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
