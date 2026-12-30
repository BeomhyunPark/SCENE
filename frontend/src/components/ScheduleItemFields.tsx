import { useId, type ReactNode } from "react";
import {
  AUDIENCE_LABEL,
  CATEGORY_LABEL,
  SCHEDULE_DESCRIPTION_MAX,
  SCHEDULE_PLACE_MAX,
  SCHEDULE_TITLE_MAX,
  changeCount,
  changeLineOf,
  inputOf,
  type ScheduleAudience,
  type ScheduleBoard,
  type ScheduleCategory,
  type ScheduleItemInput,
} from "../api/schedule";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { ChangeGroup } from "./EventSchedule";
import { durationText, shownMode, type FollowingMode } from "./scheduleFollowing";
import { FIELD_LABEL, type ScheduleItemWriter } from "./scheduleItemWriter";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";
import { isLocalTime } from "./eventTimeZone";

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

/**
 * 해외 행사만 (#1411): whose clock the times are. 현지 is the default; 한국 is for what happens in Korea
 * (공항 집합, 인천 출발·도착). The typed numbers stay as they are when it is switched.
 */
export function ZoneField({ writer }: { writer: ScheduleItemWriter }) {
  const labelId = useId();
  const { board, draft } = writer;
  if (!isLocalTime(board.timeZone)) return null;
  const options: { value: boolean; label: string }[] = [
    { value: false, label: "현지 시간" },
    { value: true, label: "한국 시간" },
  ];
  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        시간 기준
      </span>
      <div className="event-schedule__segments" role="radiogroup" aria-labelledby={labelId}>
        {options.map((option) => (
          <label key={option.label} className={`event-schedule__segment scene-press scene-press--chip${draft.koreaTime === option.value ? " event-schedule__segment--on" : ""}`}>
            <input type="radio" name={`${labelId}-zone`} checked={draft.koreaTime === option.value} onChange={() => writer.update({ koreaTime: option.value })} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function TimeFields({ writer }: { writer: ScheduleItemWriter }) {
  const { draft } = writer;
  return (
    <>
      <ZoneField writer={writer} />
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
    </>
  );
}

/**
 * 뒤 일정 (DEC-171): shown only once this item's time changed and something follows it that day. Nothing
 * else moves unless the operator picks it; the rows then show each new time and can be left in place.
 */
export function FollowingField({ writer }: { writer: ScheduleItemWriter }) {
  const labelId = useId();
  const { following, kept } = writer;
  if (!following) return null;
  const mode = shownMode(following, writer.followingMode);
  const by = durationText(Math.abs(following.delta));
  const options: { value: FollowingMode; label: string }[] = [
    { value: "none", label: "그대로" },
    { value: "all", label: `${by}씩 ${following.delta > 0 ? "미루기" : "당기기"}` },
    ...(following.absorb ? [{ value: "absorb" as const, label: "휴식 줄이기" }] : []),
  ];
  const rows = mode === "none" ? [] : mode === "absorb" ? (following.absorb ?? []) : following.all;
  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        뒤 일정 {following.all.length}개
      </span>
      <div className="event-schedule__segments" role="radiogroup" aria-labelledby={labelId}>
        {options.map((option) => (
          <label key={option.value} className={`event-schedule__segment scene-press scene-press--chip${mode === option.value ? " event-schedule__segment--on" : ""}`}>
            <input type="radio" name={`${labelId}-following`} checked={mode === option.value} onChange={() => writer.setFollowingMode(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {rows.length > 0 ? (
        <ul className="event-schedule__following">
          {rows.map((move) => {
            const length = move.shortened ? `${durationText(move.shortened.from)} → ${durationText(move.shortened.to)}` : null;
            return (
              <li key={move.item.itemId}>
                <label>
                  <input
                    type="checkbox"
                    disabled={move.pastMidnight}
                    checked={!move.pastMidnight && !kept.has(move.item.itemId)}
                    onChange={(event) => writer.keepInPlace(move.item.itemId, !event.target.checked)}
                  />
                  <span className="event-schedule__following-title">{move.item.title}</span>{" "}
                  <span className="event-schedule__following-time">
                    {move.pastMidnight ? `${move.item.startTime} · 자정 넘음` : (length ?? `${move.item.startTime} → ${move.startTime}`)}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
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

/** `children` (#1273): the teams that also see a saved item, in the same row. */
export function AudienceField({ writer, children }: { writer: ScheduleItemWriter; children?: ReactNode }) {
  const t = useSay();
  const labelId = useId();
  const { draft } = writer;
  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        공개 대상
      </span>
      <div className="event-schedule__segments" role="group" aria-labelledby={labelId}>
        {(["ALL", "LEADERS", "STAFF"] as const).map((audience) => (
          <label key={audience} className={`event-schedule__segment scene-press scene-press--chip${draft.audience === audience ? " event-schedule__segment--on" : ""}`}>
            <input type="radio" name={`${labelId}-audience`} checked={draft.audience === audience} onChange={() => writer.update({ audience })} />
            <span>{t(AUDIENCE_LABEL[audience])}</span>
          </label>
        ))}
        {children}
      </div>
      {draft.audience === "STAFF" ? <span className="event-schedule__hint">{sentenceLines("운영진 일정은 참가자에게 보이지 않아요. 담당자·준비물은 설명에 적어요.")}</span> : null}
      {draft.audience === "LEADERS" ? <span className="event-schedule__hint">{t`공개한 조 편성의 조장에게만 보여요.`}</span> : null}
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
      title={`아직 공개하지 않은 다른 변경 ${changeCount(confirming.changes)}건도 함께 공개해요`}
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
      <p>{sentenceLines("아직 아무것도 저장하지 않았어요. 일정은 한 번에 모두 공개해요.")}</p>
      <ChangeGroup title="새 일정" titles={confirming.changes.added.map((entry) => changeLineOf(board, entry))} />
      <ChangeGroup title="바뀐 일정" titles={confirming.changes.changed.map((entry) => changeLineOf(board, entry))} />
      <ChangeGroup title="지운 일정" titles={confirming.changes.removed.map((entry) => changeLineOf(board, entry))} />
    </ConfirmDialog>
  );
}


function valueText(board: ScheduleBoard, key: keyof ScheduleItemInput, input: ScheduleItemInput): string {
  const value = input[key];
  if (key === "koreaTime") return value ? "한국 시간" : "현지 시간";
  if (value === null || value === "") return "없음";
  if (key === "day") return board.days.find((entry) => entry.day === value)?.dayLabel ?? `${value}일차`;
  if (key === "category") return CATEGORY_LABEL[value as ScheduleCategory];
  if (key === "audience") return AUDIENCE_LABEL[value as ScheduleAudience];
  if (key === "slotId") return board.slots?.find((slot) => slot.slotId === value)?.label ?? String(value);
  return String(value);
}

/** A version conflict (DEC-046): the current value next to mine, then the operator chooses again. */
export function ConflictPanel({ writer }: { writer: ScheduleItemWriter }) {
  const { conflict, board, busy } = writer;
  if (!conflict) return null;
  const current = inputOf(conflict.current);
  const keys = (Object.keys(FIELD_LABEL) as (keyof ScheduleItemInput)[]).filter((key) => current[key] !== conflict.mine[key]);
  return (
    <section className="event-groups__conflict" aria-label="다른 운영자의 변경">
      <p className="event-groups__conflict-title" role="alert">
        {sentenceLines(`그사이 ${conflict.current.updatedByDisplayName ?? "다른 운영자"}님이 이 일정을 고쳤어요. 아무것도 저장하지 않았어요.`)}
      </p>
      <table className="event-schedule__compare">
        <thead>
          <tr>
            <th scope="col">항목</th>
            <th scope="col">지금 값</th>
            <th scope="col">내 수정</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => (
            <tr key={key}>
              <th scope="row">{FIELD_LABEL[key]}</th>
              <td>{valueText(board, key, current)}</td>
              <td>{valueText(board, key, conflict.mine)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="event-groups__conflict-actions">
        <Button type="button" variant="primary" size={40} disabled={busy} onClick={writer.keepMine}>
          {conflict.mode === "publish" ? "내 수정으로 저장하고 공개" : "내 수정으로 저장"}
        </Button>
        <Button type="button" variant="secondary" size={40} onClick={writer.takeCurrent}>
          지금 값으로 다시 수정하기
        </Button>
      </div>
    </section>
  );
}

export function DescriptionField({ writer }: { writer: ScheduleItemWriter }) {
  return (
    <label className="event-schedule__field">
      <span className="event-schedule__label">설명 (선택)</span>
      <textarea
        className="event-schedule__input event-schedule__textarea"
        rows={3}
        value={writer.draft.description}
        maxLength={SCHEDULE_DESCRIPTION_MAX}
        onChange={(event) => writer.update({ description: event.target.value })}
      />
      <FieldError writer={writer} field="description" />
    </label>
  );
}

export function DeleteButton({ writer }: { writer: ScheduleItemWriter }) {
  if (!writer.item) return null;
  return (
    <Button type="button" variant="danger-outline" size={40} disabled={writer.busy} onClick={() => writer.setDeleting(true)}>
      이 일정 지우기
    </Button>
  );
}

export function DeleteDialog({ writer }: { writer: ScheduleItemWriter }) {
  const { item, busy } = writer;
  if (!writer.deleting || !item) return null;
  return (
    <ConfirmDialog
      title="이 일정을 지울까요?"
      onClose={() => writer.setDeleting(false)}
      dismiss="취소"
      actions={
        <>
          <DialogAction variant="secondary" disabled={busy} onClick={() => void writer.remove("save")}>
            지우기만
          </DialogAction>
          <DialogAction variant="danger" disabled={busy} onClick={() => void writer.remove("publish")}>
            지우고 바로 공개
          </DialogAction>
        </>
      }
    >
      <p>
        {item.startTime} {item.title}
      </p>
      <p>{sentenceLines('공개하면 참가자 화면에 "취소됨"으로 하루 동안 보여요. 지우기만 하면 다시 공개할 때까지 참가자에게는 그대로 보여요.')}</p>
    </ConfirmDialog>
  );
}
