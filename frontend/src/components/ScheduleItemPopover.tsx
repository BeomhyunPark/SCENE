import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent } from "react";
import { Link } from "react-router";
import type { ScheduleBoard, ScheduleItem } from "../api/schedule";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import type { ScheduleNotice } from "./EventSchedule";
import {
  AudienceField,
  ConflictPanel,
  DayField,
  DeleteButton,
  DeleteDialog,
  DescriptionField,
  FollowingField,
  NotifyCheck,
  OtherChangesDialog,
  PlaceField,
  SaveButtons,
  TimeFields,
  TitleField,
  WriterError,
} from "./ScheduleItemFields";
import { useScheduleItemWriter } from "./scheduleItemWriter";
import { ScheduleTeamShare } from "./ScheduleTeamShare";
import { ChevronRightIcon, CloseIcon } from "./Icon";
import { IconButton } from "./IconButton";
import { useWideTimetable } from "./useWideTimetable";
import "./ScheduleItemPopover.css";

/** Where the popover opens: beside a block or a picked span of free time, or under the 일정 추가 button. */
export type PopoverAnchor = { rect: { top: number; bottom: number; left: number; right: number }; side: "beside" | "below" };

/**
 * A new item on `day` (time filled in from the timetable, or empty), or an existing item to edit.
 * `opener`: where focus goes back on closing (Safari does not focus a clicked button).
 */
export type ItemRequest = ({ kind: "add"; day: number; startTime: string; endTime: string } | { kind: "edit"; item: ScheduleItem }) & {
  anchor: PopoverAnchor | null;
  opener?: HTMLElement | null;
};

const GAP = 8;
const MARGIN = 16;

/** 큐시트 (DEC-177) and 선택 특강 (DEC-189): what the item holds, on its own screen. */
function InsideLink({ to, label, sub, onClick }: { to: string; label: string; sub: string; onClick: (event: MouseEvent) => void }) {
  return (
    <Link className="schedule-add__inside scene-press scene-press--row" to={to} onClick={onClick}>
      <span>{label}</span>
      <span className="schedule-add__inside-sub">{sub}</span>
      <ChevronRightIcon size={16} />
    </Link>
  );
}

function focusableIn(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(
    (element) => !element.hidden && element.tabIndex !== -1 && !element.hasAttribute("disabled"),
  );
}

/** Keeps the panel inside the window: beside the span (right, else left), or under the button. */
function placeNear(anchor: PopoverAnchor, width: number, height: number): CSSProperties {
  const { innerWidth, innerHeight } = window;
  const clamp = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max));
  if (anchor.side === "below") {
    return {
      left: clamp(anchor.rect.right - width, innerWidth - width - MARGIN),
      top: clamp(anchor.rect.bottom + GAP, innerHeight - height - MARGIN),
    };
  }
  const right = anchor.rect.right + GAP;
  const left = right + width + MARGIN <= innerWidth ? right : anchor.rect.left - GAP - width;
  return { left: clamp(left, innerWidth - width - MARGIN), top: clamp(anchor.rect.top, innerHeight - height - MARGIN) };
}

/**
 * 일정 추가·수정하기 on the timetable (#1113): a popover beside the picked free time or the tapped block on
 * wider screens, a sheet from the bottom on phones, so the operator keeps the timetable in view. A new
 * item comes with day and time filled in; an item opens with its values. Only 일차·시각·제목·장소·공개 대상
 * (and an item's 설명) are here, with the editor's own fields, checks, "저장하고 바로 공개" and 지우기
 * (scheduleItemWriter). 분류·칸 연결 are on the full page, which "자세히 쓰기" opens with what was typed.
 * Without SCHEDULE_WRITE (or on an ended event) the same popover is read-only. Esc and a press outside
 * close it, asking first when something was typed.
 */
export function ScheduleItemPopover({
  eventId,
  board,
  request,
  onClose,
  onDone,
}: {
  eventId: string;
  board: ScheduleBoard;
  request: ItemRequest;
  onClose: () => void;
  onDone: (notice: ScheduleNotice, day: number) => void;
}) {
  const titleId = useId();
  const wide = useWideTimetable("(min-width: 768px)");
  const writer = useScheduleItemWriter({
    eventId,
    board,
    item: request.kind === "edit" ? request.item : null,
    initialDay: request.kind === "edit" ? request.item.day : request.day,
    initialSpan: request.kind === "add" ? { startTime: request.startTime, endTime: request.endTime } : undefined,
    onDone,
  });
  const [discarding, setDiscarding] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);

  // Esc and Tab are read on the document; a dialog opened over the popover handles its own.
  const state = useRef({ writer, discarding, onClose });
  useEffect(() => {
    state.current = { writer, discarding, onClose };
  });
  function requestClose() {
    const { writer: current, onClose: close } = state.current;
    if (current.busy) return;
    if (current.dirty) setDiscarding(true);
    else close();
  }
  const requestCloseRef = useRef(requestClose);
  useEffect(() => {
    requestCloseRef.current = requestClose;
  });

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!wide || !request.anchor || !panel) {
      setPlace(null);
      return;
    }
    const anchor = request.anchor;
    const fit = () => setPlace(placeNear(anchor, panel.offsetWidth, panel.offsetHeight));
    fit();
    // The panel grows when 뒤 일정 opens (DEC-171): it moves up so its buttons stay in the window.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [wide, request.anchor]);

  useEffect(() => {
    const previouslyFocused = request.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("[data-autofocus]:not(:disabled)") ?? panel)?.focus();
    function onKey(event: KeyboardEvent) {
      const { writer: current, discarding: asking } = state.current;
      if (asking || current.confirming || current.deleting || !panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        requestCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusableIn(panel);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = active === panel || !panel.contains(active);
      if (event.shiftKey ? outside || active === first : outside || active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
    // Once per opening; the request does not change while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enter inside a field must never publish: publishing (and notifying) happens only from the button.
  function onSubmit(event: FormEvent) {
    event.preventDefault();
  }

  const { draft, readOnly, item } = writer;
  const editing = item !== null;
  const heading = !editing ? "일정 추가" : readOnly ? "일정 보기" : "일정 수정하기";
  const detailQuery = new URLSearchParams({ day: String(draft.day) });
  if (draft.startTime) detailQuery.set("start", draft.startTime);
  if (draft.endTime) detailQuery.set("end", draft.endTime);
  const detailHref = item ? `/events/${eventId}/schedule/${item.itemId}` : `/events/${eventId}/schedule/new?${detailQuery.toString()}`;
  const { title, place: placeText, audience, description, day, startTime, endTime } = draft;
  const seed = readOnly ? undefined : { title, place: placeText, audience, description, day, startTime, endTime };
  const sheet = !wide;
  /** Unsaved words are asked about before another screen opens. */
  function leaveClean(event: MouseEvent) {
    if (!writer.dirty) return;
    event.preventDefault();
    setDiscarding(true);
  }
  return (
    <div className={`schedule-add${sheet ? " schedule-add--sheet" : ""}`}>
      <div className="schedule-add__backdrop" aria-hidden="true" onPointerDown={() => requestClose()} />
      <div
        ref={panelRef}
        className="schedule-add__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={sheet ? undefined : (place ?? (request.anchor ? { visibility: "hidden" } : { top: 96, right: 24 }))}
      >
        <div className="schedule-add__head">
          <h2 id={titleId} className="schedule-add__title">
            {heading}
          </h2>
          <IconButton label="닫기" icon={<CloseIcon />} variant="tertiary" onClick={() => requestClose()} />
        </div>
        <form className="schedule-add__form" onSubmit={onSubmit} aria-label={heading} noValidate>
          {item && (item.cueCount > 0 || (item.category === "WORSHIP" && !readOnly)) ? (
            <InsideLink to={`/events/${eventId}/schedule/${item.itemId}/cues`} label="큐시트" sub={item.cueCount > 0 ? `순서 ${item.cueCount}개` : "만들기"} onClick={leaveClean} />
          ) : null}
          {item && (item.choiceCount > 0 || (item.category === "PROGRAM" && !readOnly)) ? (
            <InsideLink to={`/events/${eventId}/schedule/${item.itemId}/choices`} label="선택 특강" sub={item.choiceCount > 0 ? `${item.choiceCount}개` : "만들기"} onClick={leaveClean} />
          ) : null}
          <WriterError writer={writer} />
          <ConflictPanel writer={writer} />
          <fieldset className="event-schedule__fields" disabled={readOnly || writer.busy}>
            <DayField writer={writer} />
            <TimeFields writer={writer} />
            <FollowingField writer={writer} />
            <TitleField writer={writer} autoFocus />
            <PlaceField writer={writer} />
            <AudienceField writer={writer}>
              {request.kind === "edit" && !readOnly ? <ScheduleTeamShare eventId={eventId} item={request.item} /> : null}
            </AudienceField>
            {/* An item's 설명 stays in view: STAFF read 담당자·준비물 there (C8). */}
            {editing && (description || !readOnly) ? <DescriptionField writer={writer} /> : null}
          </fieldset>
          {readOnly ? null : <NotifyCheck writer={writer} />}
          <div className="schedule-add__actions">
            {readOnly ? null : <SaveButtons writer={writer} />}
            <div className="schedule-add__links">
              <Link className="event-schedule__link scene-press scene-press--text" to={detailHref} state={seed ? { seed } : undefined}>
                {readOnly ? "자세히 보기" : "자세히 쓰기"}
              </Link>
              {readOnly ? null : <DeleteButton writer={writer} />}
            </div>
          </div>
        </form>
      </div>
      <DeleteDialog writer={writer} />
      <OtherChangesDialog writer={writer} />
      {discarding ? (
        <ConfirmDialog
          title="쓰던 내용을 버릴까요?"
          onClose={() => setDiscarding(false)}
          dismiss="계속 쓰기"
          actions={
            <DialogAction variant="danger" onClick={onClose}>
              버리기
            </DialogAction>
          }
        >
          <p>저장하지 않은 일정은 사라져요.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
