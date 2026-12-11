import { type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import type { EventDetail } from "../api/events";
import {
  AUDIENCE_LABEL,
  CATEGORY_LABEL,
  SCHEDULE_CATEGORIES,
  SCHEDULE_DESCRIPTION_MAX,
  inputOf,
  type ScheduleAudience,
  type ScheduleBoard,
  type ScheduleCategory,
  type ScheduleItem,
  type ScheduleItemInput,
} from "../api/schedule";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { Select } from "./Select";
import { EventScreen } from "./EventScreen";
import { NoticeChoice, ScheduleShell } from "./EventSchedule";
import { AudienceField, DayField, FieldError, NotifyCheck, OtherChangesDialog, PlaceField, SaveButtons, TimeFields, TitleField, WriterError } from "./ScheduleItemFields";
import { FIELD_LABEL, shift, slotMeal, useScheduleItemWriter, type Conflict, type ScheduleDraftSeed } from "./scheduleItemWriter";
import { useScheduleBoard } from "./scheduleAccess";
import "./EventGroups.css";
import "./EventSchedule.css";
import { sentenceLines } from "./sentenceLines";

/**
 * One schedule item (C4): `/events/{eventId}/schedule/{itemId}`, or `/schedule/new?day=2`. Phone first:
 * native time pickers with "10분 당기기·미루기" that move start and end together, then one
 * "저장하고 바로 공개" request (`publish: true`). Other unpublished changes come back as
 * `409 CONFIRMATION_REQUIRED` and are listed before anything is saved. A version conflict shows the
 * current value next to mine and lets the operator choose again (DEC-046). New items are mostly added from
 * the timetable's popover (ScheduleAddPopover), which shares this editor's rules and opens this page for 자세히.
 */
export function EventScheduleItem() {
  const { eventId = "", itemId = "new" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => (
        <ScheduleShell event={event} spaceName={spaceName} back={`/events/${eventId}/schedule`}>
          <ItemLoader event={event} itemId={itemId} />
        </ScheduleShell>
      )}
    </EventScreen>
  );
}

function ItemLoader({ event, itemId }: { event: EventDetail; itemId: string }) {
  const board = useScheduleBoard(event.eventId);
  const [params] = useSearchParams();
  const location = useLocation();
  const backHref = `/events/${event.eventId}/schedule`;
  if (!board.data) {
    return <p className="event-groups__muted">{board.isError ? "일정표를 불러오지 못했어요." : "불러오는 중이에요."}</p>;
  }
  const creating = itemId === "new";
  const item = creating ? null : (board.data.items.find((entry) => entry.itemId === itemId) ?? null);
  if (!creating && !item) {
    return (
      <div className="event-schedule__empty">
        <p>{sentenceLines("이 일정을 찾을 수 없어요. 다른 운영자가 지웠을 수 있어요.")}</p>
        <Link className="event-schedule__link scene-press scene-press--text" to={backHref}>
          일정표로 돌아가기
        </Link>
      </div>
    );
  }
  const requestedDay = Number(params.get("day"));
  const day = board.data.days.some((entry) => entry.day === requestedDay) ? requestedDay : (board.data.days[0]?.day ?? 1);
  // From the timetable: a tap or drag on free time opens this with ?start=HH:mm&end=HH:mm (#466).
  const clock = (value: string | null) => (value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "");
  const span = { startTime: clock(params.get("start")), endTime: clock(params.get("end")) };
  // "자세히" from the add popover brings what was typed there.
  const seed = (location.state as { seed?: ScheduleDraftSeed } | null)?.seed;
  return <ItemForm key={itemId} eventId={event.eventId} board={board.data} item={item} initialDay={day} initialSpan={span} seed={creating ? seed : undefined} />;
}


function ItemForm({
  eventId,
  board,
  item,
  initialDay,
  initialSpan,
  seed,
}: {
  eventId: string;
  board: ScheduleBoard;
  item: ScheduleItem | null;
  initialDay: number;
  initialSpan?: { startTime: string; endTime: string };
  seed?: ScheduleDraftSeed;
}) {
  const navigate = useNavigate();
  const backHref = `/events/${eventId}/schedule`;
  const writer = useScheduleItemWriter({
    eventId,
    board,
    item,
    initialDay,
    initialSpan,
    seed,
    onDone: (notice, day) => navigate(`${backHref}?day=${day}`, { state: { notice } }),
  });
  const { draft, readOnly, busy, blocked, update } = writer;
  const creating = item === null;

  const meal = slotMeal(draft.category);
  const slots = meal && board.slots ? board.slots.filter((slot) => slot.day === draft.day && (meal === "WORSHIP" ? slot.meal === "WORSHIP" : slot.meal !== "WORSHIP")) : [];
  const unknownSlot = draft.slotId !== "" && !(board.slots ?? []).some((slot) => slot.slotId === draft.slotId);

  // Enter inside a field must never publish: publishing (and notifying) happens only from the button.
  function onSubmit(event: FormEvent) {
    event.preventDefault();
  }

  const formTitle = creating ? "일정 추가" : readOnly ? "일정 보기" : "일정 고치기";

  return (
    <form className="event-schedule__form" onSubmit={onSubmit} aria-label={formTitle} noValidate>
      <h2 className="event-groups__title">{formTitle}</h2>
      {item && item.publishState !== "UNCHANGED" ? (
        <p className="event-schedule__pending">{item.publishState === "ADDED" ? "아직 공개하지 않은 새 일정이에요." : "공개하지 않은 변경이 있어요."}</p>
      ) : null}
      {blocked ? (
        <p className="event-groups__blocked" role="note">
          {sentenceLines(blocked)}
        </p>
      ) : null}
      <WriterError writer={writer} />
      {writer.conflict ? <ConflictPanel conflict={writer.conflict} board={board} busy={busy} onUseCurrent={writer.takeCurrent} onKeepMine={writer.keepMine} /> : null}
      <fieldset className="event-schedule__fields" disabled={readOnly || busy}>
        <DayField writer={writer} />
        <TimeFields writer={writer} />
        <div className="event-schedule__shift">
          <Button type="button" variant="secondary" size={40} disabled={!shift(draft.startTime, -10)} onClick={() => writer.moveBy(-10)}>
            10분 당기기
          </Button>
          <Button type="button" variant="secondary" size={40} disabled={!shift(draft.startTime, 10)} onClick={() => writer.moveBy(10)}>
            10분 미루기
          </Button>
          {draft.endTime ? (
            <Button type="button" variant="tertiary" size={40} onClick={() => update({ endTime: "" })}>
              끝 시각 비우기
            </Button>
          ) : null}
        </div>
        <TitleField writer={writer} />
        <PlaceField writer={writer} />
        <label className="event-schedule__field">
          <span className="event-schedule__label">분류</span>
          <Select
            className="event-schedule__input"
            value={draft.category}
            options={SCHEDULE_CATEGORIES.map((category) => ({ value: category, label: CATEGORY_LABEL[category] }))}
            onChange={(value) => update({ category: value as ScheduleCategory })}
          />
          <FieldError writer={writer} field="category" />
        </label>
        {meal && (board.slots || unknownSlot) ? (
          <label className="event-schedule__field">
            <span className="event-schedule__label">{meal === "WORSHIP" ? "집회 칸 연결 (선택)" : "식사 칸 연결 (선택)"}</span>
            <Select
              className="event-schedule__input"
              value={draft.slotId}
              options={[
                { value: "", label: "연결 안 함" },
                ...slots.map((slot) => {
                  const taken = slot.linkedItemId !== null && slot.linkedItemId !== item?.itemId;
                  return {
                    value: slot.slotId,
                    label: `${slot.dayLabel} ${slot.label}${taken ? " · 다른 일정에 연결됨" : ""}`,
                    disabled: taken,
                  };
                }),
                ...(unknownSlot ? [{ value: draft.slotId, label: `신청서에 없는 칸 (${draft.slotId})` }] : []),
              ]}
              onChange={(value) => update({ slotId: value })}
            />
            <span className="event-schedule__hint">{sentenceLines("신청서의 식사·집회 칸과 이어 둬요. 참가자 화면에는 보이지 않아요.")}</span>
            <FieldError writer={writer} field="slotId" />
          </label>
        ) : null}
        <AudienceField writer={writer} />
        <label className="event-schedule__field">
          <span className="event-schedule__label">설명 (선택)</span>
          <textarea
            className="event-schedule__input event-schedule__textarea"
            rows={3}
            value={draft.description}
            maxLength={SCHEDULE_DESCRIPTION_MAX}
            onChange={(event) => update({ description: event.target.value })}
          />
          <FieldError writer={writer} field="description" />
        </label>
      </fieldset>
      {readOnly ? null : (
        <div className="event-schedule__checks">
          <NotifyCheck writer={writer} />
          {writer.offerNotice ? <NoticeChoice checked={writer.noticeDraft} onChange={writer.setNoticeDraft} /> : null}
          {item ? (
            <Button type="button" variant="danger-outline" size={40} disabled={busy} onClick={() => writer.setDeleting(true)}>
              이 일정 지우기
            </Button>
          ) : null}
        </div>
      )}
      {readOnly ? null : (
        <div className="event-schedule__actions">
          <SaveButtons writer={writer} />
        </div>
      )}
      {writer.deleting ? (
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
            {item?.startTime} {item?.title}
          </p>
          <p>{sentenceLines("공개하면 참가자 화면에 \"취소됨\"으로 하루 동안 보여요. 지우기만 하면 다시 공개할 때까지 참가자에게는 그대로 보여요.")}</p>
        </ConfirmDialog>
      ) : null}
      <OtherChangesDialog writer={writer} />
    </form>
  );
}


function valueText(board: ScheduleBoard, key: keyof ScheduleItemInput, input: ScheduleItemInput): string {
  const value = input[key];
  if (value === null || value === "") return "없음";
  if (key === "day") return board.days.find((entry) => entry.day === value)?.dayLabel ?? `${value}일차`;
  if (key === "category") return CATEGORY_LABEL[value as ScheduleCategory];
  if (key === "audience") return AUDIENCE_LABEL[value as ScheduleAudience];
  if (key === "slotId") return board.slots?.find((slot) => slot.slotId === value)?.label ?? String(value);
  return String(value);
}

function ConflictPanel({
  conflict,
  board,
  busy,
  onUseCurrent,
  onKeepMine,
}: {
  conflict: Conflict;
  board: ScheduleBoard;
  busy: boolean;
  onUseCurrent: () => void;
  onKeepMine: () => void;
}) {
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
        <Button type="button" variant="primary" size={40} disabled={busy} onClick={onKeepMine}>
          {conflict.mode === "publish" ? "내 수정으로 저장하고 공개" : "내 수정으로 저장"}
        </Button>
        <Button type="button" variant="secondary" size={40} onClick={onUseCurrent}>
          지금 값으로 다시 고치기
        </Button>
      </div>
    </section>
  );
}
