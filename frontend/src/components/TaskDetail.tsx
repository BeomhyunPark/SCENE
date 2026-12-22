import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { enabledFeatures } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import { getMyPermissions, listOperators } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { getTaskSuggestAvailable, requestChecklistSuggestions } from "../api/taskSuggest";
import {
  addChecklistItem,
  CHECKLIST_LABEL_MAX,
  CHECKLIST_MAX,
  completeTask,
  deleteChecklistItem,
  deleteTask,
  getTask,
  patchTask,
  primaryAssignee,
  renameChecklistItem,
  reopenTask,
  secondaryAssignees,
  setItemChecked,
  TASK_DESCRIPTION_MAX,
  type TaskAssignee,
  type TaskDetail as TaskBody,
  type TaskProgress,
} from "../api/tasks";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { AiButton } from "./AiButton";
import { AssigneePicker, type AssigneeOption } from "./AssigneePicker";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import { PlusIcon } from "./Icon";
import { RowMenu } from "./RowMenu";
import { blockedCopy, taskFieldCopy, taskStatusLabel } from "./taskCopy";
import { AllDayCheck, TaskSchedule } from "./TaskSchedule";
import { TaskStarButton, TaskStarMark } from "./TaskStar";
import { scheduleProblem, withAllDay, scheduleText } from "./taskMonth";
import "./OperationDrawer.css";
import "./TaskCreateDrawer.css";
import "./TaskDetail.css";
import { RetryButton } from "./RetryButton";
import { Select } from "./Select";
import { sentenceLines } from "./sentenceLines";
import { listTeams } from "../api/teams";
import { useSay } from "./eventWordsContext";

export function TaskDetail() {
  const { eventId = "", taskId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <Detail event={event} spaceName={spaceName} taskId={taskId} />}
    </EventScreen>
  );
}

/** 달력에서 업무를 누르면 옆 서랍으로 연다: 상세 화면과 같은 내용을 520px 서랍에 담는다. */
export function TaskDrawer({ event, taskId, onClose }: { event: EventDetail; taskId: string; onClose: () => void }) {
  return <Detail event={event} taskId={taskId} onClose={onClose} />;
}

function Detail({ event, spaceName, taskId, onClose }: { event: EventDetail; spaceName?: string; taskId: string; onClose?: () => void }) {
  const t = useSay();
  const navigate = useNavigate();
  // 달력에서 열었으면 보던 보기·달로 돌아간다 (#694).
  const backSearch = (useLocation().state as { back?: string } | null)?.back ?? "";
  const queryClient = useQueryClient();
  const eventId = event.eventId;
  const task = useQuery({
    queryKey: queryKeys.task(eventId, taskId),
    queryFn: () => getTask(eventId, taskId),
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const operators = useQuery({
    queryKey: queryKeys.operators(eventId),
    queryFn: () => listOperators(eventId),
  });
  // 팀 (#1273): the 준비팀 moves a task between teams; a team STAFF never sees the choice.
  const teamsOn = enabledFeatures(event).has("teams") && !event.myTeamId;
  const teams = useQuery({
    queryKey: queryKeys.teams(eventId),
    queryFn: ({ signal }) => listTeams(eventId, signal),
    enabled: teamsOn,
  });
  const teamList = teamsOn ? (teams.data?.items ?? []) : [];
  const serverTitle = task.data?.title ?? "";
  const [titleSource, setTitleSource] = useState(serverTitle);
  const [title, setTitle] = useState(serverTitle);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [alert, setAlert] = useState("");
  const [field, setField] = useState("");
  const [readOnly, setReadOnly] = useState(event.lifecycleStatus === "ARCHIVED");
  const [confirm, setConfirm] = useState<"cancel" | "delete" | null>(null);
  const [pending, setPending] = useState(false);
  // 체크리스트 편집 (#1000): 이름을 고치는 항목 하나와, 새 항목 입력 칸.
  const [editing, setEditing] = useState<{ itemId: string; label: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  // AI로 체크리스트 추천 (#1072): 키가 있을 때만 버튼. 후보는 고른 것만 넣는다.
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const refreshCredits = useRefreshAiCredits(eventId);
  const [aiItems, setAiItems] = useState<string[] | null>(null);
  const [aiPicked, setAiPicked] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [aiFailure, setAiFailure] = useState<"failed" | "limit" | "credits" | null>(null);
  const mayWrite = !readOnly && (permissions.data?.effective.includes("TASK_WRITE") ?? false);
  // #695: a cancelled task keeps its fields read-only; only delete stays.
  const cancelled = task.data?.status === "CANCELLED";
  const canWrite = mayWrite && !cancelled;
  if (serverTitle !== titleSource) {
    setTitleSource(serverTitle);
    setTitle(serverTitle);
  }
  // 내용: 칸을 떠날 때 저장한다. 서버 값이 바뀌면 칸도 맞춘다.
  const serverDescription = task.data?.description ?? "";
  const [descriptionSource, setDescriptionSource] = useState(serverDescription);
  const [description, setDescription] = useState(serverDescription);
  if (serverDescription !== descriptionSource) {
    setDescriptionSource(serverDescription);
    setDescription(serverDescription);
  }
  // 기간 (#475)과 시각 (#833): kept as typed until saved, reset when the server's values change.
  const serverDates = `${task.data?.startDate ?? ""}|${task.data?.dueDate ?? ""}|${task.data?.startTime ?? ""}|${task.data?.dueTime ?? ""}`;
  const [datesSource, setDatesSource] = useState(serverDates);
  const [startDate, setStartDate] = useState(task.data?.startDate ?? "");
  const [dueDate, setDueDate] = useState(task.data?.dueDate ?? "");
  const [startTime, setStartTime] = useState(task.data?.startTime ?? "");
  const [dueTime, setDueTime] = useState(task.data?.dueTime ?? "");
  // 종일: 서버에 시각이 하나도 없으면 켜진 상태다. 서버 값이 바뀌면 다시 따른다.
  const [allDay, setAllDay] = useState(!task.data?.startTime && !task.data?.dueTime);
  const allDayId = useId();
  if (serverDates !== datesSource) {
    setDatesSource(serverDates);
    setAllDay(!task.data?.startTime && !task.data?.dueTime);
    setStartDate(task.data?.startDate ?? "");
    setDueDate(task.data?.dueDate ?? "");
    setStartTime(task.data?.startTime ?? "");
    setDueTime(task.data?.dueTime ?? "");
  }

  // 바뀌면 바로 저장 (#493, Figma P07-D01에는 저장 버튼이 없다): 제목은 칸을 떠나거나 Enter, 기간은 두 날짜 칸을 떠날 때.
  function saveTitle() {
    const trimmed = title.trim();
    if (trimmed === serverTitle) return;
    if (!trimmed) {
      setField("할 일 제목을 입력해 주세요.");
      return;
    }
    void run(() => patchTask(eventId, taskId, { title: trimmed }));
  }

  function saveDescription() {
    if (description.trim() === serverDescription) return;
    void run(() => patchTask(eventId, taskId, { description: description.trim() || null }));
  }

  // 시각은 고르는 즉시 저장한다(담당자처럼). 날짜 칸에 아직 저장하지 않은 값이 있으면 함께 저장한다.
  function saveDates(times: { startTime?: string; dueTime?: string } = {}) {
    const next = {
      startDate: startDate || null,
      dueDate: dueDate || null,
      startTime: (times.startTime ?? startTime) || null,
      dueTime: (times.dueTime ?? dueTime) || null,
    };
    if (!next.startDate) next.startTime = null;
    if (!next.dueDate) next.dueTime = null;
    if (`${next.startDate ?? ""}|${next.dueDate ?? ""}|${next.startTime ?? ""}|${next.dueTime ?? ""}` === serverDates) return;
    const problem = scheduleProblem(next);
    if (problem) {
      setField(taskFieldCopy[problem]);
      return;
    }
    // 날짜는 지금처럼 함께 보내고, 시각은 바뀐 쪽만 보낸다. 날짜를 지우면 서버가 그 시각도 지운다.
    const patch: Parameters<typeof patchTask>[2] = { startDate: next.startDate, dueDate: next.dueDate };
    if (next.startTime !== (task.data?.startTime ?? null) && (next.startDate || next.startTime)) patch.startTime = next.startTime;
    if (next.dueTime !== (task.data?.dueTime ?? null) && (next.dueDate || next.dueTime)) patch.dueTime = next.dueTime;
    void run(() => patchTask(eventId, taskId, patch), "기간을 저장했어요.");
  }

  function saveRename() {
    if (!editing) return;
    const current = task.data?.checklist.items.find((item) => item.itemId === editing.itemId);
    const label = editing.label.trim();
    setEditing(null);
    if (!current || !label || label === current.label) return;
    void run(() => renameChecklistItem(eventId, taskId, editing.itemId, label));
  }

  async function saveNewItem(keepOpen: boolean) {
    const label = (adding ?? "").trim();
    if (!label) {
      setAdding(null);
      return;
    }
    setAdding(keepOpen ? "" : null);
    await run(() => addChecklistItem(eventId, taskId, label));
  }

  async function askChecklist() {
    setAiFailure(null);
    setAsking(true);
    try {
      // 방금 적은 설명이 아직 저장 전이면 먼저 저장해야 AI가 그 설명을 본다.
      if (description.trim() !== serverDescription) {
        await run(() => patchTask(eventId, taskId, { description: description.trim() || null }));
      }
      const items = await requestChecklistSuggestions(eventId, taskId);
      setAiItems(items);
      setAiPicked(items);
    } catch (error) {
      if (isApiError(error, "AI_CREDITS_EXHAUSTED")) setAiFailure("credits");
      else if (isApiError(error, "AI_DAILY_LIMIT")) setAiFailure("limit");
      else if (isApiError(error, "AI_FAILED") || isApiError(error, "UNEXPECTED")) setAiFailure("failed");
      else fail(error);
    } finally {
      setAsking(false);
      refreshCredits();
    }
  }

  async function addPicked() {
    const chosen = (aiItems ?? []).filter((label) => aiPicked.includes(label));
    if (chosen.length === 0) return;
    setNotice("");
    setAlert("");
    setField("");
    setPending(true);
    const left: string[] = [];
    for (const [index, label] of chosen.entries()) {
      try {
        merge(await addChecklistItem(eventId, taskId, label));
      } catch (caught) {
        // 업무가 잠겼거나 꽉 찼으면 남은 것도 넣을 수 없다.
        fail(caught);
        left.push(...chosen.slice(index));
        break;
      }
    }
    setPending(false);
    setAiItems(left.length > 0 ? left : null);
    setAiPicked(left);
    await queryClient.invalidateQueries({ queryKey: ["events", eventId, "tasks", 0] });
  }

  function merge(progress: TaskProgress) {
    queryClient.setQueryData<TaskBody>(queryKeys.task(eventId, taskId), (current) =>
      current ? { ...current, ...progress, title: current.title } : current,
    );
  }

  function fail(caught: unknown): boolean {
    if (isApiError(caught, "RESOURCE_NOT_FOUND")) {
      setAlert("할 일을 찾을 수 없어요.");
      void queryClient.invalidateQueries({ queryKey: ["events", eventId, "tasks"] });
      return true;
    }
    if (isApiError(caught, "NOT_A_MEMBER")) {
      navigate("/events");
      return true;
    }
    if (isApiError(caught, "FORBIDDEN")) {
      setAlert("이 할 일을 바꿀 권한이 없어요.");
      void reloadQuery(task);
      return true;
    }
    if (isApiError(caught, "TASK_VERSION_CONFLICT")) {
      const next = caught.extensions.task;
      if (isProgress(next)) merge(next);
      setAlert("다른 사람이 먼저 이 할 일을 바꿨어요. 최신 상태를 확인하고 다시 시도해 주세요.");
      return true;
    }
    if (isApiError(caught, "INVALID_TASK_STATE")) {
      const next = caught.extensions.task;
      if (isProgress(next)) merge(next);
      const reasonCode = caught.extensions.reason;
      if (reasonCode === "CHECKLIST_INCOMPLETE") setAlert("체크 항목을 모두 확인해야 완료할 수 있어요.");
      else if (reasonCode === "TASK_CANCELLED") setAlert("취소된 할 일이에요.");
      else if (reasonCode === "TASK_DONE") setAlert("끝난 할 일이에요. 다시 진행으로 돌리면 바꿀 수 있어요.");
      else setAlert("저장하지 못했어요. 다시 시도해 주세요.");
      return true;
    }
    if (isApiError(caught, "EVENT_ARCHIVED")) {
      const next = caught.extensions.task;
      if (isProgress(next)) merge(next);
      setReadOnly(true);
      setAlert("보관한 행사는 바꿀 수 없어요.");
      return true;
    }
    if (isApiError(caught, "VALIDATION_FAILED")) {
      const name = caught.errors?.[0]?.field ?? "";
      setField(taskFieldCopy[name] ?? "저장하지 못했어요. 다시 시도해 주세요.");
      return true;
    }
    setAlert("저장하지 못했어요. 다시 시도해 주세요.");
    return true;
  }

  async function run(action: () => Promise<TaskProgress | TaskBody | void>, quiet?: string) {
    setNotice("");
    setAlert("");
    setField("");
    setPending(true);
    try {
      const result = await action();
      if (result && "outcome" in result) {
        if ("title" in result) {
          queryClient.setQueryData(queryKeys.task(eventId, taskId), result);
        } else if (result.outcome) {
          merge(result);
        }
        if (result.outcome === "ALREADY_DONE") setNotice("이미 끝난 할 일이에요.");
        if (result.outcome === "ALREADY_OPEN") setNotice("이미 진행 중이에요.");
      }
      if (quiet) setNotice(quiet);
      await queryClient.invalidateQueries({ queryKey: ["events", eventId, "tasks", 0] });
    } catch (caught) {
      fail(caught);
    } finally {
      setPending(false);
    }
  }

  if (task.isPending) {
    return onClose ? (
      <TaskDrawerFrame onClose={onClose}>
        <p className="task-detail__drawer-note">불러오는 중이에요.</p>
      </TaskDrawerFrame>
    ) : (
      <OperatorStatus title="할 일" busy message="불러오는 중이에요." spaceName={spaceName} />
    );
  }
  if (alert === "할 일을 찾을 수 없어요." || isApiError(task.error, "RESOURCE_NOT_FOUND")) {
    if (onClose) {
      return (
        <TaskDrawerFrame onClose={onClose}>
          <p className="task-detail__drawer-note" role="alert">
            할 일을 찾을 수 없어요.
          </p>
        </TaskDrawerFrame>
      );
    }
    return (
      <OperatorShell
        title="할 일"
        spaceName={spaceName}
        eventName={event.name}
        leading={<BackLink to={`/events/${eventId}/tasks${backSearch}`} label="할 일 목록" />}
      >
        <div className="operator-status">
          <p role="alert">할 일을 찾을 수 없어요.</p>
        </div>
      </OperatorShell>
    );
  }
  if (task.isError || !task.data) {
    if (onClose) {
      return (
        <TaskDrawerFrame onClose={onClose}>
          <p className="task-detail__drawer-note">불러오지 못했어요.</p>
          <RetryButton onClick={() => reloadQuery(task)}>다시 시도</RetryButton>
        </TaskDrawerFrame>
      );
    }
    return (
      <OperatorStatus
        title="할 일"
        message="불러오지 못했어요."
        spaceName={spaceName}
        action={
          <RetryButton onClick={() => reloadQuery(task)}>
            다시 시도
          </RetryButton>
        }
      />
    );
  }

  const body = task.data;
  const primary = primaryAssignee(body.assignees);
  const secondaries = secondaryAssignees(body.assignees);
  // 담당자는 업무와 같은 팀 사람만 (#1273). 팀 사람은 서버가 이미 자기 팀만 준다.
  const sameTeam = (operators.data?.items ?? []).filter(
    (operator) => teamList.length === 0 || (operator.teamId ?? null) === (body.teamId ?? null),
  );
  const reasonText = blockedCopy(body.actions.blockedReason);
  // 항목 추가·이름·삭제는 체크와 같은 사람·같은 때다 (#999): 완료·취소된 업무와 보관한 행사는 막힌다.
  const canEditItems = body.actions.canCheck && !readOnly;

  const frame = (children: ReactNode) =>
    onClose ? (
      <TaskDrawerFrame onClose={onClose}>{children}</TaskDrawerFrame>
    ) : (
      <OperatorShell
        title="할 일"
        spaceName={spaceName}
        eventName={event.name}
        eventHref={`/events/${eventId}`}
        framed
        leading={<BackLink to={`/events/${eventId}/tasks${backSearch}`} label="할 일 목록" />}
      >
        {children}
      </OperatorShell>
    );

  return frame(
    <>
      <div className={onClose ? "task-detail task-detail--drawer" : "task-detail"}>
        <div className="task-detail__main">
          <div className="task-detail__title-row">
          {/* 중요 표시 (#1138): 만들기 창·목록과 같은 별 버튼. 고칠 수 없으면 단 업무에만 별을 보인다. */}
          {canWrite ? (
            <TaskStarButton
              size={40}
              starred={body.starred}
              disabled={pending}
              onToggle={(next) => void run(() => patchTask(eventId, taskId, { starred: next }))}
            />
          ) : body.starred ? (
            <TaskStarMark size={20} />
          ) : null}
          {canWrite ? (
            <input
              className="task-detail__title"
              aria-label="할 일 제목"
              value={title}
              onChange={(change) => setTitle(change.target.value)}
              onBlur={saveTitle}
              onKeyDown={(key) => {
                if (key.key === "Enter") {
                  key.preventDefault();
                  saveTitle();
                }
                if (key.key === "Escape") setTitle(serverTitle);
              }}
            />
          ) : (
            <h2 className="task-detail__title">{body.title}</h2>
          )}
          </div>
          {canWrite ? (
            <textarea
              className="task-detail__description"
              aria-label="내용"
              value={description}
              maxLength={TASK_DESCRIPTION_MAX}
              placeholder="할 일의 목적과 필요한 내용을 입력해 주세요."
              onChange={(change) => setDescription(change.target.value)}
              onBlur={saveDescription}
            />
          ) : body.description ? (
            <p className="task-detail__description task-detail__description--read">{body.description}</p>
          ) : null}
          {notice ? <p className="task-detail__notice" role="status">{notice}</p> : null}
          {alert ? <p className="task-detail__alert" role="alert">{sentenceLines(alert)}</p> : null}
          {field ? <p className="task-detail__alert" role="alert">{sentenceLines(field)}</p> : null}
          {body.checklist.items.length > 0 || canEditItems ? (
            <section className="task-detail__checklist" aria-labelledby="task-detail-checklist">
              <div className="task-detail__section-head">
                <h3 id="task-detail-checklist">체크리스트</h3>
                {body.checklist.total > 0 ? (
                  <span>
                    {body.checklist.done}/{body.checklist.total} 완료
                  </span>
                ) : null}
              </div>
              <ul className="task-detail__items">
                {body.checklist.items.map((item) => (
                  <li key={item.itemId} className="task-detail__item">
                    {editing?.itemId === item.itemId ? (
                      <input
                        className="task-detail__item-input"
                        aria-label={`${item.label} 이름`}
                        autoFocus
                        value={editing.label}
                        maxLength={CHECKLIST_LABEL_MAX}
                        onChange={(change) => setEditing({ itemId: item.itemId, label: change.target.value })}
                        onBlur={saveRename}
                        onKeyDown={(key) => {
                          if (key.key === "Enter" && !key.nativeEvent.isComposing) {
                            key.preventDefault();
                            saveRename();
                          }
                          if (key.key === "Escape") setEditing(null);
                        }}
                      />
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          aria-label={item.label}
                          checked={item.checked}
                          disabled={!body.actions.canCheck || readOnly}
                          onChange={(event) => {
                            event.currentTarget.checked = item.checked;
                            const previous = queryClient.getQueryData<TaskBody>(queryKeys.task(eventId, taskId));
                            if (previous) {
                              queryClient.setQueryData<TaskBody>(queryKeys.task(eventId, taskId), {
                                ...previous,
                                checklist: {
                                  ...previous.checklist,
                                  items: previous.checklist.items.map((row) =>
                                    row.itemId === item.itemId ? { ...row, checked: !row.checked } : row,
                                  ),
                                },
                              });
                            }
                            void run(async () => {
                              try {
                                return await setItemChecked(eventId, taskId, item.itemId, !item.checked);
                              } catch (caught) {
                                if (previous) queryClient.setQueryData(queryKeys.task(eventId, taskId), previous);
                                throw caught;
                              }
                            });
                          }}
                        />
                        <span>{item.label}</span>
                      </label>
                    )}
                    {canEditItems && editing?.itemId !== item.itemId ? (
                      <RowMenu
                        label={`${item.label} 메뉴`}
                        disabled={pending}
                        items={[
                          { label: "이름 바꾸기", onSelect: () => setEditing({ itemId: item.itemId, label: item.label }) },
                          {
                            label: "삭제",
                            danger: true,
                            onSelect: () => void run(() => deleteChecklistItem(eventId, taskId, item.itemId)),
                          },
                        ]}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              {canEditItems && adding !== null ? (
                <div className="task-detail__item task-detail__item--new">
                  <span className="task-detail__item-box" aria-hidden="true" />
                  <input
                    className="task-detail__item-input"
                    aria-label="새 체크리스트 항목"
                    autoFocus
                    value={adding}
                    maxLength={CHECKLIST_LABEL_MAX}
                    placeholder="체크리스트 항목 입력"
                    disabled={pending}
                    onChange={(change) => setAdding(change.target.value)}
                    onBlur={() => void saveNewItem(false)}
                    onKeyDown={(key) => {
                      // Enter는 저장하고 다음 항목을 이어서 적게 칸을 남긴다.
                      if (key.key === "Enter" && !key.nativeEvent.isComposing) {
                        key.preventDefault();
                        void saveNewItem(body.checklist.total + 1 < CHECKLIST_MAX);
                      }
                      if (key.key === "Escape") setAdding(null);
                    }}
                  />
                </div>
              ) : null}
              {canEditItems && body.checklist.total < CHECKLIST_MAX && (adding === null || (aiAvailable.data === true && aiItems === null)) ? (
                <div className="task-detail__item-actions">
                  {adding === null ? (
                    <button type="button" className="task-detail__item-add scene-press scene-press--quiet" disabled={pending} onClick={() => setAdding("")}>
                      <PlusIcon size={16} />
                      항목 추가
                    </button>
                  ) : null}
                  {aiAvailable.data === true && aiItems === null ? (
                    <AiButton type="button" variant="secondary" size={32} loading={asking} disabled={asking || pending} onClick={() => void askChecklist()}>
                      AI로 체크리스트 추천
                    </AiButton>
                  ) : null}
                </div>
              ) : null}
              {canEditItems && aiAvailable.data === true && aiItems === null && body.checklist.total < CHECKLIST_MAX ? (
                <AiCreditLine eventId={eventId} />
              ) : null}
              {canEditItems && aiItems !== null ? (
                <div className="task-detail__ai" role="group" aria-label="추천 항목">
                  {aiItems.length === 0 ? (
                    <p className="task-detail__hint">더 추천할 항목이 없어요.</p>
                  ) : (
                    <ul className="task-detail__items">
                      {aiItems.map((label) => (
                        <li key={label}>
                          <label>
                            <input
                              type="checkbox"
                              checked={aiPicked.includes(label)}
                              onChange={(change) =>
                                setAiPicked((current) =>
                                  change.target.checked ? [...current, label] : current.filter((item) => item !== label),
                                )
                              }
                            />
                            <span>{label}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="task-detail__ai-actions">
                    {aiItems.length > 0 ? (
                      <Button type="button" variant="primary" size={32} loading={pending} disabled={aiPicked.length === 0} onClick={() => void addPicked()}>
                        선택한 항목 추가 ({aiPicked.length})
                      </Button>
                    ) : null}
                    <Button type="button" variant="tertiary" size={32} disabled={pending} onClick={() => setAiItems(null)}>
                      닫기
                    </Button>
                  </div>
                </div>
              ) : null}
              {aiFailure ? (
                <p className="task-detail__alert" role="alert">
                  {sentenceLines(
                    aiFailure === "credits"
                      ? `${AI_CREDITS_EXHAUSTED_TEXT} 직접 추가해 주세요.`
                      : aiFailure === "limit"
                        ? "오늘은 더 추천받을 수 없어요."
                        : "추천을 받지 못했어요. 직접 추가해 주세요.",
                  )}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
        <aside className="task-detail__panel">
          <div className="task-detail__prop">
            <span className="task-detail__label">현재 상태</span>
            <span className={`task-detail__status task-detail__status--${body.status.toLowerCase()}`}>{taskStatusLabel(body.status)}</span>
          </div>
          {teamList.length > 0 ? (
            <div className="task-detail__prop">
              <label className="task-detail__label" htmlFor="task-detail-team">
                {t`팀`}
              </label>
              {canWrite ? (
                <Select
                  id="task-detail-team"
                  className="task-detail__control"
                  value={body.teamId ?? ""}
                  options={[{ value: "", label: "준비팀" }, ...teamList.map((team) => ({ value: team.teamId, label: team.name }))]}
                  onChange={(value) => {
                    void run(() => patchTask(eventId, taskId, { teamId: value === "" ? null : value })).then(() =>
                      queryClient.invalidateQueries({ queryKey: queryKeys.teams(eventId) }),
                    );
                  }}
                />
              ) : (
                <span className="task-detail__value">{teamList.find((team) => team.teamId === body.teamId)?.name ?? "준비팀"}</span>
              )}
            </div>
          ) : null}
          <div className="task-detail__prop">
            <label className="task-detail__label" htmlFor="task-detail-assignee">
              주 담당자
            </label>
            {canWrite ? (
              <Select
                id="task-detail-assignee"
                className="task-detail__control"
                value={primary?.userId ?? ""}
                options={[
                  { value: "", label: "담당 없음" },
                  ...assigneeOptions(sameTeam, body.assignees).map((operator) => ({
                    value: operator.userId,
                    label: operator.displayName,
                  })),
                ]}
                onChange={(value) => {
                  void run(() => patchTask(eventId, taskId, { primaryAssigneeUserId: value === "" ? null : value }));
                }}
              />
            ) : (
              <span className="task-detail__value">{primary?.displayName ?? "담당 없음"}</span>
            )}
          </div>
          {canWrite && primary ? (
            <div className="task-detail__prop">
              <span className="task-detail__label" id="task-detail-secondary">
                부담당자
              </span>
              <AssigneePicker
                aria-labelledby="task-detail-secondary"
                options={assigneeOptions(sameTeam, secondaries).filter((operator) => operator.userId !== primary.userId)}
                value={secondaries.map((assignee) => assignee.userId)}
                disabled={pending}
                onChange={(next) => {
                  void run(() => patchTask(eventId, taskId, { secondaryAssigneeUserIds: next }));
                }}
              />
            </div>
          ) : secondaries.length > 0 ? (
            // 읽기 전용이거나, 주 담당자가 빠져 부담당자만 남은 업무(#834).
            <div className="task-detail__prop">
              <span className="task-detail__label">부담당자</span>
              <span className="task-detail__value">{secondaries.map((assignee) => assignee.displayName).join(", ")}</span>
            </div>
          ) : null}
          {canWrite ? (
            <div className="task-detail__prop">
              <div className="task-detail__label-row">
                <span className="task-detail__label">기간</span>
                <AllDayCheck
                  id={allDayId}
                  checked={allDay}
                  onChange={(next) => {
                    const draft = withAllDay({ startDate, dueDate, startTime, dueTime }, next);
                    setAllDay(next);
                    setStartTime(draft.startTime);
                    setDueTime(draft.dueTime);
                    // 바로 저장한다(시각 칸과 같다). 종일을 켜면 시각을 지운다.
                    saveDates({ startTime: draft.startTime, dueTime: draft.dueTime });
                  }}
                />
              </div>
              <TaskSchedule
                idPrefix="task-detail"
                value={{ startDate, dueDate, startTime, dueTime }}
                allDay={allDay}
                onChange={(next) => {
                  setStartDate(next.startDate);
                  setDueDate(next.dueDate);
                  setStartTime(next.startTime);
                  setDueTime(next.dueTime);
                }}
                onTimeChange={(next) => saveDates({ startTime: next.startTime, dueTime: next.dueTime })}
                onBlur={(blur) => {
                  if (!blur.currentTarget.contains(blur.relatedTarget as Node | null)) saveDates();
                }}
                onKeyDown={(key) => {
                  if (key.key === "Enter" && key.target instanceof HTMLInputElement) {
                    key.preventDefault();
                    saveDates();
                  }
                }}
              />
            </div>
          ) : body.dueDate ? (
            <div className="task-detail__prop">
              <div className="task-detail__label-row">
                <span className="task-detail__label">기간</span>
              </div>
              <span className="task-detail__value task-detail__period">{scheduleText(body)}</span>
            </div>
          ) : null}
          {!readOnly ? (
            <div className="task-detail__actions">
              {reasonText ? (
                <p id="task-detail-blocked" className="task-detail__hint">
                  {sentenceLines(reasonText)}
                </p>
              ) : null}
              {/* 완료와 다시 진행 중 지금 쓸 수 있는 쪽만 둔다(#483, Figma P07-D01은 "업무 완료" 하나). 취소한 업무는 어느 쪽도 쓸 수 없어 둘 다 숨긴다(#770). */}
              {body.status === "DONE" ? (
                <>
                  {body.actions.canReopen ? (
                    <div className="task-detail__prop">
                      <label className="task-detail__label" htmlFor="task-detail-reason">
                        사유 (선택)
                      </label>
                      <input
                        id="task-detail-reason"
                        className="task-detail__control"
                        aria-label="사유"
                        value={reason}
                        onChange={(change) => setReason(change.target.value)}
                      />
                    </div>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size={40}
                    disabled={!body.actions.canReopen || pending}
                    aria-describedby={reasonText ? "task-detail-blocked" : undefined}
                    onClick={() => void run(() => reopenTask(eventId, taskId, { version: body.version, reason: reason || undefined }))}
                  >
                    다시 진행
                  </Button>
                </>
              ) : cancelled ? null : (
                <Button
                  type="button"
                  variant="primary"
                  size={40}
                  disabled={!body.actions.canComplete || pending}
                  aria-describedby={reasonText ? "task-detail-blocked" : undefined}
                  onClick={() => void run(() => completeTask(eventId, taskId, body.version))}
                >
                  할 일 완료
                </Button>
              )}
              {mayWrite ? (
                <div className="task-detail__quiet">
                  {cancelled ? null : (
                    <Button type="button" variant="danger-text" size={40} onClick={() => setConfirm("cancel")}>
                      할 일 취소
                    </Button>
                  )}
                  <Button type="button" variant="danger-text" size={40} onClick={() => setConfirm("delete")}>
                    할 일 삭제
                  </Button>
                </div>
              ) : null}
            </div>
          ) : reasonText ? (
            <p className="task-detail__hint">{reasonText}</p>
          ) : null}
        </aside>
      </div>
      {confirm ? (
        <ConfirmDialog
          title={confirm === "delete" ? "할 일을 삭제할까요?" : "할 일을 취소할까요?"}
          onClose={() => setConfirm(null)}
          dismiss="닫기"
          actions={
            <>
              <DialogAction
                variant="danger"
                onClick={() => {
                  const mode = confirm;
                  setConfirm(null);
                  if (mode === "delete") {
                    void run(async () => {
                      await deleteTask(eventId, taskId);
                      if (onClose) onClose();
                      else navigate(`/events/${eventId}/tasks${backSearch}`);
                    });
                    return;
                  }
                  void run(() => patchTask(eventId, taskId, { status: "CANCELLED" }));
                }}
              >
                {confirm === "delete" ? "삭제" : "할 일 취소"}
              </DialogAction>
            </>
          }
        >
          {confirm === "delete" ? "삭제한 할 일은 목록에서 빠져요." : "취소한 할 일은 다시 진행으로 돌릴 수 없어요."}
        </ConfirmDialog>
      ) : null}
    </>,
  );
}

/** 서랍 바깥 틀: 덮개를 누르거나 Esc를 누르면 닫히고, 포커스는 서랍 안에서 돈다. */
function TaskDrawerFrame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (!panel.current) return;
      // 확인 창이 떠 있으면 Esc는 그 창이 먼저 받는다.
      if (event.key === "Escape" && !document.querySelector('[role="alertdialog"], dialog[open]')) {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(
        (element) => !element.hasAttribute("disabled") && element.tabIndex !== -1,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = active === panel.current || !panel.current.contains(active);
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus();
    };
  }, []);
  return (
    <div className="operation-drawer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={panel} className="operation-drawer__panel task-detail-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="task-create__head">
          <h2 id={titleId} className="task-create__title">
            할 일
          </h2>
          <button type="button" className="task-create__close scene-press scene-press--quiet" aria-label="닫기" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="task-detail-drawer__body">{children}</div>
      </div>
    </div>
  );
}

function isProgress(value: unknown): value is TaskProgress {
  return typeof value === "object" && value !== null && "taskId" in value && "version" in value && !("title" in value);
}

/** The event's operators, then any assignee no longer in that list, so they can still be taken off. */
function assigneeOptions(operators: readonly AssigneeOption[], assignees: readonly TaskAssignee[]): AssigneeOption[] {
  const known = new Set(operators.map((operator) => operator.userId));
  return [...operators, ...assignees.filter((assignee) => !known.has(assignee.userId))];
}
