import { useState, type ReactNode } from "react";
import { assigneeSummary, type TaskListItem } from "../api/tasks";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icon";
import { IconButton } from "./IconButton";
import { Button } from "./Button";
import { taskStatusLabel } from "./taskCopy";
import { TaskDayMore } from "./TaskDayMore";
import {
  addMonths,
  barPart,
  byTimeOn,
  covers,
  dayLabel,
  inMonth,
  inPeriod,
  monthGrid,
  monthLabel,
  monthOf,
  overdue,
  periodText,
  pickedRange,
  timeOn,
  weekLanes,
  WEEKDAYS,
  type Month,
} from "./taskMonth";
import "./TaskMonth.css";

const PER_DAY = 3;

/**
 * 준비 업무 월 달력 (#475), after the Venture Calendar Monthly frame (853:86993) and SCENE DS
 * 43. PATTERNS — CALENDAR (65:25): a month header with ‹ 오늘 ›, a weekday row, six weeks of days; each
 * task is a bar across its start–due days; the event period is tinted and today is marked. Colour is
 * state only (past due, done). Wide screens get the grid; phones get the month as a list by day ("do
 * not shrink the Month grid into a phone").
 *
 * With `onPick`, pressing a day (or pressing one day and letting go on another) picks that period for a
 * new task.
 */
export function TaskMonth({
  tasks,
  period,
  today,
  wide,
  onOpen,
  onPick,
  month: shownMonth,
  onMonthChange,
}: {
  tasks: readonly TaskListItem[];
  period: { startDate: string | null; endDate: string | null };
  today: string;
  wide: boolean;
  onOpen: (taskId: string) => void;
  onPick?: (range: { startDate: string; dueDate: string }) => void;
  /** 보던 달을 바깥(주소)에서 기억하게 한다 (#694). 없으면 오늘이 든 달에서 시작한다. */
  month?: Month;
  onMonthChange?: (month: Month) => void;
}) {
  const [ownMonth, setOwnMonth] = useState<Month>(() => monthOf(today));
  const month = shownMonth ?? ownMonth;
  // "+N개"로 연 날: 그날 업무 목록 창 (구글 캘린더의 더보기처럼). 달을 넘기면 닫는다.
  const [more, setMore] = useState<{ date: string; trigger: HTMLElement } | null>(null);
  const [section, setSection] = useState<HTMLElement | null>(null);
  const setMonth = (next: Month) => {
    setMore(null);
    setOwnMonth(next);
    onMonthChange?.(next);
  };
  const [drag, setDrag] = useState<{ from: string; to: string } | null>(null);
  const dated = tasks.filter((task) => task.dueDate !== null);
  const days = monthGrid(month);
  const picked = drag ? pickedRange(drag.from, drag.to) : null;

  const finish = () => {
    if (drag && onPick) onPick(pickedRange(drag.from, drag.to));
    setDrag(null);
  };

  const bar = (task: TaskListItem, date: string, compact: boolean, named = false) => {
    const classes = [
      "task-month__task",
      `task-month__task--${compact ? barPart(task, date) : "single"}`,
    ];
    if (named) classes.push("task-month__task--named");
    if (overdue(task, today)) classes.push("task-month__task--overdue");
    if (task.status === "DONE" || task.status === "CANCELLED")
      classes.push("task-month__task--closed");
    // 시각이 있으면 제목 앞에 짧게만 (#833). 시간 칸이 있는 주·일 보기는 없다.
    const time = timeOn(task, date);
    return (
      <button
        key={task.taskId}
        type="button"
        className={classes.join(" ")}
        title={[`${time ? `${time} ` : ""}${task.title}`, periodText(task), taskStatusLabel(task.status), assigneeSummary(task.assignees)].filter(Boolean).join(" · ")}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onOpen(task.taskId)}
      >
        {time ? <span className="task-month__time">{time}</span> : null}
        {task.title}
      </button>
    );
  };

  return (
    <section ref={setSection} className="task-month" aria-label="월 달력">
      <div className="task-month__bar">
        <h3 className="task-month__title">{monthLabel(month)}</h3>
        <div className="task-month__nav">
          <IconButton label="이전 달" icon={<ChevronLeftIcon />} onClick={() => setMonth(addMonths(month, -1))} />
          <Button
            type="button"
            variant="secondary"
            size={32}
            onClick={() => setMonth(monthOf(today))}
          >
            오늘
          </Button>
          <IconButton label="다음 달" icon={<ChevronRightIcon />} onClick={() => setMonth(addMonths(month, 1))} />
        </div>
        {period.startDate ? (
          <span className="task-month__legend">
            <span className="task-month__swatch" aria-hidden="true" />
            행사 기간
          </span>
        ) : null}
      </div>

      {wide ? (
        <div
          className="task-month__grid"
          role="grid"
          aria-label={monthLabel(month)}
          onPointerLeave={() => setDrag(null)}
        >
          <div className="task-month__weekdays" role="row">
            {WEEKDAYS.map((weekday) => (
              <span
                key={weekday}
                role="columnheader"
                className="task-month__weekday"
              >
                {weekday}
              </span>
            ))}
          </div>
          {[0, 1, 2, 3, 4, 5].map((week) => {
            const weekDays = days.slice(week * 7, week * 7 + 7);
            const lanes = weekLanes(weekDays, dated);
            return (
              <div key={week} className="task-month__week" role="row">
                {weekDays.map((date) => {
                  const dayTasks = dated.filter((task) => covers(task, date));
                  // Each task keeps its week row; an empty row above a task is a spacer so bars line up.
                  const rows = Array.from(
                    {
                      length: Math.min(
                        Math.max(
                          0,
                          ...dayTasks.map(
                            (task) => (lanes.get(task.taskId) ?? 0) + 1,
                          ),
                        ),
                        PER_DAY,
                      ),
                    },
                    (_, lane) =>
                      dayTasks.find(
                        (task) => lanes.get(task.taskId) === lane,
                      ) ?? null,
                  );
                  const hidden = dayTasks.filter(
                    (task) => (lanes.get(task.taskId) ?? 0) >= PER_DAY,
                  ).length;
                  const classes = ["task-month__day"];
                  if (!inMonth(date, month))
                    classes.push("task-month__day--outside");
                  if (inPeriod(date, period))
                    classes.push("task-month__day--event");
                  if (date === today) classes.push("task-month__day--today");
                  if (
                    picked &&
                    picked.startDate <= date &&
                    date <= picked.dueDate
                  )
                    classes.push("task-month__day--picked");
                  if (onPick) classes.push("task-month__day--pick");
                  return (
                    <div
                      key={date}
                      role="gridcell"
                      data-date={date}
                      aria-label={`${dayLabel(date)}${dayTasks.length > 0 ? ` 업무 ${dayTasks.length}개` : ""}`}
                      className={classes.join(" ")}
                      onPointerDown={
                        onPick
                          ? () => setDrag({ from: date, to: date })
                          : undefined
                      }
                      onPointerEnter={
                        drag ? () => setDrag({ ...drag, to: date }) : undefined
                      }
                      onPointerUp={onPick ? finish : undefined}
                    >
                      <span className="task-month__date">
                        {Number(date.slice(8, 10))}
                      </span>
                      <div className="task-month__tasks">
                        {rows.map((task, lane) =>
                          task ? (
                            bar(task, date, true)
                          ) : (
                            <span
                              key={`gap-${lane}`}
                              className="task-month__gap"
                              aria-hidden="true"
                            />
                          ),
                        )}
                        {hidden > 0 ? (
                          <button
                            type="button"
                            className="task-month__more"
                            aria-haspopup="dialog"
                            aria-expanded={more?.date === date}
                            onPointerDown={(event) => event.stopPropagation()}
                            onPointerUp={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              // 날짜 칸의 만들기 동작과 함께 일어나지 않게 한다.
                              event.stopPropagation();
                              const trigger = event.currentTarget;
                              setMore(more?.date === date ? null : { date, trigger });
                            }}
                          >
                            +{hidden}개
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : (
        <MonthList
          month={month}
          tasks={dated}
          period={period}
          today={today}
          bar={bar}
          onPick={onPick}
        />
      )}
      {more ? (
        <TaskDayMore date={more.date} trigger={more.trigger} container={section} onClose={() => setMore(null)}>
          {byTimeOn(
            dated.filter((task) => covers(task, more.date)),
            more.date,
          ).map((task) => bar(task, more.date, true, true))}
        </TaskDayMore>
      ) : null}
    </section>
  );
}

/** Phones: the month's days that have tasks (or are event days or today), in order. */
function MonthList({
  month,
  tasks,
  period,
  today,
  bar,
  onPick,
}: {
  month: Month;
  tasks: readonly TaskListItem[];
  period: { startDate: string | null; endDate: string | null };
  today: string;
  bar: (task: TaskListItem, date: string, compact: boolean) => ReactNode;
  onPick?: (range: { startDate: string; dueDate: string }) => void;
}) {
  const days = monthGrid(month).filter((date) => inMonth(date, month));
  const shown = days.filter(
    (date) =>
      date === today ||
      inPeriod(date, period) ||
      tasks.some((task) => covers(task, date)),
  );
  if (shown.length === 0)
    return (
      <p className="task-month__empty">
        이 달에는 날짜가 정해진 업무가 없어요.
      </p>
    );
  return (
    <ol className="task-month__list" aria-label={monthLabel(month)}>
      {shown.map((date) => {
        const dayTasks = byTimeOn(
          tasks.filter((task) => covers(task, date)),
          date,
        );
        const classes = ["task-month__row"];
        if (inPeriod(date, period)) classes.push("task-month__row--event");
        if (date === today) classes.push("task-month__row--today");
        return (
          <li key={date} className={classes.join(" ")}>
            <div className="task-month__row-head">
              <span className="task-month__row-date">{dayLabel(date)}</span>
              {date === today ? (
                <span className="task-month__tag task-month__tag--today">
                  오늘
                </span>
              ) : null}
              {inPeriod(date, period) ? (
                <span className="task-month__tag">행사 기간</span>
              ) : null}
              {onPick ? (
                <button
                  type="button"
                  className="task-month__add scene-press scene-press--quiet"
                  onClick={() => onPick({ startDate: date, dueDate: date })}
                >
                  + 업무
                </button>
              ) : null}
            </div>
            {dayTasks.length > 0 ? (
              <div className="task-month__row-tasks">
                {dayTasks.map((task) => bar(task, date, false))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
