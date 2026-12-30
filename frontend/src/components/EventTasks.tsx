import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import type { EventDetail } from "../api/events";
import { enabledFeatures } from "../api/eventFeatures";
import { listTeams } from "../api/teams";
import { TeamLines } from "./TeamLines";
import { getMyPermissions, listOperators } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import {
  listTasks,
  patchTask,
  primaryAssignee,
  secondaryAssignees,
  starredFirst,
  type TaskAssignee,
  type TaskListItem,
} from "../api/tasks";
import type { ItemPage } from "../api/types";
import { taskSuggester as defaultSuggester } from "../ai/taskSuggestions";
import type { TaskSuggester } from "../ai/taskSuggestions";
import { Button } from "./Button";
import { PlusIcon } from "./Icon";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { reloadQuery } from "../api/queryClient";
import { TaskSuggestionPanel } from "./TaskSuggestionPanel";
import { taskStatusLabel } from "./taskCopy";
import type { TaskStatus } from "../api/tasks";
import { TaskCreateDrawer } from "./TaskCreateDrawer";
import { TaskDrawer } from "./TaskDetail";
import { TaskMonth } from "./TaskMonth";
import { byDateTime, leadTime, myTaskGroups, overdue, periodText, type MyTaskGroupKey } from "./taskMonth";
import { localDate } from "./participant/scheduleNow";
import { eventTimeZone } from "./eventTimeZone";
import "./EventTasks.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { TaskStarButton, TaskStarMark } from "./TaskStar";

/** 보기 탭 (Figma P07-01 View Tabs): 월 달력, 상태별 목록, 내 할 일 (#1139). */
type View = "list" | "month" | "mine";
const VIEW_TABS: { value: View; label: string }[] = [
  { value: "month", label: "월" },
  { value: "list", label: "목록" },
  { value: "mine", label: "나의 할 일" },
];
/** 목록 보기의 상태 묶음 (Figma P07-01 Grouped Work List): 묶음마다 점 색이 다르다. */
const STATUS_GROUPS: { status: TaskStatus; title: string }[] = [
  { status: "TODO", title: "시작 전" },
  { status: "DOING", title: "진행 중" },
  { status: "DONE", title: "완료" },
  { status: "CANCELLED", title: "취소됨" },
];
const MY_GROUP_TITLE: Record<MyTaskGroupKey, string> = { overdue: "마감 지남", week: "이번 주", later: "그 뒤", undated: "마감 없음" };
const WIDE_QUERY = "(min-width: 720px)";

/** The month grid needs room; phones get the month as a list by day (SCENE DS 65:25). */
function useWideMonth(): boolean {
  const [wide, setWide] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return wide;
}

export function EventTasks({ suggester = defaultSuggester }: { suggester?: TaskSuggester }) {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <TaskList event={event} spaceName={spaceName} suggester={suggester} />}
    </EventScreen>
  );
}

function TaskList({
  event,
  spaceName,
  suggester,
}: {
  event: EventDetail;
  spaceName?: string;
  suggester: TaskSuggester;
}) {
  const eventId = event.eventId;
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const tasks = useQuery({
    queryKey: queryKeys.tasks(eventId, 0),
    queryFn: () => listTasks(eventId, { page: 0, size: 50 }),
  });
  // 팀 (#1273): the 준비팀 reads each team as one line; a team STAFF's list is already their team's.
  const inTeam = Boolean(event.myTeamId);
  const teamsOn = enabledFeatures(event).has("teams") && !inTeam;
  const teams = useQuery({
    queryKey: queryKeys.teams(eventId),
    queryFn: ({ signal }) => listTeams(eventId, signal),
    enabled: teamsOn,
  });
  const teamList = teamsOn ? (teams.data?.items ?? []) : [];
  // 담당자 색을 운영자끼리 겹치지 않게 나눈다 (#936). 업무 만들기 서랍과 같은 목록을 쓴다.
  const operators = useQuery({ queryKey: queryKeys.operators(eventId), queryFn: () => listOperators(eventId) });
  // 보던 보기와 달은 주소에 둔다(#694): 상세에서 돌아와도 월·보던 달 그대로.
  const [params, setParams] = useSearchParams();
  // 내 할 일 (#1139)은 주소의 scope=mine으로 새로고침해도 남는다.
  const view: View = params.get("scope") === "mine" ? "mine" : params.get("view") === "list" ? "list" : "month";
  const monthParam = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(params.get("month") ?? "");
  const shownMonth = monthParam ? { year: Number(monthParam[1]), month: Number(monthParam[2]) } : undefined;
  const setView = (next: View) =>
    setParams(next === "mine" ? { scope: "mine" } : next === "list" ? { view: "list" } : {}, { replace: true });
  const setMonth = (next: { year: number; month: number }) =>
    setParams({ month: `${next.year}-${String(next.month).padStart(2, "0")}` }, { replace: true });
  // 업무 검색 (Figma P07-01 Work Search): 제목으로 거른다. 보기를 바꿔도 남는다.
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const shown = tasks.data
    ? needle
      ? tasks.data.items.filter((task) => task.title.toLocaleLowerCase().includes(needle))
      : tasks.data.items
    : [];
  const location = useLocation();
  const wide = useWideMonth();
  const [today] = useState(() => localDate(Date.now(), eventTimeZone(event)));
  // 만들기 서랍 (#493, P07-D02): 오른쪽 위 버튼이나 월 달력에서 고른 기간으로 연다.
  const [creating, setCreating] = useState<{ startDate: string; dueDate: string } | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelReady, setPanelReady] = useState(false);
  if (!panelReady && tasks.data) {
    setPanelReady(true);
    if (tasks.data.page.totalItems === 0) setPanelOpen(true);
  }
  const canWrite = permissions.data?.effective.includes("TASK_WRITE") ?? false;
  const open = panelOpen;
  // 중요 표시 (#1138): 목록에서 바로 켜고 끈다. 누르면 먼저 별을 바꿔 보이고, 실패하면 되돌린다.
  const queryClient = useQueryClient();
  const [starring, setStarring] = useState<string | null>(null);
  const [starFailed, setStarFailed] = useState(false);
  const canStar = canWrite && event.lifecycleStatus !== "ARCHIVED";
  const setStarredInList = (taskId: string, starred: boolean) =>
    queryClient.setQueryData<ItemPage<TaskListItem>>(queryKeys.tasks(eventId, 0), (page) =>
      page ? { ...page, items: page.items.map((task) => (task.taskId === taskId ? { ...task, starred } : task)) } : page,
    );
  async function toggleStar(task: TaskListItem, next: boolean) {
    setStarFailed(false);
    setStarring(task.taskId);
    setStarredInList(task.taskId, next);
    try {
      await patchTask(eventId, task.taskId, { starred: next });
    } catch {
      setStarredInList(task.taskId, !next);
      setStarFailed(true);
    } finally {
      setStarring(null);
      void queryClient.invalidateQueries({ queryKey: ["events", eventId, "tasks"] });
    }
  }
  const star = canStar ? { busy: starring, onToggle: (task: TaskListItem, next: boolean) => void toggleStar(task, next) } : undefined;
  // 달력에서 누른 업무는 옆 서랍으로 연다. 목록·내 할 일은 상세 화면으로 간다.
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);

  return (
    <OperatorShell
      title="할 일"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
    >
      <div className="event-tasks">
        {tasks.isPending ? <p>불러오는 중이에요.</p> : null}
        {tasks.isError ? (
          <RetryButton onClick={() => reloadQuery(tasks)}>
            다시 시도
          </RetryButton>
        ) : null}
        {tasks.data && tasks.data.page.totalItems === 0 ? <p>아직 할 일이 없어요</p> : null}
        {starFailed ? (
          <p className="event-tasks__alert" role="alert">
            {sentenceLines("중요 표시를 바꾸지 못했어요. 다시 시도해 주세요.")}
          </p>
        ) : null}
        {tasks.data || canWrite ? (
          <div className="event-tasks__toolbar">
            {tasks.data ? (
              <div className="event-tasks__tabs" role="group" aria-label="보기">
                {VIEW_TABS.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    className="event-tasks__tab"
                    aria-pressed={view === tab.value}
                    onClick={() => setView(tab.value)}
                  >
                    <TabGlyph view={tab.value} />
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="event-tasks__actions">
              {tasks.data && tasks.data.page.totalItems > 0 ? (
                <label className="event-tasks__search">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
                    <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                  <input
                    type="search"
                    value={query}
                    placeholder="할 일 검색"
                    aria-label="할 일 검색"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
              ) : null}
              {canWrite ? (
                <Button type="button" variant="primary" size={40} className="event-tasks__add" onClick={() => setCreating({ startDate: "", dueDate: "" })}>
                  <PlusIcon />
                  할 일 추가
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {teamList.length > 0 && !needle ? (
          <TeamLines
            eventId={eventId}
            teams={teamList}
            renderTasks={(items) => <TaskRows tasks={starredFirst(byDateTime(items))} eventId={eventId} back={location.search} today={today} />}
          />
        ) : null}
        {needle && tasks.data && tasks.data.page.totalItems > 0 && shown.length === 0 ? <p>찾는 할 일이 없어요.</p> : null}
        {tasks.data && tasks.data.page.totalItems > 0 && view === "mine" ? (
          <MyTasks tasks={shown} userId={me.data?.userId} today={today} eventId={eventId} back={location.search} star={star} />
        ) : null}
        {/* 업무가 없어도 달력은 그린다: 팀 Staff는 추천 업무가 없어 빈 화면이 된다. */}
        {tasks.data && view === "month" ? (
          <>
            <TaskMonth
              tasks={shown}
              period={{ startDate: event.startDate, endDate: event.endDate }}
              today={today}
              wide={wide}
              month={shownMonth}
              onMonthChange={setMonth}
              operatorIds={operators.data?.items.map((operator) => operator.userId)}
              onOpen={setDrawerTaskId}
              onPick={
                canWrite
                  ? (range) => setCreating({ startDate: range.startDate === range.dueDate ? "" : range.startDate, dueDate: range.dueDate })
                  : undefined
              }
            />
            {shown.some((task) => task.dueDate === null) ? (
              <section className="event-tasks__undated" aria-label="날짜 없는 할 일">
                <h3>날짜 없는 할 일</h3>
                <TaskRows
                  tasks={starredFirst(shown.filter((task) => task.dueDate === null))}
                  eventId={eventId}
                  back={location.search}
                  star={star}
                  today={today}
                />
              </section>
            ) : null}
          </>
        ) : null}
        {tasks.data && view === "list" && shown.length > 0 ? (
          <StatusGroups today={today} tasks={shown} eventId={eventId} back={location.search} star={star} />
        ) : null}
        {/* 업무를 만들 권한이 없으면 추천 목록도 보이지 않는다: 체크해도 추가할 수 없기 때문이다 (#667). */}
        {!canWrite || inTeam ? null : open ? (
          <TaskSuggestionPanel
            eventId={eventId}
            titles={tasks.data?.items.map((task) => task.title) ?? []}
            suggester={suggester}
            // The plan runs over the months up to the event, mostly not this one (DEC-127): show it as a list.
            onPlanAdded={() => setView("list")}
          />
        ) : (
          <Button type="button" variant="tertiary" size={40} onClick={() => setPanelOpen(true)}>
            추천 할 일 보기
          </Button>
        )}
        {/* 서랍은 이 안에 둔다: 넓은 화면의 framed 본문은 직계 자식마다 좌우 여백을 주기 때문이다. */}
        {drawerTaskId ? <TaskDrawer event={event} taskId={drawerTaskId} onClose={() => setDrawerTaskId(null)} /> : null}
        {creating ? (
          <TaskCreateDrawer
            eventId={eventId}
            initial={creating}
            teams={teamList.length > 0 ? teamList : undefined}
            onClose={() => setCreating(null)}
            onCreated={() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.teams(eventId) });
              return reloadQuery(tasks);
            }}
          />
        ) : null}
      </div>
    </OperatorShell>
  );
}

/** 내가 맡은 열린 업무를 마감 지남 → 이번 주 → 그 뒤 → 마감 없음으로 묶어 보인다 (#1139). 묶음 안에서는 별표 업무가 위로 온다 (#1138). */
function MyTasks({
  tasks,
  userId,
  today,
  eventId,
  back,
  star,
}: {
  tasks: readonly TaskListItem[];
  userId: string | undefined;
  today: string;
  eventId: string;
  back: string;
  star?: StarControl;
}) {
  if (!userId) return null;
  const groups = myTaskGroups(tasks, userId, today);
  if (groups.length === 0) return <p>맡은 할 일 중 진행 중인 것이 없어요.</p>;
  return (
    <>
      {groups.map((group) => (
        <section key={group.key} className="event-tasks__undated" aria-label={MY_GROUP_TITLE[group.key]}>
          <h3>{MY_GROUP_TITLE[group.key]}</h3>
          <TaskRows tasks={starredFirst(group.tasks)} eventId={eventId} back={back} star={star} today={today} />
        </section>
      ))}
    </>
  );
}

/** 목록 보기 (Figma P07-01): 상태별 묶음. 빈 묶음은 두지 않는다. 묶음 안은 날짜순, 별표 업무가 위로 (#1138). */
function StatusGroups({
  tasks,
  eventId,
  back,
  star,
  today,
}: {
  tasks: readonly TaskListItem[];
  eventId: string;
  back: string;
  star?: StarControl;
  today: string;
}) {
  return (
    <>
      {STATUS_GROUPS.map(({ status, title }) => {
        const items = tasks.filter((task) => task.status === status);
        if (items.length === 0) return null;
        return (
          <section key={status} className="event-tasks__group" aria-label={title}>
            <h3 className="event-tasks__group-title">
              <span className={`event-tasks__group-dot event-tasks__group-dot--${status.toLowerCase()}`} aria-hidden="true" />
              {title}
              <span className="event-tasks__group-count">{items.length}개</span>
            </h3>
            <TaskRows tasks={starredFirst(byDateTime(items))} eventId={eventId} back={back} star={star} today={today} grouped />
          </section>
        );
      })}
    </>
  );
}

type StarControl = { busy: string | null; onToggle: (task: TaskListItem, next: boolean) => void };

/**
 * 업무 행. 별(#1138)은 카드 왼쪽 자리에 둔다: 고칠 수 있으면 별 버튼(취소된 업무는 잠김), 아니면 단
 * 업무에만 별. 버튼이 링크 안에 들어가지 않게 카드 옆 형제로 둔다.
 */
function TaskRows({
  tasks,
  eventId,
  back,
  star,
  today,
  grouped = false,
}: {
  tasks: readonly TaskListItem[];
  eventId: string;
  back: string;
  star?: StarControl;
  today: string;
  /** 상태 묶음 안: 상태는 묶음 머리가 말하니 배지를 뺀다. */
  grouped?: boolean;
}) {
  return (
    <ul className={`event-tasks__rows${grouped ? " event-tasks__rows--grouped" : ""}`}>
      {tasks.map((task) => {
        const time = leadTime(task);
        return (
        <li key={task.taskId} className="event-tasks__row">
          {star ? (
            <TaskStarButton
              size={40}
              taskTitle={task.title}
              starred={task.starred}
              disabled={star.busy !== null || task.status === "CANCELLED"}
              onToggle={(next) => star.onToggle(task, next)}
            />
          ) : task.starred ? (
            <TaskStarMark size={20} />
          ) : null}
          <Link className="scene-press scene-press--card" to={`/events/${eventId}/tasks/${task.taskId}`} state={{ back }}>
            <span className="event-tasks__title">
              {time ? <span className="event-tasks__time">{time}</span> : null}
              {task.title}
            </span>
            {grouped ? null : (
              <span className="event-tasks__status">
                <span className={`event-tasks__badge event-tasks__badge--${task.status.toLowerCase()}`}>
                  <span className="event-tasks__badge-dot" aria-hidden="true" />
                  {taskStatusLabel(task.status)}
                </span>
              </span>
            )}
            <span className={`event-tasks__meta event-tasks__period${overdue(task, today) ? " event-tasks__period--late" : ""}`}>
              {task.dueDate ? (
                <>
                  <CalendarGlyph />
                  {periodText(task)}
                  {overdue(task, today) ? " 지남" : null}
                </>
              ) : null}
            </span>
            <span className="event-tasks__meta event-tasks__count">
              {task.checklist.total > 0 ? (
                <span className="event-tasks__progress">
                  <ChecklistGlyph />
                  {`${task.checklist.done}/${task.checklist.total}`}
                </span>
              ) : null}
            </span>
            <AssigneeCell assignees={task.assignees} />
            <span className="scene-chevron scene-chevron--end" aria-hidden="true" />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}

/** 담당 칸: 칸이 좁으면 주 담당자 이름을 줄이고 "외 N명"은 남긴다. */
function AssigneeCell({ assignees }: { assignees: readonly TaskAssignee[] }) {
  const primary = primaryAssignee(assignees);
  const others = secondaryAssignees(assignees).length;
  const name = primary ? primary.displayName : others > 0 ? `부담당자 ${others}명` : "담당 없음";
  const more = primary && others > 0 ? ` 외 ${others}명` : "";
  return (
    <span className="event-tasks__meta event-tasks__assignee" title={`${name}${more}`}>
      <span className="event-tasks__assignee-name">{name}</span>
      {more ? <span className="event-tasks__assignee-more">{more}</span> : null}
    </span>
  );
}

/** 마감 칸 앞 달력 (Figma SCENE / Work / List Row "Due"). */
function CalendarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** 체크 칸 앞 목록 (Figma SCENE / Work / List Row "Checklist Progress"). */
function ChecklistGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M2.5 4h2M2.5 8h2M2.5 12h2M6.5 4h7M6.5 8h7M6.5 12h7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** 보기 탭 앞 아이콘 (Figma P07-01 View Tabs, 17px). */
function TabGlyph({ view }: { view: View }) {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      {view === "month" ? (
        <>
          <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </>
      ) : view === "list" ? (
        <path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      ) : (
        <>
          <circle cx="8" cy="5.5" r="2.75" stroke="currentColor" strokeWidth="1.2" />
          <path d="M3 13.5c.6-2.4 2.6-3.75 5-3.75s4.4 1.35 5 3.75" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
