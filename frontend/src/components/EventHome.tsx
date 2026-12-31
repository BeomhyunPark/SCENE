import { enabledFeatures } from "../api/eventFeatures";
import { useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import caretIcon from "../assets/event-nav/caret.svg";
import { getApplicationSummary } from "../api/applicationSummary";
import { getCheckInSummary } from "../api/checkIns";
import type { EventDetail } from "../api/events";
import { listOperatorNotifications } from "../api/operatorNotifications";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { getScheduleBoard, type ScheduleBoard, type ScheduleItem } from "../api/schedule";
import { assigneeSummary, listTasks, type TaskListItem } from "../api/tasks";
import { ButtonLink } from "./ButtonLink";
import { EventScreen } from "./EventScreen";
import { EventSettingsLink } from "./EventSettingsLink";
import { HomeShortcuts } from "./HomeShortcuts";
import { OperatorShell } from "./OperatorShell";
import { eventContext, lifecycleLabel } from "./eventFormat";
import { StaffNoticesCard } from "./notices/StaffNoticesCard";
import { NextSteps } from "./NextSteps";
import { fieldCounts } from "./fieldState";
import { predictActivationBlock } from "./eventStart";
import { localDate } from "./participant/scheduleNow";
import { eventTimeZone } from "./eventTimeZone";
import { useEventOwner } from "./useEventOwner";
import { taskStatusLabel } from "./taskCopy";
import { monthDay } from "./taskMonth";
import "./EventHome.css";
import { useSay } from "./eventWordsContext";

/** Application changes a participant made after submitting: the "변경 요청" summary card (#467). */
const CHANGE_KINDS = new Set(["APPLICATION_REVISED", "APPLICATION_RESUBMITTED", "APPLICATION_CANCELLED"]);
const EMPTY = "–";

export function EventHome() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => (
        <EventHomeBody event={event} spaceName={spaceName} />
      )}
    </EventScreen>
  );
}

function EventHomeBody({
  event,
  spaceName,
}: {
  event: EventDetail;
  spaceName?: string;
}) {
  const t = useSay();
  const eventId = event.eventId;
  const context = eventContext(event);
  const status = event.lifecycleStatus;
  const closed = status === "ENDED" || status === "ARCHIVED";
  const team = Boolean(event.myTeamId);
  // 미배정 (#1273): nothing of the event's preparation until the owner places them.
  const unassigned = Boolean(event.myUnassigned);

  return (
    <OperatorShell
      title="홈"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventId ? `/events/${eventId}` : undefined}
      framed
      action={team || unassigned ? undefined : <EventSettingsLink eventId={eventId} />}
    >
      <div className="event-home event-home--dashboard">
        {status === "DRAFT" && !team && !unassigned ? <StartNote event={event} /> : null}
        {/* Only as tall as its content (#786): with no dates or place the badge alone sits just above the first card. */}
        <div className={context ? "event-home__context" : "event-home__context event-home__context--badge-only"}>
          {context ? <p className="event-home__facts">{context}</p> : null}
          <span className="event-home__badge">{lifecycleLabel(status)}</span>
        </div>
        {unassigned ? <p className="event-home__support">{t`팀 배정 전이에요.`}</p> : null}
        {unassigned ? null : <EventHomeCards event={event} team={team} closed={closed} />}
      </div>
    </OperatorShell>
  );
}

/** Everything under the event's facts, for the 준비팀 and (narrowed) for a team. */
function EventHomeCards({ event, team, closed }: { event: EventDetail; team: boolean; closed: boolean }) {
  const eventId = event.eventId;
  const status = event.lifecycleStatus;
  // Cards follow the features on for this event (#1005), like the menu.
  const features = enabledFeatures(event);
  return (
    <>
        {/* 바로가기 (#1118): each operator's own way to the screens they open most, kept in this browser. */}
        {team ? null : <HomeShortcuts event={event} />}
        {/* An ended event's 회고 is a 지금 할 일 line now (#1077), so this band says where the event stands
            and leads to its 설문 and 결과 보고서 (#1534); an archived one, with no steps, keeps its way into 회고. */}
        {closed && features.has("wrapup") && !team ? (
          <section className="event-home__ended">
            <div>
              <h2 className="event-home__section-title">{status === "ARCHIVED" ? "보관한 행사예요" : "종료한 행사예요"}</h2>
              {status === "ARCHIVED" ? <p className="event-home__support">보기만 할 수 있어요.</p> : null}
            </div>
            <div className="event-home__ended-links">
              {status === "ARCHIVED" ? (
                <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/retrospective`}>
                  회고
                </ButtonLink>
              ) : null}
              <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/survey`}>
                설문
              </ButtonLink>
              <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/report`}>
                결과 보고서
              </ButtonLink>
            </div>
          </section>
        ) : null}
        {/* One strip of counts that are also the ways in: the sidebar hides under 1024px (#286, C4). */}
        {/* 팀 (#1273): a team STAFF reads their team's work, not the event's counts. */}
        {team ? null : <SummaryCards event={event} />}
        {/* Figma 46:18315 Home Columns: 지금 할 일 wide on the left, 다가오는 일정 on the right. With nothing to do
            the card is not there and 다가오는 일정 takes the row (EventHome.css :only-child). */}
        <div className="event-home__lead">
          <NextSteps event={event} />
          {closed ? null : <UpcomingSchedule eventId={eventId} />}
        </div>
        <div className={`event-home__columns event-home__columns--${!closed && features.has("tasks") ? 2 : 1}`}>
          {!closed && features.has("tasks") ? <NowTasks eventId={eventId} /> : null}
          {/* 운영진 공지 (DEC-082 §5): every state, an archived event reads. */}
          <StaffNoticesCard eventId={eventId} />
        </div>
    </>
  );
}

/**
 * 행사 기간인데 아직 준비 중 (DEC-111 §8): the event Owner starts it from 지금 할 일 (START_EVENT); other
 * operators, who get no such line, read who starts it. Nothing outside the event days.
 */
function StartNote({ event }: { event: EventDetail }) {
  const [today] = useState(() => localDate(Date.now(), eventTimeZone(event)));
  const owner = useEventOwner(event.eventId);
  if (predictActivationBlock(event, today) !== null || owner.isPending || owner.isError || owner.isOwner) return null;
  return <p className="event-home__start-note">행사 Owner가 운영을 시작하면 체크인할 수 있어요.</p>;
}

/**
 * One cell of the summary strip: label, value and a detail line, the whole cell a link. Venture Dashboard
 * stat cards (2yztLB533ohOebuAKuwZr0 539:33865) sit side by side in one bordered strip with hairline
 * dividers instead of a box each, and without the icon tile (#485).
 */
function SummaryLink({ to, label, value, detail }: { to: string; label: string; value: string; detail: string }) {
  return (
    <Link className="event-home__stat scene-press scene-press--row scene-press--inset" to={to}>
      <span className="event-home__stat-label">
        {label}
        <img className="event-home__caret" src={caretIcon} alt="" />
      </span>
      <span className="event-home__stat-value">{value}</span>
      <span className="event-home__stat-detail">{detail}</span>
    </Link>
  );
}

const FAILED = "불러오지 못했어요";
const LOADING = "불러오는 중";

function SummaryCards({ event }: { event: EventDetail }) {
  const t = useSay();
  const eventId = event.eventId;
  const features = enabledFeatures(event);
  const checkInsOpen = event.lifecycleStatus === "ACTIVE" && features.has("checkin");
  const applications = useQuery({
    queryKey: queryKeys.applicationSummary(eventId),
    queryFn: ({ signal }) => getApplicationSummary(eventId, signal),
  });
  const checkIns = useQuery({
    queryKey: queryKeys.checkInSummary(eventId),
    queryFn: ({ signal }) => getCheckInSummary(eventId, signal),
    enabled: checkInsOpen,
  });
  const tasks = useTasks(eventId, features.has("tasks"));
  const schedule = useSchedule(eventId);
  const notifications = useQuery({
    queryKey: [...queryKeys.operatorNotifications(eventId), "home"],
    queryFn: ({ signal }) => listOperatorNotifications(eventId, null, signal),
  });

  let people = { value: EMPTY, detail: LOADING };
  if (applications.isError) people = { value: EMPTY, detail: FAILED };
  else if (applications.data) {
    const summary = applications.data;
    let detail = "아직 신청이 없어요";
    if (summary.total > 0 && summary.attendance.asked) {
      const parts = [`전체 ${summary.attendance.full}`, `부분 ${summary.attendance.partial}`];
      if (summary.attendance.worshipOnly > 0) parts.push(t`집회만 ${summary.attendance.worshipOnly}`);
      detail = parts.join(" · ");
    } else if (summary.total > 0) detail = `전체 참석 ${summary.attendance.full}`;
    people = { value: `${summary.total}명`, detail };
  }

  let work = { value: EMPTY, detail: LOADING };
  if (tasks.isError) work = { value: EMPTY, detail: FAILED };
  else if (tasks.data) {
    const live = tasks.data.items.filter((task) => task.status !== "CANCELLED");
    const done = live.filter((task) => task.status === "DONE").length;
    const doing = live.filter((task) => task.status === "DOING").length;
    work =
      live.length === 0
        ? { value: "0", detail: "아직 할 일이 없어요" }
        : { value: `${done} / ${live.length}`, detail: doing > 0 ? `진행 중 ${doing}` : `남은 할 일 ${live.length - done}` };
  }

  let plan = { value: EMPTY, detail: LOADING };
  if (schedule.isError) plan = { value: EMPTY, detail: FAILED };
  else if (schedule.data) {
    const board = schedule.data;
    const pending = board.publication.pendingChanges;
    const unpublished = pending.added + pending.changed + pending.removed;
    let detail = "아직 일정이 없어요";
    if (board.items.length > 0) {
      if (unpublished > 0) detail = `공개하지 않은 변경 ${unpublished}`;
      else detail = board.publication.lastPublishedAt ? "모두 공개됨" : "아직 공개 전";
    }
    plan = { value: `${board.items.length}개`, detail };
  }

  let changes = { value: EMPTY, detail: LOADING };
  if (notifications.isError) changes = { value: EMPTY, detail: FAILED };
  else if (notifications.data) {
    const rows = notifications.data.items.filter((item) => CHANGE_KINDS.has(item.kind));
    // One row per 알림 line, like the 알림 screen: a request edited twice is one line (" · 2번"), so 1건, not 2.
    const total = rows.length;
    const unread = rows.filter((item) => item.readAt === null).length;
    changes = { value: `${total}건`, detail: total === 0 ? "바뀐 신청이 없어요" : `미확인 ${unread}` };
  }

  // 도착 counts sit on the 현장 운영 cell, so 참가자 keeps the attendance split and no number shows twice.
  const active = checkInsOpen;
  let field = { value: EMPTY, detail: LOADING };
  if (checkIns.isError) field = { value: EMPTY, detail: FAILED };
  else if (checkIns.data?.dateBlock) {
    // 행사 첫날부터 (#901): the server's answer, in the 현장 운영 screen's words, so it never reads as checking in.
    const { startDate } = checkIns.data;
    const block = checkIns.data.dateBlock;
    if (block === "AFTER_END_DATE") field = { value: "기간 끝남", detail: "체크인할 수 없어요" };
    else if (block === "BEFORE_START_DATE" && startDate) field = { value: `${monthDay(startDate)}부터`, detail: "체크인할 수 있어요" };
    else field = { value: "날짜 없음", detail: "날짜를 정하면 체크인할 수 있어요" };
  } else if (checkIns.data) {
    // The 현장 운영 chips' split (fieldCounts), so 미도착 is the same number on both screens.
    const counts = fieldCounts(checkIns.data);
    const detail = `미도착 ${counts.absent}${counts.expected > 0 ? ` · 도착 예정 ${counts.expected}` : ""}`;
    field = { value: `${counts.arrived} / ${counts.all}`, detail };
  }
  const cells = 3 + (active ? 1 : 0) + (features.has("tasks") ? 1 : 0);
  // A new event has nothing to count yet (#1279): no strip of zeros, so 지금 할 일 comes first.
  const nothingYet =
    !active &&
    applications.data?.total === 0 &&
    (!features.has("tasks") || tasks.data?.items.length === 0) &&
    schedule.data?.items.length === 0 &&
    notifications.data !== undefined &&
    !notifications.data.items.some((item) => CHANGE_KINDS.has(item.kind));
  if (nothingYet) return null;

  return (
    <section className="event-home__stats" aria-label="운영 요약" style={{ "--cells": cells } as CSSProperties}>
      {/* 참가 현황 and 신청 집계 both start here; two sibling links, as a link cannot hold another. */}
      <div className="event-home__stat-cell">
        <SummaryLink to={`/events/${eventId}/participants`} label="참가자" {...people} />
        <Link className="event-home__stat-extra scene-press scene-press--text" to={`/events/${eventId}/participants/summary`}>
          신청 집계
        </Link>
      </div>
      {active ? <SummaryLink to={`/events/${eventId}/field`} label="현장 운영" {...field} /> : null}
      {features.has("tasks") ? <SummaryLink to={`/events/${eventId}/tasks`} label="할 일" {...work} /> : null}
      <SummaryLink to={`/events/${eventId}/schedule`} label="일정표" {...plan} />
      <SummaryLink to={`/events/${eventId}/notifications`} label="변경 요청" {...changes} />
    </section>
  );
}

/** Same request and cache entry as the 준비 업무 screen's first page. */
function useTasks(eventId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tasks(eventId, 0),
    queryFn: () => listTasks(eventId, { page: 0, size: 50 }),
    enabled,
  });
}

function useSchedule(eventId: string) {
  return useQuery({
    queryKey: queryKeys.scheduleBoard(eventId),
    queryFn: ({ signal }) => getScheduleBoard(eventId, signal),
  });
}

const BADGE_TONE: Record<TaskListItem["status"], string> = {
  TODO: "neutral",
  DOING: "brand",
  DONE: "success",
  CANCELLED: "neutral",
};

function NowTasks({ eventId }: { eventId: string }) {
  const tasks = useTasks(eventId);
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  // The plan is only made by whoever can write tasks; for anyone else the button would open an empty screen.
  const canWrite = permissions.data?.effective.includes("TASK_WRITE") ?? false;
  const open = (tasks.data?.items ?? [])
    .filter((task) => task.status === "TODO" || task.status === "DOING")
    .sort(
      (a, b) =>
        (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") ||
        Number(b.status === "DOING") - Number(a.status === "DOING"),
    )
    .slice(0, 3);
  const hasTasks = (tasks.data?.items.length ?? 0) > 0;
  return (
    <section className="event-home__section" aria-labelledby="event-home-now">
      <div className="event-home__section-head">
        <h2 id="event-home-now" className="event-home__section-title">
          할 일
        </h2>
      </div>
      {tasks.isPending ? <p className="event-home__empty">불러오는 중이에요.</p> : null}
      {tasks.isError ? <p className="event-home__empty">할 일을 불러오지 못했어요.</p> : null}
      {tasks.isSuccess && open.length === 0 ? (
        <p className="event-home__empty">{hasTasks ? "남은 할 일이 없어요." : "아직 할 일이 없어요."}</p>
      ) : null}
      {/* DEC-127: the first way into the plan, for whoever has never prepared an event. */}
      {tasks.isSuccess && !hasTasks && canWrite ? (
        <ButtonLink className="event-home__plan" variant="secondary" size={40} to={`/events/${eventId}/tasks`}>
          추천 준비 일정 보기
        </ButtonLink>
      ) : null}
      {open.length > 0 ? (
        <ul className="event-home__rows">
          {open.map((task) => (
            <li key={task.taskId}>
              <Link className="event-home__row scene-press scene-press--row scene-press--inset" to={`/events/${eventId}/tasks/${task.taskId}`}>
                <span className="event-home__row-copy">
                  <span className="event-home__row-title">{task.title}</span>
                  <span className="event-home__row-meta">{taskMeta(task)}</span>
                </span>
                <span className={`event-home__pill event-home__pill--${BADGE_TONE[task.status]}`}>
                  <span className="event-home__pill-dot" aria-hidden="true" />
                  {taskStatusLabel(task.status)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function taskMeta(task: TaskListItem): string {
  const names = assigneeSummary(task.assignees);
  const parts = [names ? `담당 ${names}` : "담당 미정"];
  if (task.checklist.total > 0) parts.unshift(`체크 ${task.checklist.done}/${task.checklist.total}`);
  return parts.join(" · ");
}

/** The next items from now (or the first day before the event), all on one day, at most three. */
function upcomingItems(board: ScheduleBoard, now = new Date()): { dayLabel: string | null; items: ScheduleItem[] } {
  const timed = board.items
    .filter((item) => item.startsAt !== null && new Date(item.startsAt).getTime() >= now.getTime())
    .sort((a, b) => new Date(a.startsAt!).getTime() - new Date(b.startsAt!).getTime());
  const first = timed[0];
  if (!first) return { dayLabel: null, items: [] };
  const items = timed.filter((item) => item.day === first.day).slice(0, 3);
  const dayLabel = board.days.find((day) => day.day === first.day)?.dayLabel ?? null;
  return { dayLabel, items };
}

function UpcomingSchedule({ eventId }: { eventId: string }) {
  const schedule = useSchedule(eventId);
  const upcoming = schedule.data ? upcomingItems(schedule.data) : null;
  // 일정이 하나도 없으면 위 요약 칸의 "아직 일정이 없어요"와 겹치므로 칸을 두지 않는다.
  if (schedule.data && schedule.data.items.length === 0) return null;
  return (
    <section className="event-home__section" aria-labelledby="event-home-upcoming">
      <div className="event-home__section-head">
        <h2 id="event-home-upcoming" className="event-home__section-title">
          다가오는 일정
        </h2>
        {upcoming?.dayLabel ? <p className="event-home__support">{upcoming.dayLabel}</p> : null}
      </div>
      {schedule.isPending ? <p className="event-home__empty">불러오는 중이에요.</p> : null}
      {schedule.isError ? <p className="event-home__empty">일정을 불러오지 못했어요.</p> : null}
      {upcoming && upcoming.items.length === 0 ? (
        <p className="event-home__empty">남은 일정이 없어요.</p>
      ) : null}
      {upcoming && upcoming.items.length > 0 ? (
        <ul className="event-home__rows">
          {upcoming.items.map((item) => (
            <li key={item.itemId}>
              <Link className="event-home__row event-home__slot scene-press scene-press--row scene-press--inset" to={`/events/${eventId}/schedule/${item.itemId}`}>
                <span className="event-home__slot-time">{item.endTime ? `${item.startTime}–${item.endTime}` : item.startTime}</span>
                <span className="event-home__row-copy">
                  <span className="event-home__row-title">{item.title}</span>
                  {item.place ? <span className="event-home__row-meta">{item.place}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
