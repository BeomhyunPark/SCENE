import { useId } from "react";
import { AUDIENCE_LABEL, SCHEDULE_PLACE_MAX, SCHEDULE_TITLE_MAX, changeCount, changeLineOf, type ScheduleItemInput } from "../api/schedule";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { ChangeGroup } from "./EventSchedule";
import type { ScheduleItemWriter } from "./scheduleItemWriter";
import { sentenceLines } from "./sentenceLines";

/** The 일정 fields shared by the item page and the add popover (#1113), each bound to one writer. */

export function FieldError({ writer, field }: { writer: ScheduleItemWriter; field: keyof ScheduleItemInput }) {
  return writer.error?.field === field ? (
    <span className="event-schedule__field-error" role="alert">
      {sentenceLines(writer.error.text)}
    </span>
  ) : null;
}

/** A failure that belongs to no one field. */
export function WriterError({ writer }: { writer: ScheduleItemWriter }) {
  return writer.error && writer.error.field === null ? (
    <p className="event-groups__notice event-groups__notice--error" role="alert">
      {sentenceLines(writer.error.text)}
    </p>
  ) : null;
}

export function DayField({ writer }: { writer: ScheduleItemWriter }) {
  const labelId = useId();
  const { board, draft, item } = writer;
  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        일차
      </span>
      <div className="event-schedule__segments" role="radiogroup" aria-labelledby={labelId}>
        {board.days.map((entry) => (
          <label key={entry.day} className={`event-schedule__segment scene-press scene-press--chip${draft.day === entry.day ? " event-schedule__segment--on" : ""}`}>
            <input type="radio" name={`${labelId}-day`} checked={draft.day === entry.day} onChange={() => writer.update({ day: entry.day })} />
            <span>{entry.day}일차</span>
            <span className="event-schedule__segment-sub">{entry.dayLabel}</span>
          </label>
        ))}
        {item?.outOfPeriod ? <span className="event-schedule__tag event-schedule__tag--error">지금 {item.day}일차 · 기간 밖</span> : null}
      </div>
    </div>
  );
}

export function TimeFields({ writer }: { writer: ScheduleItemWriter }) {
  const { draft } = writer;
  return (
    <div className="event-schedule__time-row">
      <label className="event-schedule__field">
        <span className="event-schedule__label">시작</span>
        <input className="event-schedule__input" type="time" required value={draft.startTime} onChange={(event) => writer.update({ startTime: event.target.value })} />
        <FieldError writer={writer} field="startTime" />
      </label>
      <label className="event-schedule__field">
        <span className="event-schedule__label">끝 (선택)</span>
        <input className="event-schedule__input" type="time" value={draft.endTime} onChange={(event) => writer.update({ endTime: event.target.value })} />
        {writer.endsNextDay ? <span className="event-schedule__hint">다음 날 {draft.endTime}에 끝나요</span> : null}
        <FieldError writer={writer} field="endTime" />
      </label>
    </div>
  );
}

export function TitleField({ writer, autoFocus = false }: { writer: ScheduleItemWriter; autoFocus?: boolean }) {
  return (
    <label className="event-schedule__field">
      <span className="event-schedule__label">제목</span>
      <input
        className="event-schedule__input"
        value={writer.draft.title}
        maxLength={SCHEDULE_TITLE_MAX}
        data-autofocus={autoFocus ? "" : undefined}
        onChange={(event) => writer.update({ title: event.target.value })}
      />
      <FieldError writer={writer} field="title" />
    </label>
  );
}

export function PlaceField({ writer }: { writer: ScheduleItemWriter }) {
  return (
    <label className="event-schedule__field">
      <span className="event-schedule__label">장소 (선택)</span>
      <input className="event-schedule__input" value={writer.draft.place} maxLength={SCHEDULE_PLACE_MAX} onChange={(event) => writer.update({ place: event.target.value })} />
      <FieldError writer={writer} field="place" />
    </label>
  );
}

export function AudienceField({ writer }: { writer: ScheduleItemWriter }) {
  const labelId = useId();
  const { draft } = writer;
  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        누가 볼까요
      </span>
      <div className="event-schedule__segments" role="radiogroup" aria-labelledby={labelId}>
        {(["ALL", "LEADERS", "STAFF"] as const).map((audience) => (
          <label key={audience} className={`event-schedule__segment scene-press scene-press--chip${draft.audience === audience ? " event-schedule__segment--on" : ""}`}>
            <input type="radio" name={`${labelId}-audience`} checked={draft.audience === audience} onChange={() => writer.update({ audience })} />
            <span>{AUDIENCE_LABEL[audience]}</span>
          </label>
        ))}
      </div>
      {draft.audience === "STAFF" ? <span className="event-schedule__hint">{sentenceLines("운영진 일정은 참가자에게 보이지 않아요. 담당자·준비물은 설명에 적어요.")}</span> : null}
      {draft.audience === "LEADERS" ? <span className="event-schedule__hint">공개된 조 편성의 조장에게만 보여요.</span> : null}
    </div>
  );
}

export function NotifyCheck({ writer }: { writer: ScheduleItemWriter }) {
  return (
    <label className="event-schedule__check">
      <input type="checkbox" checked={writer.notify} onChange={(event) => writer.setNotify(event.target.checked)} />
      <span>
        공개할 때 참가자에게 알림 보내기
        <span className="event-schedule__hint">{sentenceLines("오타 수정이면 꺼도 돼요. 꺼도 참가자 화면은 바로 바뀌어요.")}</span>
      </span>
    </label>
  );
}

export function SaveButtons({ writer }: { writer: ScheduleItemWriter }) {
  return (
    <div className="event-schedule__buttons">
      <Button type="button" variant="primary" size={40} disabled={writer.busy} onClick={() => void writer.write("publish")}>
        {writer.busy ? "보내는 중" : "저장하고 바로 공개"}
      </Button>
      <Button type="button" variant="secondary" size={40} disabled={writer.busy} onClick={() => void writer.write("save")}>
        저장만
      </Button>
    </div>
  );
}

/** `409 CONFIRMATION_REQUIRED`: other unpublished changes would go out too. Nothing is saved yet. */
export function OtherChangesDialog({ writer }: { writer: ScheduleItemWriter }) {
  const { confirming, board } = writer;
  if (!confirming) return null;
  return (
    <ConfirmDialog
      title={`다른 미공개 변경 ${changeCount(confirming.changes)}건도 함께 공개돼요`}
      scroll
      onClose={() => writer.setConfirming(null)}
      dismiss="취소"
      actions={
        <>
          <DialogAction
            variant="primary"
            disabled={writer.busy}
            onClick={() => {
              const { action, mode } = confirming;
              writer.setConfirming(null);
              void (action === "delete" ? writer.remove(mode, true) : writer.write(mode, true));
            }}
          >
            함께 공개
          </DialogAction>
        </>
      }
    >
      <p>{sentenceLines("아직 아무것도 저장하지 않았어요. 일정은 한 번에 모두 공개돼요.")}</p>
      <ChangeGroup title="새 일정" titles={confirming.changes.added.map((entry) => changeLineOf(board, entry))} />
      <ChangeGroup title="바뀐 일정" titles={confirming.changes.changed.map((entry) => changeLineOf(board, entry))} />
      <ChangeGroup title="지운 일정" titles={confirming.changes.removed.map((entry) => changeLineOf(board, entry))} />
    </ConfirmDialog>
  );
}

