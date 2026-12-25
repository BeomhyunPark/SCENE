import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { listOperators } from "../api/operators";
import type { Team } from "../api/teams";
import { queryKeys } from "../api/queryKeys";
import { CHECKLIST_LABEL_MAX, CHECKLIST_MAX, TASK_DESCRIPTION_MAX, createTask } from "../api/tasks";
import { getTaskSuggestAvailable, requestDraftChecklistSuggestions } from "../api/taskSuggest";
import { AiButton } from "./AiButton";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { AssigneePicker } from "./AssigneePicker";
import { PlusIcon } from "./Icon";
import { RowMenu } from "./RowMenu";
import { Select } from "./Select";
import { taskFieldCopy } from "./taskCopy";
import { TaskStarButton } from "./TaskStar";
import { AllDayCheck, TaskSchedule } from "./TaskSchedule";
import { scheduleProblem, withAllDay } from "./taskMonth";
import "./OperationDrawer.css";
import "./TaskCreateDrawer.css";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/**
 * 새 업무 만들기 (#493, Figma P07-D02 264:26418): 오른쪽에서 열리는 520px 서랍, 휴대폰에선 화면 전체.
 * 서버가 받는 칸(업무 제목·담당자·기간·내용)만 둔다. 담당자는 주 담당자 한 명과, 주 담당자를 고르면 열리는 부담당자 여러 명이다(#834). 기간은 `[날짜][시각] 부터 / [날짜][시각] 까지`이고, 시각은 10분 단위로 날짜가 있을 때만 고른다(#833). 내용은 Figma의 "설명" 칸이다. 라벨은 Figma의 "업무명" 대신 "업무 제목"(#656). 체크리스트는 Figma의 줄 입력과 "+ 체크리스트 추가"(#1000)이고 빈 줄은 보내지 않는다. Figma의 분류·첨부파일은 서버에 없어 넣지 않았다.
 * "AI로 체크리스트 추천"(#1459)은 지금 적은 제목·내용으로 받은 항목을 체크리스트 줄로 넣는다. 저장은 "할 일 만들기"뿐이다.
 * 월 달력에서 날짜를 골라 열면(#475) 기간이 채워진 채로 열린다.
 */
export function TaskCreateDrawer({
  eventId,
  initial,
  teams,
  onClose,
  onCreated,
}: {
  eventId: string;
  initial?: { startDate: string; dueDate: string };
  /** 팀 (#1273): the 준비팀 picks one of these; absent hides the picker. */
  teams?: readonly Team[];
  onClose: () => void;
  onCreated: () => Promise<unknown> | void;
}) {
  const t = useSay();
  const teamFieldId = useId();
  const [teamId, setTeamId] = useState("");
  const titleId = useId();
  const nameId = useId();
  const assigneeId = useId();
  const scheduleId = useId();
  const allDayId = useId();
  const secondaryId = useId();
  const descriptionId = useId();
  const checklistId = useId();
  const errorId = useId();
  const operators = useQuery({ queryKey: queryKeys.operators(eventId), queryFn: () => listOperators(eventId) });
  // A task's assignees are in its team (the 준비팀 when none is picked).
  const people = (operators.data?.items ?? []).filter((operator) => !teams || (operator.teamId ?? "") === teamId);
  const [title, setTitle] = useState("");
  const [primary, setPrimary] = useState("");
  const [secondaries, setSecondaries] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [startTime, setStartTime] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [description, setDescription] = useState("");
  // 중요 표시 (#1138): 상세·목록과 같은 별 버튼으로 켜고 끈다.
  const [starred, setStarred] = useState(false);
  // 체크리스트 줄 (#1000): key는 줄을 지워도 입력 칸이 섞이지 않게 둔다.
  // 적은 줄과 추천받은 줄은 체크된 채로 시작하고, 체크를 풀면(off) 할 일에 넣지 않는다 (#1459).
  const [checklist, setChecklist] = useState<{ key: number; label: string; off?: boolean }[]>([{ key: 0, label: "" }]);
  const nextKey = useRef(1);
  const focusKey = useRef<number | null>(null);
  const checklistRef = useRef<HTMLDivElement>(null);
  const aiAvailable = useQuery({
    queryKey: queryKeys.taskSuggest,
    queryFn: ({ signal }) => getTaskSuggestAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const refreshCredits = useRefreshAiCredits(eventId);
  const [asking, setAsking] = useState(false);
  const [aiMessage, setAiMessage] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  // 포커스는 업무 제목 칸으로 들어오고, Tab은 서랍 안에서 돌고, Esc로 닫히며, 닫으면 연 버튼으로 돌아간다.
  const panel = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  const pendingRef = useRef(false);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    pendingRef.current = pending;
  });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameInput.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (!panel.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!pendingRef.current) closeRef.current();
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

  useEffect(() => {
    if (focusKey.current === null) return;
    checklistRef.current?.querySelector<HTMLInputElement>(`[data-key="${focusKey.current}"]`)?.focus();
    focusKey.current = null;
  }, [checklist]);

  function addChecklistRow(after?: number) {
    const key = nextKey.current++;
    focusKey.current = key;
    setChecklist((rows) => {
      if (rows.length >= CHECKLIST_MAX) return rows;
      const at = after === undefined ? rows.length : rows.findIndex((row) => row.key === after) + 1;
      return [...rows.slice(0, at), { key, label: "" }, ...rows.slice(at)];
    });
  }

  async function askChecklist() {
    const trimmed = title.trim();
    setFieldError("");
    setAiMessage("");
    if (!trimmed) {
      setFieldError("할 일 제목을 입력해 주세요.");
      nameInput.current?.focus();
      return;
    }
    setAsking(true);
    try {
      const labels = await requestDraftChecklistSuggestions(eventId, {
        title: trimmed,
        description,
        checklist: checklist.map((row) => row.label.trim()).filter((label) => label.length > 0),
        teamId: teamId || null,
      });
      if (labels.length === 0) {
        setAiMessage("더 추천할 항목이 없어요.");
        return;
      }
      const added = labels.map((label) => ({ key: nextKey.current++, label }));
      // 빈 줄은 추천으로 채운다. 기다리는 동안 더 적은 줄은 그대로 둔다.
      setChecklist((rows) => [...rows.filter((row) => row.label.trim()), ...added].slice(0, CHECKLIST_MAX));
    } catch (caught) {
      if (isApiError(caught, "VALIDATION_FAILED")) {
        setFieldError(taskFieldCopy[caught.errors?.[0]?.field ?? ""] ?? "제목을 확인해 주세요.");
      } else if (isApiError(caught, "AI_CREDITS_EXHAUSTED")) setAiMessage(`${AI_CREDITS_EXHAUSTED_TEXT} 직접 추가해 주세요.`);
      else if (isApiError(caught, "AI_DAILY_LIMIT")) setAiMessage("오늘은 더 추천받을 수 없어요.");
      else setAiMessage("추천을 받지 못했어요. 직접 추가해 주세요.");
    } finally {
      setAsking(false);
      refreshCredits();
    }
  }

  async function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const trimmed = title.trim();
    setFieldError("");
    setFormError("");
    if (!trimmed) {
      setFieldError("할 일 제목을 입력해 주세요.");
      nameInput.current?.focus();
      return;
    }
    const problem = scheduleProblem({ startDate: startDate || null, dueDate: dueDate || null, startTime: allDay ? null : startTime || null, dueTime: allDay ? null : dueTime || null });
    if (problem) {
      setFieldError(taskFieldCopy[problem]);
      return;
    }
    setPending(true);
    try {
      await createTask(eventId, {
        title: trimmed,
        primaryAssigneeUserId: primary || null,
        secondaryAssigneeUserIds: primary ? secondaries : [],
        startDate: startDate || null,
        dueDate: dueDate || null,
        startTime: allDay ? null : startTime || null,
        dueTime: allDay ? null : dueTime || null,
        description,
        checklist: checklist.filter((row) => !row.off).map((row) => row.label.trim()).filter((label) => label.length > 0),
        starred,
        teamId: teamId || null,
      });
      await onCreated();
      onClose();
    } catch (caught) {
      if (isApiError(caught, "VALIDATION_FAILED")) {
        const field = caught.errors?.[0]?.field ?? "";
        setFieldError(taskFieldCopy[field] ?? "제목을 확인해 주세요.");
        return;
      }
      setFormError("저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="operation-drawer" onMouseDown={(event) => event.target === event.currentTarget && !pending && onClose()}>
      <div ref={panel} className="operation-drawer__panel task-create" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="task-create__head">
          <h2 id={titleId} className="task-create__title">
            새 할 일 만들기
          </h2>
          <button type="button" className="task-create__close scene-press scene-press--quiet" aria-label="닫기" disabled={pending} onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <form className="task-create__form" noValidate={false} onSubmit={(form) => void submit(form)}>
          <div className="task-create__body">
            <div className="task-create__field">
              <label htmlFor={nameId}>할 일 제목</label>
              <div className="task-create__title-row">
                <TaskStarButton starred={starred} onToggle={setStarred} disabled={pending} />
                <input
                  id={nameId}
                  ref={nameInput}
                  value={title}
                  placeholder="예: 차량별 최종 탑승 인원 확인"
                  aria-invalid={fieldError.length > 0}
                  aria-describedby={fieldError ? errorId : undefined}
                  onChange={(change) => setTitle(change.target.value)}
                />
              </div>
            </div>
            {teams && teams.length > 0 ? (
              <div className="task-create__field">
                <label htmlFor={teamFieldId}>{t`팀`}</label>
                <Select
                  id={teamFieldId}
                  className="task-create__control"
                  value={teamId}
                  options={[{ value: "", label: "준비팀" }, ...teams.map((team) => ({ value: team.teamId, label: team.name }))]}
                  onChange={(next) => {
                    setTeamId(next);
                    setPrimary("");
                    setSecondaries([]);
                  }}
                />
              </div>
            ) : null}
            <div className="task-create__field">
              <label htmlFor={assigneeId}>주 담당자</label>
              <Select
                id={assigneeId}
                className="task-create__control"
                value={primary}
                options={[
                  { value: "", label: "담당 없음" },
                  ...people.map((operator) => ({ value: operator.userId, label: operator.displayName })),
                ]}
                onChange={(next) => {
                  setPrimary(next);
                  // 주 담당자를 비우면 부담당자도 비우고, 부담당자였던 사람을 주로 올리면 부담당에서 뺀다.
                  setSecondaries((current) => (next ? current.filter((id) => id !== next) : []));
                }}
              />
            </div>
            {primary ? (
              <div className="task-create__field">
                <span id={secondaryId} className="task-create__label">
                  부담당자
                </span>
                <AssigneePicker
                  aria-labelledby={secondaryId}
                  options={people.filter((operator) => operator.userId !== primary)}
                  value={secondaries}
                  onChange={setSecondaries}
                />
              </div>
            ) : null}
            <div className="task-create__field">
              <div className="task-create__label-row">
                <span className="task-create__label">기간</span>
                <AllDayCheck
                  id={allDayId}
                  checked={allDay}
                  onChange={(next) => {
                    const draft = withAllDay({ startDate, dueDate, startTime, dueTime }, next);
                    setAllDay(next);
                    setStartTime(draft.startTime);
                    setDueTime(draft.dueTime);
                  }}
                />
              </div>
              <TaskSchedule
                idPrefix={scheduleId}
                value={{ startDate, dueDate, startTime, dueTime }}
                allDay={allDay}
                onChange={(next) => {
                  setStartDate(next.startDate);
                  setDueDate(next.dueDate);
                  setStartTime(next.startTime);
                  setDueTime(next.dueTime);
                }}
              />
            </div>
            <div className="task-create__field">
              <label htmlFor={descriptionId}>내용 (선택)</label>
              <textarea
                id={descriptionId}
                value={description}
                maxLength={TASK_DESCRIPTION_MAX}
                placeholder="할 일의 목적과 필요한 내용을 입력해 주세요."
                onChange={(change) => setDescription(change.target.value)}
              />
            </div>
            <div className="task-create__field">
              <span id={checklistId} className="task-create__label">
                체크리스트 (선택)
              </span>
              <div ref={checklistRef} className="task-create__checklist" role="group" aria-labelledby={checklistId}>
                {checklist.map((row, index) => (
                  <div key={row.key} className={row.off ? "task-create__check-row task-create__check-row--off" : "task-create__check-row"}>
                    {row.label.trim() ? (
                      <label className="task-create__check-pick">
                        <input
                          type="checkbox"
                          aria-label={`${row.label.trim()} 넣기`}
                          checked={!row.off}
                          onChange={(change) => {
                            const off = !change.target.checked;
                            setChecklist((rows) => rows.map((item) => (item.key === row.key ? { ...item, off } : item)));
                          }}
                        />
                      </label>
                    ) : (
                      <span className="task-create__check-pick">
                        <span className="task-create__check-box" aria-hidden="true" />
                      </span>
                    )}
                    <input
                      data-key={row.key}
                      value={row.label}
                      maxLength={CHECKLIST_LABEL_MAX}
                      placeholder="체크리스트 항목 입력"
                      aria-label={`체크리스트 항목 ${index + 1}`}
                      onChange={(change) => {
                        const label = change.target.value;
                        setChecklist((rows) => rows.map((item) => (item.key === row.key ? { ...item, label, off: item.off && label.trim() !== "" } : item)));
                      }}
                      onKeyDown={(key) => {
                        // Enter는 업무를 만들지 않고 아래에 새 줄을 연다.
                        if (key.key === "Enter" && !key.nativeEvent.isComposing) {
                          key.preventDefault();
                          if (row.label.trim()) addChecklistRow(row.key);
                        }
                      }}
                    />
                    <RowMenu
                      label={`체크리스트 항목 ${index + 1} 메뉴`}
                      items={[
                        {
                          label: "삭제",
                          danger: true,
                          onSelect: () => setChecklist((rows) => rows.filter((item) => item.key !== row.key)),
                        },
                      ]}
                    />
                  </div>
                ))}
              </div>
              {checklist.length < CHECKLIST_MAX ? (
                <div className="task-create__check-actions">
                  <button type="button" className="task-create__check-add scene-press scene-press--quiet" onClick={() => addChecklistRow()}>
                    <PlusIcon size={16} />
                    체크리스트 추가
                  </button>
                  {aiAvailable.data === true ? (
                    <AiButton type="button" variant="secondary" size={32} loading={asking} disabled={asking || pending} onClick={() => void askChecklist()}>
                      AI로 체크리스트 추천
                    </AiButton>
                  ) : null}
                </div>
              ) : null}
              {aiAvailable.data === true && checklist.length < CHECKLIST_MAX ? <AiCreditLine eventId={eventId} /> : null}
              {aiMessage ? (
                <p className="task-create__error" role="alert">
                  {sentenceLines(aiMessage)}
                </p>
              ) : null}
            </div>
            {fieldError ? (
              <p id={errorId} className="task-create__error" role="alert">
                {sentenceLines(fieldError)}
              </p>
            ) : null}
            {formError ? (
              <p className="task-create__error" role="alert">
                {sentenceLines(formError)}
              </p>
            ) : null}
          </div>
          <footer className="operation-drawer__foot">
            <Button type="button" variant="secondary" size={40} disabled={pending} onClick={onClose}>
              취소
            </Button>
            <Button type="submit" variant="primary" size={40} loading={pending}>
              할 일 만들기
            </Button>
          </footer>
        </form>
      </div>
    </div>
  );
}
