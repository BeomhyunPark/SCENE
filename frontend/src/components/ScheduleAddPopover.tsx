import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router";
import type { ScheduleBoard } from "../api/schedule";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import type { ScheduleNotice } from "./EventSchedule";
import { AudienceField, DayField, NotifyCheck, OtherChangesDialog, PlaceField, SaveButtons, TimeFields, TitleField, WriterError } from "./ScheduleItemFields";
import { useScheduleItemWriter } from "./scheduleItemWriter";
import { CloseIcon } from "./Icon";
import { IconButton } from "./IconButton";
import { useWideTimetable } from "./useWideTimetable";
import "./ScheduleAddPopover.css";

/** Where the popover opens: beside a picked span of free time, or under the 일정 추가 button. */
export type AddAnchor = { rect: { top: number; bottom: number; left: number; right: number }; side: "beside" | "below" };

/** `opener`: where focus goes back on closing (Safari does not focus a clicked button). */
export type AddRequest = { day: number; startTime: string; endTime: string; anchor: AddAnchor | null; opener?: HTMLElement | null };

const GAP = 8;
const MARGIN = 16;

function focusableIn(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(
    (element) => !element.hidden && element.tabIndex !== -1 && !element.hasAttribute("disabled"),
  );
}

/** Keeps the panel inside the window: beside the span (right, else left), or under the button. */
function placeNear(anchor: AddAnchor, width: number, height: number): CSSProperties {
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
 * 일정 추가 on the timetable (#1113): a popover beside the picked free time on wider screens, a sheet from
 * the bottom on phones, so the operator keeps the timetable in view. Day and time come filled in; only
 * 제목·장소·누가 볼까요 are asked, with the editor's own fields, checks and "저장하고 바로 공개"
 * (scheduleItemWriter). 분류·설명·칸 연결 are on the full page, which "자세히 쓰기" opens with what was
 * typed. Esc and a press outside close it, asking first when something was typed.
 */
export function ScheduleAddPopover({
  eventId,
  board,
  request,
  onClose,
  onDone,
}: {
  eventId: string;
  board: ScheduleBoard;
  request: AddRequest;
  onClose: () => void;
  onDone: (notice: ScheduleNotice, day: number) => void;
}) {
  const titleId = useId();
  const wide = useWideTimetable("(min-width: 768px)");
  const writer = useScheduleItemWriter({
    eventId,
    board,
    item: null,
    initialDay: request.day,
    initialSpan: { startTime: request.startTime, endTime: request.endTime },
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
    setPlace(placeNear(request.anchor, panel.offsetWidth, panel.offsetHeight));
  }, [wide, request.anchor]);

  useEffect(() => {
    const previouslyFocused = request.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel)?.focus();
    function onKey(event: KeyboardEvent) {
      const { writer: current, discarding: asking } = state.current;
      if (asking || current.confirming || !panel) return;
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

  const { draft } = writer;
  const detailQuery = new URLSearchParams({ day: String(draft.day) });
  if (draft.startTime) detailQuery.set("start", draft.startTime);
  if (draft.endTime) detailQuery.set("end", draft.endTime);
  const sheet = !wide;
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
            일정 추가
          </h2>
          <IconButton label="닫기" icon={<CloseIcon />} variant="tertiary" onClick={() => requestClose()} />
        </div>
        <form className="schedule-add__form" onSubmit={onSubmit} aria-label="일정 추가" noValidate>
          <WriterError writer={writer} />
          <fieldset className="event-schedule__fields" disabled={writer.busy}>
            <DayField writer={writer} />
            <TimeFields writer={writer} />
            <TitleField writer={writer} autoFocus />
            <PlaceField writer={writer} />
            <AudienceField writer={writer} />
          </fieldset>
          <NotifyCheck writer={writer} />
          <div className="schedule-add__actions">
            <SaveButtons writer={writer} />
            <Link
              className="event-schedule__link scene-press scene-press--text schedule-add__detail"
              to={`/events/${eventId}/schedule/new?${detailQuery.toString()}`}
              state={{ seed: { title: draft.title, place: draft.place, audience: draft.audience } }}
            >
              자세히 쓰기
            </Link>
          </div>
        </form>
      </div>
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
