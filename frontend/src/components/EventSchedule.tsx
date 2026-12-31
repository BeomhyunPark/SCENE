import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { BackLink } from "./BackLink";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import {
  AUDIENCE_LABEL,
  conflictReason,
  diffInput,
  inputOf,
  itemLine,
  outOfPeriodIdsOf,
  publishSchedule,
  updateScheduleItem,
  type ScheduleBoard,
  type ScheduleItem,
} from "../api/schedule";
import { Button } from "./Button";
import { PlusIcon, SparkleIcon } from "./Icon";
import "./AiButton.css";
import { SegmentedControl, type SegmentedOption } from "./SegmentedControl";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { eventContext, formatPublishedAt } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { categoryLabel, commonFailure, countsLine, itemTime, publishedText, useScheduleBoard, useSchedulePasteAvailable, useScheduleWrite, writeBlocked } from "./scheduleAccess";
import { initialDay, scheduleNowNext } from "./participant/scheduleNow";
import { GridClock, KoreaTimeTag, OtherClock } from "./KoreaTime";
import { fromLocalGrid, koreaDays, onLocalGrid, otherClock } from "./koreaClock";
import { LocalTimeTag } from "./LocalTimeTag";
import { draftAfterPublish, withDraftOutcome, readBeforePublish, type ScheduleNoticeDraftState } from "./scheduleNoticeDraft";
import { Timetable, type PickedSpot, type TimetableColumn } from "./Timetable";
import { useWideTimetable } from "./useWideTimetable";
import { clockOf, DAY_MINUTES, isPast, nowLineMinute, nowOnDay, zonedClock } from "./timetable";
import { useMinuteClock } from "./useMinuteClock";
import "./EventGroups.css";
import { EventDatesInline } from "./EventDatesInline";
import "./EventSchedule.css";
import { RetryButton } from "./RetryButton";
import { ScheduleItemPopover, type ItemRequest } from "./ScheduleItemPopover";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

export type ScheduleNotice = { tone: "success" | "info" | "error"; text: string };

/**
 * 일정표 (C4, DEC-081, #466). A timetable: hour labels on the left and each item as long as it lasts. On an
 * event day a line marks the current time (event time zone) with 지금·다음 on the items, and finished
 * items go quiet. Phones show one day under day tabs; wide screens show every day side by side. One 공개
 * button for the whole board. Each item opens in a popover (#1113), where "저장하고 바로 공개" is one
 * request. The board is the working copy; participants see only what is published.
 */
export function EventSchedule() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <ScheduleFrame event={event} spaceName={spaceName} />}</EventScreen>;
}

/** The operator frame shared with the item editor. */
export function ScheduleShell({
  event,
  spaceName,
  back,
  board = false,
  title = "일정표",
  children,
}: {
  event: EventDetail;
  spaceName?: string;
  /** Where ← goes; none on the timetable itself, a sidebar menu (#873). */
  back?: string;
  /** The timetable itself, which may use the full width on desktop. */
  board?: boolean;
  /** A screen inside the timetable (큐시트, 선택 특강) has its own name in the frame. */
  title?: string;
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
      leading={back ? <BackLink to={back} label="일정표" /> : undefined}
    >
      <div className={`event-schedule${board ? " event-schedule--board" : ""}`}>{children}</div>
    </OperatorShell>
  );
}

function ScheduleFrame({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const board = useScheduleBoard(event.eventId);
  const context = eventContext(event);
  return (
    <ScheduleShell event={event} spaceName={spaceName} board>
      {board.data ? (
        <Board eventId={event.eventId} context={context} board={board.data} fetching={board.isFetching} team={Boolean(event.myTeamId)} />
      ) : (
        <>
          <Head context={context} />
          {isApiError(board.error) && board.error.status === 403 ? (
            <p className="event-groups__blocked" role="note">
              일정표를 볼 권한이 없어요.
            </p>
          ) : board.isError ? (
            <div className="event-groups__inline-error">
              <p>일정표를 불러오지 못했어요.</p>
              <RetryButton onClick={() => reloadQuery(board)}>
                다시 시도
              </RetryButton>
            </div>
          ) : (
            <p className="event-groups__muted">일정표를 불러오는 중이에요.</p>
          )}
        </>
      )}
    </ScheduleShell>
  );
}

function Head({ context, actions, timeZone }: { context: string; actions?: ReactNode; timeZone?: string }) {
  return (
    <section className="event-schedule__head" aria-label="일정표 현황">
      <div className="event-schedule__head-copy">
        {context ? <p className="event-groups__context">{context}</p> : null}
        <LocalTimeTag timeZone={timeZone} />
      </div>
      {actions ? <div className="event-schedule__head-actions">{actions}</div> : null}
    </section>
  );
}

/** `notice`: "공지도 올리기" (C7) — open the notice editor with the changes filled in after publishing. */
type Publishing = { stale: boolean; notify: boolean; notice: boolean };

const viewKey = (eventId: string) => `scene.schedule.view.${eventId}`;
function readAllDays(eventId: string): boolean {
  try {
    return sessionStorage.getItem(viewKey(eventId)) !== "day";
  } catch {
    return true;
  }
}
function saveAllDays(eventId: string, all: boolean) {
  try {
    if (all) sessionStorage.removeItem(viewKey(eventId));
    else sessionStorage.setItem(viewKey(eventId), "day");
  } catch {
    // Storage can be blocked; the view then just resets on return.
  }
}

/**
 * 누구의 일정표 (#1112): what each person actually sees. 참가자 sees ALL items (the participant 일정 tab),
 * 조장 also LEADERS; 운영진 sees everything with their own STAFF items strong and the rest quiet.
 */
type AudienceView = "all" | "staff" | "participant" | "leader";
const AUDIENCE_VIEWS: SegmentedOption<AudienceView>[] = [
  { value: "all", label: "전체" },
  { value: "staff", label: "운영진" },
  { value: "participant", label: "참가자" },
  { value: "leader", label: `조장` },
];
/** Whether the item is on the timetable in this view. */
function shownIn(view: AudienceView, item: ScheduleItem): boolean {
  if (view === "participant") return item.audience === "ALL";
  if (view === "leader") return item.audience !== "STAFF";
  return true;
}
/** Whether the item counts in this view's numbers: 운영진 counts only its own items. */
function countedIn(view: AudienceView, item: ScheduleItem): boolean {
  return view === "staff" ? item.audience === "STAFF" : shownIn(view, item);
}
const audienceKey = (eventId: string) => `scene.schedule.audience.${eventId}`;
function readAudience(eventId: string): AudienceView {
  try {
    const saved = sessionStorage.getItem(audienceKey(eventId));
    return AUDIENCE_VIEWS.find((option) => option.value === saved)?.value ?? "all";
  } catch {
    return "all";
  }
}
function saveAudience(eventId: string, view: AudienceView) {
  try {
    if (view === "all") sessionStorage.removeItem(audienceKey(eventId));
    else sessionStorage.setItem(audienceKey(eventId), view);
  } catch {
    // Storage can be blocked; the view then just resets on return.
  }
}

/** `team` (#1273): a team STAFF reads the items shared with their team, without publication or audience. */
function Board({ eventId, context, board, fetching, team = false }: { eventId: string; context: string; board: ScheduleBoard; fetching: boolean; team?: boolean }) {
  const t = useSay();
  const eventHref = `/events/${eventId}`;
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { mayWrite, pending, mayWriteNotices } = useScheduleWrite(eventId);
  const pasteAvailable = useSchedulePasteAvailable();
  const blocked = writeBlocked(board, mayWrite, pending);
  const editable = blocked === null && !pending;
  const noPeriod = board.days.length === 0;
  const arrived = (location.state as { notice?: ScheduleNotice } | null)?.notice ?? null;
  const [notice, setNotice] = useState<ScheduleNotice | null>(arrived);
  // The board stays mounted behind the 옆 창 (#1279): a notice a save brings back is shown on arrival.
  const [arrivedAt, setArrivedAt] = useState(location.key);
  // 일정 추가·수정하기 open a popover on the board (#1113); /schedule/new and /schedule/:itemId stay for
  // 자세히 쓰기 and links from elsewhere. Moving there closes the popover, or it would cover the 옆 창.
  const [opened, setOpened] = useState<ItemRequest | null>(null);
  if (location.key !== arrivedAt) {
    setArrivedAt(location.key);
    setOpened(null);
    if (arrived) setNotice(arrived);
  }
  const [publishing, setPublishing] = useState<Publishing | null>(null);
  const [busy, setBusy] = useState(false);
  const [outside, setOutside] = useState<string[]>([]);

  const now = useMinuteClock();
  const wideScreen = useWideTimetable();
  const phone = useWideTimetable("(max-width: 767px)") && !wideScreen;
  // 행사 전체 / 하루 보기 (SCENE 시간표 frame 172:3): every day side by side on wide screens, or one day.
  // Remembered per event for this tab, so coming back from 일정 추가·수정하기 keeps the picked view.
  const [allDays, setAllDays] = useState(() => readAllDays(eventId));
  const [chosenAudience, setAudience] = useState(() => readAudience(eventId));
  const audience: AudienceView = team ? "all" : chosenAudience;
  const wide = wideScreen && allDays && board.days.length > 1;
  const inPeriod = board.items.filter((item) => !item.outOfPeriod);
  const nowNext = scheduleNowNext(inPeriod, now, board.days, board.timeZone);
  const nowItem = nowNext.phase === "during" ? nowNext.now : null;
  const nextItem = nowNext.phase === "during" ? nowNext.next : null;
  const wanted = Number(params.get("day"));
  // Opens on the day of what is running now (an overnight item keeps yesterday), else today, else day 1.
  const day = board.days.some((entry) => entry.day === wanted) ? wanted : (nowItem?.day ?? initialDay(board.days, now, board.timeZone) ?? 1);
  // 지금·다음 stay with the whole board; the view only decides what is drawn and counted.
  const shown = inPeriod.filter((item) => shownIn(audience, item));
  const dayItems = shown.filter((item) => item.day === day);
  // 오늘 (the calendar frames' Today): back to today's day and the current-time line, while the event is on.
  const todayDay = nowItem?.day ?? board.days.find((entry) => entry.date === zonedClock(now, board.timeZone).date)?.day ?? null;
  const [jumps, setJumps] = useState(0);
  function goToday() {
    if (todayDay === null) return;
    if (!wide) setParams({ day: String(todayDay) }, { replace: true });
    setJumps((count) => count + 1);
  }
  // A block dropped on a new time or day (#1114) stays there while it saves; a failure puts it back.
  const [moved, setMoved] = useState<ScheduleItem | null>(null);
  const timetableItems = moved ? shown.map((item) => (item.itemId === moved.itemId ? moved : item)) : shown;
  const outOfPeriod = board.items.filter((item) => item.outOfPeriod || outside.includes(item.itemId));
  const { pendingChanges, lastPublishedAt, lastPublishedByDisplayName } = board.publication;
  const pendingCount = pendingChanges.added + pendingChanges.changed + pendingChanges.removed;
  const firstPublish = lastPublishedAt === null;

  function reload() {
    return queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
  }

  async function publish() {
    if (!publishing) return;
    setBusy(true);
    let reloaded = false;
    try {
      const before = publishing.notice ? await readBeforePublish(eventId) : null;
      const result = await publishSchedule(eventId, board.boardVersion, publishing.notify);
      let text = result.result === "PUBLISHED" ? publishedText(result, publishing.notify, "공개했어요.") : "이미 공개한 내용과 같아요. 바뀐 것이 없어요.";
      if (publishing.notice && result.result === "PUBLISHED") {
        const outcome = await draftAfterPublish(eventId, before, result);
        if (outcome.kind === "draft") {
          const state: ScheduleNoticeDraftState = { scheduleDraft: { ...outcome.draft, lead: text } };
          navigate(`${eventHref}/notices/new`, { state });
          return;
        }
        text = withDraftOutcome(text, outcome);
      }
      // 상태 줄이 새 보드를 따르도록, 다시 읽은 뒤에 안내를 띄운다. (안내가 먼저 뜨면 "공개하지 않은 변경"이 잠깐 남는다.)
      reloaded = true;
      await reload();
      setPublishing(null);
      setOutside([]);
      setNotice({ tone: result.result === "PUBLISHED" ? "success" : "info", text });
    } catch (error) {
      if (isApiError(error, "CONCURRENT_MODIFICATION")) {
        // Show the newest board in the same dialog and ask again.
        setPublishing({ ...publishing, stale: true });
      } else {
        setPublishing(null);
        const reason = conflictReason(error);
        if (reason === "ITEMS_OUT_OF_PERIOD") {
          setOutside(outOfPeriodIdsOf(error));
          setNotice({ tone: "error", text: "행사 기간 밖의 일정이 있어 공개하지 않았어요. 위에 표시한 일정을 옮기거나 지워 주세요." });
        } else if (reason === "EVENT_PERIOD_REQUIRED") {
          setNotice({ tone: "error", text: "행사 기간이 없어 공개할 수 없어요. 행사 설정에서 기간을 정해 주세요." });
        } else {
          setNotice({ tone: "error", text: commonFailure(error) ?? "공개하지 못했어요. 다시 시도해 주세요." });
        }
      }
    } finally {
      setBusy(false);
      if (!reloaded) void reload();
    }
  }

  /** Saves only the day, start and end, without publishing or notifying: 공개 decides that later. */
  async function move(item: ScheduleItem, toDay: number, start: number, end: number | null) {
    const before = inputOf(item);
    const next = { ...before, day: toDay, startTime: clockOf(start), endTime: end === null ? null : clockOf(end) };
    // Like the editor: on another day the 식사·집회 칸 no longer fits, so the link is cleared (DEC-081).
    const slotDay = /^opt_d(\d+)_/.exec(next.slotId ?? "");
    if (slotDay && Number(slotDay[1]) !== toDay) next.slotId = null;
    const changes = diffInput(before, next);
    // One save at a time: a second drop while the first saves goes back to where it was.
    if (Object.keys(changes).length === 0 || moved !== null) return;
    setMoved({ ...item, day: toDay, startTime: next.startTime, endTime: next.endTime, endsNextDay: end !== null && end >= DAY_MINUTES, slotId: next.slotId });
    setNotice(null);
    try {
      await updateScheduleItem(eventId, item.itemId, item.version, changes, { publish: false, confirmOtherChanges: false, notify: false });
      await reload();
    } catch (error) {
      setNotice({ tone: "error", text: moveFailure(error) });
      void reload();
    } finally {
      setMoved(null);
    }
  }

  return (
    <>
      <Head
        context={context}
        timeZone={board.timeZone}
        actions={
          editable && !noPeriod ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size={40}
                className="event-schedule__add"
                aria-haspopup="dialog"
                onClick={(event) => setOpened({ kind: "add", day, startTime: "", endTime: "", anchor: { rect: event.currentTarget.getBoundingClientRect(), side: "below" }, opener: event.currentTarget })}
              >
                <PlusIcon />
                일정 추가
              </Button>
              {pasteAvailable ? (
                <Link className="scene-button scene-button--secondary scene-button--size-40 scene-ai-button event-schedule__add" to={`${eventHref}/schedule/paste`}>
                  <span className="scene-button__label">
                    <SparkleIcon size={16} />
                    AI로 만들기
                  </span>
                </Link>
              ) : null}
              <Button type="button" variant="primary" size={40} disabled={busy} onClick={() => setPublishing({ stale: false, notify: true, notice: false })}>
                공개
              </Button>
            </>
          ) : null
        }
      />
      {team ? null : (
        <p className="event-schedule__status">
        <span>
          {firstPublish
            ? "아직 공개하지 않았어요"
            : `마지막 공개 ${formatPublishedAt(lastPublishedAt)}${lastPublishedByDisplayName ? ` · ${lastPublishedByDisplayName}` : ""}`}
        </span>
        <span className={pendingCount > 0 || firstPublish ? "event-schedule__pending" : undefined}>
          {pendingCount > 0
            ? `공개하지 않은 변경 ${pendingCount}건 (${countsLine(pendingChanges.added, pendingChanges.changed, pendingChanges.removed)})`
            : firstPublish
              ? "공개하면 참가자 일정 탭에 보여요"
              : "모두 공개했어요"}
        </span>
        {fetching ? <span className="event-groups__fetching">새로 읽는 중</span> : null}
        </p>
      )}
      {notice ? (
        <p className={`event-groups__notice event-groups__notice--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
          {sentenceLines(notice.text)}
        </p>
      ) : null}
      {blocked && !team ? (
        <p className="event-groups__blocked" role="note">
          {sentenceLines(blocked)}
        </p>
      ) : null}
      {noPeriod ? (
        <div className="event-groups__blocked" role="note">
          <EventDatesInline
            eventId={eventId}
            fallback={<p className="event-schedule__plain">행사 기간이 없어 일정을 만들 수 없어요.</p>}
          />
        </div>
      ) : null}
      {outOfPeriod.length > 0 ? (
        <section className="event-schedule__outside" aria-label="행사 기간 밖 일정">
          <h3>행사 기간 밖 일정 {outOfPeriod.length}건</h3>
          <p className="event-groups__muted">{sentenceLines("행사 기간이 줄면서 기간 밖에 남은 일정이에요. 일차를 옮기거나 지워야 공개할 수 있어요.")}</p>
          <ItemList items={outOfPeriod} board={board} eventHref={eventHref} editable={editable} />
        </section>
      ) : null}
      {board.days.length > 0 ? (
        <div className="event-schedule__views">
          {todayDay !== null ? (
            <Button type="button" variant="secondary" size={32} onClick={goToday}>
              오늘
            </Button>
          ) : null}
          <div className="event-schedule__view-switches">
            {team ? null : (
            <SegmentedControl
              className="event-schedule__audience-switch"
              label="누구의 일정"
              options={AUDIENCE_VIEWS.map((option) => ({ ...option, label: t(option.label) }))}
              value={audience}
              onChange={(next) => {
                setAudience(next);
                saveAudience(eventId, next);
              }}
            />
            )}
            {wideScreen && board.days.length > 1 ? (
              <SegmentedControl
                className="event-schedule__view-switch"
                label="보기"
                options={[
                  { value: "all", label: "행사 전체" },
                  { value: "day", label: "하루 보기" },
                ]}
                value={allDays ? "all" : "day"}
                onChange={(next) => {
                  setAllDays(next === "all");
                  saveAllDays(eventId, next === "all");
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      {board.days.length > 0 && !wide ? (
        <div className="event-schedule__days" role="tablist" aria-label="일차">
          {board.days.map((entry) => {
            const count = inPeriod.filter((item) => item.day === entry.day && countedIn(audience, item)).length;
            return (
              <button
                key={entry.day}
                type="button"
                role="tab"
                aria-selected={entry.day === day}
                className={`event-schedule__day scene-press scene-press--quiet${entry.day === day ? " event-schedule__day--current" : ""}`}
                onClick={() => setParams({ day: String(entry.day) }, { replace: true })}
              >
                <span>
                  {entry.day}일차 <span className="event-schedule__day-count">{count}</span>
                </span>
                <span className="event-schedule__day-date">{entry.dayLabel}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {board.days.length > 0 ? (
        <>
          {!wide && dayItems.length === 0 ? <p className="event-schedule__day-note">이날은 일정이 없어요.</p> : null}
          <BoardTimetable
            board={board}
            items={timetableItems}
            audience={audience}
            days={wide ? board.days : board.days.filter((entry) => entry.day === day)}
            now={now}
            nowId={nowItem?.itemId}
            nextId={nextItem?.itemId}
            eventHref={eventHref}
            editable={editable}
            fromFirst={phone}
            scrollKey={`${wide ? "all" : day}:${jumps}`}
            onOpen={(item, rect, opener) => setOpened({ kind: "edit", item, anchor: { rect, side: "beside" }, opener })}
            onPick={
              editable
                ? (pickedDay, start, end, spot) => setOpened({ kind: "add", day: pickedDay, startTime: clockOf(start), endTime: clockOf(end), anchor: { rect: spot, side: "beside" } })
                : undefined
            }
            onMove={editable ? (item, toDay, start, end) => void move(item, toDay, start, end) : undefined}
          />
        </>
      ) : null}
      {publishing ? (
        <PublishDialog
          board={board}
          publishing={publishing}
          busy={busy}
          offerNotice={mayWriteNotices}
          onNotify={(notify) => setPublishing({ ...publishing, notify })}
          onNotice={(notice) => setPublishing({ ...publishing, notice })}
          onClose={() => setPublishing(null)}
          onPublish={() => void publish()}
        />
      ) : null}
      {opened ? (
        <ScheduleItemPopover
          eventId={eventId}
          board={board}
          request={opened}
          onClose={() => setOpened(null)}
          onDone={(done, doneDay) => {
            setOpened(null);
            setNotice(done);
            if (!wide) setParams({ day: String(doneDay) }, { replace: true });
          }}
        />
      ) : null}
    </>
  );
}

/** Why a dragged block went back to where it was. */
function moveFailure(error: unknown): string {
  if (isApiError(error, "CONCURRENT_MODIFICATION")) return "그사이 다른 운영자가 이 일정을 고쳐서, 옮기지 않았어요. 바뀐 일정표를 확인하고 다시 옮겨 주세요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "다른 운영자가 이 일정을 지웠어요. 저장하지 않았어요.";
  return commonFailure(error) ?? "일정을 옮기지 못했어요. 다시 시도해 주세요.";
}

function ItemList({ items, board, eventHref, editable, label }: { items: ScheduleItem[]; board: ScheduleBoard; eventHref: string; editable: boolean; label?: string }) {
  return (
    <ol className="event-schedule__list" aria-label={label ?? "일정"}>
      {items.map((item) => {
        const body = <ItemSummary item={item} board={board} />;
        return (
          <li key={item.itemId} className={`event-schedule__item${item.publishState === "UNCHANGED" ? "" : " event-schedule__item--pending"}`}>
            <Link className="event-schedule__row scene-press scene-press--row" to={`${eventHref}/schedule/${item.itemId}?day=${item.day}`} aria-label={itemLinkLabel(item, editable)}>
              {body}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

type GridItem = ScheduleItem & { wall: ScheduleItem };

function BoardTimetable({
  board,
  items,
  audience,
  days,
  now,
  nowId,
  nextId,
  eventHref,
  editable,
  fromFirst,
  scrollKey,
  onPick,
  onMove,
  onOpen,
}: {
  board: ScheduleBoard;
  items: ScheduleItem[];
  audience: AudienceView;
  days: ScheduleBoard["days"];
  now: number;
  nowId?: string;
  nextId?: string;
  eventHref: string;
  editable: boolean;
  /** A phone opens the day at its first item, not at an empty morning (#1534). */
  fromFirst: boolean;
  scrollKey: string;
  onPick?: (day: number, start: number, end: number, spot: PickedSpot) => void;
  /** A block tapped or clicked without moving: open it in the popover (#1113). */
  onOpen: (item: ScheduleItem, rect: DOMRect, opener: HTMLElement) => void;
  onMove?: (item: ScheduleItem, day: number, start: number, end: number | null) => void;
}) {
  // A press that moved (a drag on the block) is not a tap; only a still press opens the popover.
  const press = useRef<{ x: number; y: number } | null>(null);
  function openBlock(event: MouseEvent<HTMLAnchorElement>, item: ScheduleItem) {
    // A new tab or window keeps the item's own address.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const start = press.current;
    press.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const block = event.currentTarget.closest("li") ?? event.currentTarget;
    onOpen(item, block.getBoundingClientRect(), event.currentTarget);
  }
  // The current-time line follows the whole board, whatever the view hides.
  const inPeriod = board.items.filter((item) => !item.outOfPeriod);
  // Korea-time items (#1411) sit at their local hour, so the hours, the order and the line agree.
  const grid = (item: ScheduleItem) => onLocalGrid(item, board.timeZone, item.date);
  const columns: TimetableColumn<GridItem>[] = days.map((entry) => {
    const rows = items.filter((item) => item.day === entry.day).map(grid);
    const count = rows.filter((item) => countedIn(audience, item)).length;
    return {
      key: String(entry.day),
      label: entry.dayLabel,
      rows,
      nowMinute: nowLineMinute(entry.date, inPeriod.filter((item) => item.day === entry.day).map(grid), now, board.timeZone),
      header: (
        <>
          <span>
            {entry.dayLabel} · {entry.day}일차
          </span>
          <span className="event-schedule__column-count">{count}개 일정</span>
        </>
      ),
    };
  });
  // Finished items go quiet only while the event is on (some day has the current-time line).
  const live = board.days.some((entry) => nowLineMinute(entry.date, inPeriod.filter((item) => item.day === entry.day).map(grid), now, board.timeZone) !== null);
  return (
    <Timetable
      columns={columns}
      fromFirst={fromFirst}
      scrollKey={scrollKey}
      onPick={onPick ? (column, start, end, spot) => onPick(Number(column.key), start, end, spot) : undefined}
      onMove={
        onMove
          ? (row, to) => {
              const date = days.find((entry) => String(entry.day) === to.column.key)?.date ?? null;
              let start = fromLocalGrid(to.start, row.koreaTime, board.timeZone, date);
              let end = to.end === null ? null : fromLocalGrid(to.end, row.koreaTime, board.timeZone, date);
              // A Korea clock past midnight would be the next day: the block stops at the day's end.
              const over = start - (DAY_MINUTES - 15);
              if (over > 0) {
                start -= over;
                if (end !== null) end -= over;
              }
              onMove(row.wall, Number(to.column.key), start, end);
            }
          : undefined
      }
      block={(placed, column) => {
        const item = placed.row.wall;
        const date = days.find((entry) => String(entry.day) === column.key)?.date ?? "";
        const classes = ["event-schedule__block"];
        if (item.itemId === nowId) classes.push("event-schedule__block--now");
        else if (live && isPast(placed, nowOnDay(date, now, board.timeZone))) classes.push("event-schedule__block--past");
        if (item.publishState !== "UNCHANGED") classes.push("event-schedule__block--pending");
        if (item.audience === "STAFF") classes.push("event-schedule__block--staff");
        else if (audience === "staff") classes.push("event-schedule__block--quiet");
        const body = <ItemSummary item={item} board={board} grid={placed.row} now={item.itemId === nowId} next={item.itemId === nextId} />;
        // A narrow block may draw only part of the time; the whole line stays in the tooltip.
        const fullText = [[itemTime(item), item.koreaTime ? "한국 시간" : null, otherClock(item, board.timeZone, koreaDays(board.items))].filter(Boolean).join(" "), item.title, item.place, item.description].filter(Boolean).join(" · ");
        // Every operator opens the item; without SCHEDULE_WRITE it is read-only, so STAFF see the 설명 (C8).
        return {
          key: item.itemId,
          className: classes.join(" "),
          current: item.itemId === nowId,
          content: (
            <Link
              className="event-schedule__row timetable__content"
              to={`${eventHref}/schedule/${item.itemId}?day=${item.day}`}
              aria-label={itemLinkLabel(item, editable)}
              aria-haspopup="dialog"
              title={fullText}
              onPointerDown={(event) => {
                press.current = { x: event.clientX, y: event.clientY };
              }}
              onClick={(event) => openBlock(event, item)}
            >
              {body}
            </Link>
          ),
        };
      }}
    />
  );
}

function itemLinkLabel(item: ScheduleItem, editable: boolean): string {
  return `${item.startTime}${item.koreaTime ? " 한국 시간" : ""} ${item.title} ${editable ? "수정하기" : "보기"}`;
}

function ItemSummary({ item, board, grid, now = false, next = false }: { item: ScheduleItem; board: ScheduleBoard; grid?: ScheduleItem; now?: boolean; next?: boolean }) {
  const t = useSay();
  const slot = item.slotId ? (board.slots?.find((entry) => entry.slotId === item.slotId) ?? null) : null;
  return (
    <>
      <span className="event-schedule__when timetable__when">
        {grid ? (
          <GridClock item={item} grid={grid} other={otherClock(item, board.timeZone, koreaDays(board.items))} clockClassName="event-schedule__time timetable__clock" />
        ) : (
          <>
            <span className="event-schedule__time timetable__clock">
              {item.startTime}
              <span className="timetable__time-end">{itemTime(item).slice(item.startTime.length)}</span>
            </span>
            <KoreaTimeTag item={item} />
            <OtherClock text={otherClock(item, board.timeZone, koreaDays(board.items))} />
          </>
        )}
        {now ? <span className="event-schedule__tag event-schedule__tag--now timetable__badge">지금</span> : null}
        {next ? <span className="event-schedule__tag event-schedule__tag--next timetable__badge">다음</span> : null}
        {/* On the time line so a one-hour block still shows who it is for (C8). */}
        {item.audience !== "ALL" ? <span className="event-schedule__tag event-schedule__tag--audience timetable__badge">{t(AUDIENCE_LABEL[item.audience])}만</span> : null}
      </span>
      <span className="event-schedule__main">
        <span className="event-schedule__title timetable__title">{item.title}</span>
        {item.place ? <span className="event-schedule__place timetable__place">{item.place}</span> : null}
        <span className="event-schedule__tags timetable__tags">
          <span className="event-schedule__tag">{categoryLabel(item)}</span>
          {item.slotId ? <span className="event-schedule__tag">{slot ? `${slot.label} 칸` : "신청서에 없는 칸"}</span> : null}
          {item.publishState === "ADDED" ? <span className="event-schedule__tag event-schedule__tag--pending">새 항목 · 공개 안 됨</span> : null}
          {item.publishState === "CHANGED" ? <span className="event-schedule__tag event-schedule__tag--pending">바뀜 · 공개 안 됨</span> : null}
          {item.outOfPeriod ? <span className="event-schedule__tag event-schedule__tag--error">기간 밖</span> : null}
        </span>
      </span>
    </>
  );
}

function PublishDialog({
  board,
  publishing,
  busy,
  offerNotice,
  onNotify,
  onNotice,
  onClose,
  onPublish,
}: {
  board: ScheduleBoard;
  publishing: Publishing;
  busy: boolean;
  offerNotice: boolean;
  onNotify: (notify: boolean) => void;
  onNotice: (notice: boolean) => void;
  onClose: () => void;
  onPublish: () => void;
}) {
  const added = board.items.filter((item) => item.publishState === "ADDED");
  const changed = board.items.filter((item) => item.publishState === "CHANGED");
  const { removed } = board.publication.pendingChanges;
  const first = board.publication.lastPublishedAt === null;
  const nothing = !first && added.length + changed.length + removed === 0;
  return (
    <ConfirmDialog
      title="일정표를 공개할까요?"
      scroll
      onClose={onClose}
      dismiss="취소"
      actions={
        <>
          <DialogAction variant="primary" disabled={busy} onClick={onPublish}>
            {busy ? "공개하는 중" : "공개"}
          </DialogAction>
        </>
      }
    >
      {publishing.stale ? (
        <p className="event-groups__notice event-groups__notice--info" role="status">
          {sentenceLines("그사이 일정표가 바뀌었어요. 최신 내용으로 다시 확인해 주세요.")}
        </p>
      ) : null}
      {first ? <p>처음 공개하면 참가자 일정 탭과 홈에 일정표가 보여요.</p> : null}
      {nothing ? <p>{sentenceLines("공개한 내용과 같아요. 바뀐 것이 없어요.")}</p> : null}
      <ChangeGroup title={`새 일정 ${added.length}건`} titles={added.map(itemLine)} />
      <ChangeGroup title={`바뀐 일정 ${changed.length}건`} titles={changed.map(itemLine)} />
      {removed > 0 ? <p>지운 일정 {removed}건은 참가자 화면에 "취소됨"으로 하루 동안 보여요.</p> : null}
      <label className="event-schedule__check">
        <input type="checkbox" checked={publishing.notify} onChange={(event) => onNotify(event.target.checked)} />
        <span>
          참가자에게 알림 보내기
          <span className="event-schedule__hint">{sentenceLines("오타 수정처럼 알릴 필요가 없으면 꺼 주세요. 꺼도 일정표는 바로 바뀌어요.")}</span>
        </span>
      </label>
      {offerNotice && !first && !nothing ? <NoticeChoice checked={publishing.notice} onChange={onNotice} /> : null}
    </ConfirmDialog>
  );
}

/** "공지도 올리기" (C7): not on the first publish, and only with NOTICE_WRITE. */
export function NoticeChoice({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="event-schedule__check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        공지도 올리기
        <span className="event-schedule__hint">{sentenceLines("공개하면 바뀐 내용을 담은 공지 초안을 열어요. 다듬어서 발행해 주세요.")}</span>
      </span>
    </label>
  );
}

export function ChangeGroup({ title, titles }: { title: string; titles: string[] }) {
  if (titles.length === 0) return null;
  return (
    <div className="event-schedule__changes">
      <p className="event-schedule__changes-title">{title}</p>
      <ul>
        {titles.map((text, index) => (
          <li key={`${index}-${text}`}>{text}</li>
        ))}
      </ul>
    </div>
  );
}
