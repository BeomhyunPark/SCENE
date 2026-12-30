import { type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { getEvent, type EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import {
  CATEGORY_LABEL,
  SCHEDULE_CATEGORIES,
  type ScheduleBoard,
  type ScheduleCategory,
  type ScheduleItem,
} from "../api/schedule";
import { Button } from "./Button";
import { Select } from "./Select";
import { EventScreen } from "./EventScreen";
import { NoticeChoice, ScheduleShell } from "./EventSchedule";
import {
  AudienceField,
  ConflictPanel,
  DayField,
  DeleteButton,
  DeleteDialog,
  DescriptionField,
  FieldError,
  FollowingField,
  NotifyCheck,
  OtherChangesDialog,
  PlaceField,
  SaveButtons,
  TimeFields,
  TitleField,
  WriterError,
} from "./ScheduleItemFields";
import { shift, slotMeal, useScheduleItemWriter, type ScheduleDraftSeed } from "./scheduleItemWriter";
import { useScheduleBoard } from "./scheduleAccess";
import { ScheduleTeamShare } from "./ScheduleTeamShare";
import "./EventGroups.css";
import "./EventSchedule.css";
import { sentenceLines } from "./sentenceLines";
import { SidePanel } from "./SidePanel";
import { useSay } from "./eventWordsContext";

/**
 * One schedule item (C4): `/events/{eventId}/schedule/{itemId}`, or `/schedule/new?day=2`. Phone first:
 * native time pickers with "10분 당기기·미루기" that move start and end together, then one
 * "저장하고 바로 공개" request (`publish: true`). Other unpublished changes come back as
 * `409 CONFIRMATION_REQUIRED` and are listed before anything is saved. A version conflict shows the
 * current value next to mine and lets the operator choose again (DEC-046). Items are mostly added and edited
 * from the timetable's popover and items are edited in the same popover
 * (ScheduleItemPopover), which shares this editor's rules and opens this page for 자세히 쓰기.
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

/**
 * The same editor as a 옆 창 over the timetable (#1279): the 일정표 page shows it on a desktop, so the board
 * stays on its day behind it. Closing keeps the `day` of the address.
 */
export function EventScheduleItemPanel() {
  const { eventId = "", itemId = "new" } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId), enabled: eventId.length > 0 });
  if (!event.data) return null;
  const day = params.get("day");
  return (
    <SidePanel label="일정" onClose={() => navigate(`/events/${eventId}/schedule${day ? `?day=${encodeURIComponent(day)}` : ""}`)}>
      <div className="event-schedule event-schedule--panel">
        <ItemLoader event={event.data} itemId={itemId} />
      </div>
    </SidePanel>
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
  // "자세히 쓰기" from the popover brings what was typed there.
  const seed = (location.state as { seed?: ScheduleDraftSeed } | null)?.seed;
  return <ItemForm key={itemId} eventId={event.eventId} board={board.data} item={item} initialDay={day} initialSpan={span} seed={seed} />;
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
  const t = useSay();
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

  const formTitle = creating ? "일정 추가" : readOnly ? "일정 보기" : "일정 수정하기";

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
      <ConflictPanel writer={writer} />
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
        <FollowingField writer={writer} />
        <TitleField writer={writer} />
        <PlaceField writer={writer} />
        <label className="event-schedule__field">
          <span className="event-schedule__label">분류</span>
          <Select
            className="event-schedule__input"
            value={draft.category}
            options={SCHEDULE_CATEGORIES.map((category) => ({ value: category, label: t(CATEGORY_LABEL[category]) }))}
            onChange={(value) => update({ category: value as ScheduleCategory })}
          />
          <FieldError writer={writer} field="category" />
        </label>
        {meal && (board.slots || unknownSlot) ? (
          <label className="event-schedule__field">
            <span className="event-schedule__label">{meal === "WORSHIP" ? t`집회 칸 연결 (선택)` : "식사 칸 연결 (선택)"}</span>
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
            <span className="event-schedule__hint">{sentenceLines(t`신청서의 식사·집회 칸과 이어 둬요. 참가자 화면에는 보이지 않아요.`)}</span>
            <FieldError writer={writer} field="slotId" />
          </label>
        ) : null}
        <AudienceField writer={writer}>
          {item && !readOnly ? <ScheduleTeamShare eventId={eventId} item={item} /> : null}
        </AudienceField>
        <DescriptionField writer={writer} />
      </fieldset>
      {readOnly ? null : (
        <div className="event-schedule__checks">
          <NotifyCheck writer={writer} />
          {writer.offerNotice ? <NoticeChoice checked={writer.noticeDraft} onChange={writer.setNoticeDraft} /> : null}
          <DeleteButton writer={writer} />
        </div>
      )}
      {readOnly ? null : (
        <div className="event-schedule__actions">
          <SaveButtons writer={writer} />
        </div>
      )}
      <DeleteDialog writer={writer} />
      <OtherChangesDialog writer={writer} />
    </form>
  );
}
