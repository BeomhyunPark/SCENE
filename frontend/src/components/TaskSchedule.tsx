import { useRef, type FocusEvent, type KeyboardEvent } from "react";
import { Select } from "./Select";
import { taskClockOptions } from "./taskCopy";
import { longDate, withAllDay } from "./taskMonth";
import "./TaskSchedule.css";

export type ScheduleDraft = { startDate: string; dueDate: string; startTime: string; dueTime: string };

/** "기간" 제목 옆의 종일 체크박스 (구글 캘린더처럼). 켜져 있으면 날짜만, 꺼져 있으면 날짜 옆에 시각 칸이 나온다. */
export function AllDayCheck({ checked, onChange, id }: { checked: boolean; onChange: (next: boolean) => void; id: string }) {
  return (
    <label className="task-schedule__allday" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>종일</span>
    </label>
  );
}

/**
 * 업무 기간과 시각을 한 줄로 (#833): `[시작일] [시작 시각] – [마감 시각] [마감일]`, 구글 캘린더처럼.
 * 시각 칩은 종일이 꺼져 있고 그 날짜가 있을 때만 보이고, 날짜를 지우면 그 시각도 비운다. 칸 폭을 꽉 채우고, 한 줄에 다 들어가지
 * 않는 칸(서랍·상세·휴대폰)에서는 `[날짜][시각] 부터` / `[날짜][시각] 까지` 두 줄로 날짜·시각 열을 맞춘다.
 */
export function TaskSchedule({
  value,
  allDay,
  onChange,
  onTimeChange,
  onBlur,
  onKeyDown,
  idPrefix,
}: {
  value: ScheduleDraft;
  /** 켜져 있으면 날짜 칸만 보인다. 시각은 `withAllDay`로 바깥에서 비우고 채운다. */
  allDay: boolean;
  onChange: (next: ScheduleDraft) => void;
  /** 시각을 고른 직후(상세는 바로 저장한다). */
  onTimeChange?: (next: ScheduleDraft) => void;
  onBlur?: (event: FocusEvent<HTMLDivElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  idPrefix: string;
}) {
  // 종일이 꺼져 있을 때 날짜를 새로 고르면 그 쪽 시각 칸에도 처음 값이 든다.
  const setDates = (next: ScheduleDraft) => onChange(allDay ? next : withAllDay(next, false));
  const setTime = (key: "startTime" | "dueTime", time: string) => {
    const next = { ...value, [key]: time };
    onChange(next);
    onTimeChange?.(next);
  };
  return (
    <div className="task-schedule">
      <div className="task-schedule__row" role="group" aria-label="기간" onBlur={onBlur} onKeyDown={onKeyDown}>
      <span className="task-schedule__side task-schedule__side--start">
        <DateChip
          id={`${idPrefix}-start`}
          label="시작일"
          empty="시작일"
          value={value.startDate}
          max={value.dueDate}
          onChange={(date) => setDates({ ...value, startDate: date, startTime: date ? value.startTime : "" })}
        />
        {!allDay && value.startDate ? (
          <Select
            id={`${idPrefix}-start-time`}
            aria-label="시작 시각"
            className="task-schedule__chip"
            value={value.startTime}
            options={taskClockOptions}
            onChange={(time) => setTime("startTime", time)}
          />
        ) : null}
        <span className="task-schedule__word" aria-hidden="true">
          부터
        </span>
      </span>
      <span className="task-schedule__dash" aria-hidden="true">
        –
      </span>
      <span className="task-schedule__side task-schedule__side--due">
        {!allDay && value.dueDate ? (
          <Select
            id={`${idPrefix}-due-time`}
            aria-label="마감 시각"
            className="task-schedule__chip"
            value={value.dueTime}
            options={taskClockOptions}
            onChange={(time) => setTime("dueTime", time)}
          />
        ) : null}
        <DateChip
          id={`${idPrefix}-due`}
          label="마감일"
          empty="마감일"
          value={value.dueDate}
          min={value.startDate}
          onChange={(date) => setDates({ ...value, dueDate: date, dueTime: date ? value.dueTime : "" })}
        />
        <span className="task-schedule__word" aria-hidden="true">
          까지
        </span>
      </span>
      </div>
    </div>
  );
}

/** "2027년 1월 12일" 칩. 실제 날짜 입력이 칩 전체를 투명하게 덮어 누르면 브라우저 달력이 열린다(#771과 같은 방식). */
function DateChip({
  id,
  label,
  empty,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  empty: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className={`task-schedule__chip task-schedule__date${value ? "" : " task-schedule__chip--empty"}`}>
      <span aria-hidden="true">
        {value ? (
          <>
            <span className="task-schedule__year">{longDate(value).split(" ")[0]} </span>
            {longDate(value).split(" ").slice(1).join(" ")}
          </>
        ) : (
          empty
        )}
      </span>
      <input
        ref={input}
        id={id}
        className="task-schedule__picker"
        type="date"
        aria-label={label}
        value={value}
        min={min || undefined}
        max={max || undefined}
        onClick={() => {
          try {
            input.current?.showPicker();
          } catch {
            // Older browsers open their own picker on focus.
          }
        }}
        onChange={(change) => onChange(change.target.value)}
      />
    </span>
  );
}
