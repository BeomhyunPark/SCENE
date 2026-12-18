import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import { getEvent, listEvents, listOperatedEvents, type EventListItem } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { useCurrentSpace } from "../api/useCurrentSpace";
import caretVertical from "../assets/event-nav/caret-vertical.svg";
import { eventSwitchTarget, switchOrder } from "./eventSwitch";
import "./EventSwitcher.css";

// Same page sizes as the event list, so both read one cached answer.
const PAGE_SIZE = 50;
const OPERATED_PAGE_SIZE = 100;

/**
 * The event as the first menu item inside an event (Figma P07-01 sidebar 264:26193): its name links to the
 * event home, and the ⌃⌄ button beside it (#609) opens the events of this event's organization, ongoing
 * first, and "행사 목록으로": the one place to leave the event for the organization's event list.
 */
export function EventSwitcher({
  eventId,
  eventName,
  home,
  onNavigate,
}: {
  eventId: string;
  eventName: string;
  home: { to: string; icon: string; current: boolean };
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // The phone drawer also closes on Escape: close only the list first.
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  function chosen() {
    setOpen(false);
    onNavigate?.();
  }

  return (
    <div className="event-switcher" ref={root}>
      <div className={`event-switcher__row${home.current ? " event-switcher__row--current" : ""}`}>
        <Link
          className="event-switcher__home"
          to={home.to}
          title={eventName}
          aria-label={`${eventName} 홈`}
          aria-current={home.current ? "page" : undefined}
          onClick={onNavigate}
        >
          <img src={home.icon} alt="" />
          <span className="event-switcher__name">{eventName}</span>
        </Link>
        <button
          ref={button}
          className="event-switcher__current scene-press scene-press--quiet"
          type="button"
          aria-expanded={open}
          aria-controls={popoverId}
          aria-label="다른 행사로"
          title="다른 행사로"
          onClick={() => setOpen((value) => !value)}
        >
          <img src={caretVertical} alt="" aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div className="event-switcher__popover" id={popoverId}>
          <p className="event-switcher__label" aria-hidden="true">
            내 행사
          </p>
          <EventChoices eventId={eventId} onChoose={chosen} />
          <div className="event-switcher__divider" role="presentation" />
          <Link className="event-switcher__option" to="/events" onClick={chosen}>
            행사 목록으로
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** My events in this event's organization: the event list's rows for a member, my operated events otherwise. */
function EventChoices({ eventId, onChoose }: { eventId: string; onChoose: () => void }) {
  const { pathname } = useLocation();
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) });
  const spaces = useCurrentSpace();
  const spaceId = event.data?.spaceId;
  const member = Boolean(spaceId && spaces.data?.items.some((space) => space.spaceId === spaceId));
  const spaceEvents = useQuery({
    queryKey: queryKeys.events(spaceId ?? "", 0),
    queryFn: () => listEvents(spaceId!, { page: 0, size: PAGE_SIZE }),
    enabled: member,
  });
  const operated = useQuery({
    queryKey: queryKeys.operatedEvents(0),
    queryFn: ({ signal }) => listOperatedEvents({ page: 0, size: OPERATED_PAGE_SIZE }, signal),
    enabled: Boolean(spaceId) && spaces.isSuccess && !member,
  });

  const source = member ? spaceEvents : operated;
  const failed = event.isError || spaces.isError || source.isError;
  let items: EventListItem[] | undefined;
  if (member) items = spaceEvents.data?.items;
  else if (operated.data) items = operated.data.items.filter((item) => item.spaceId === spaceId);

  if (failed) {
    return (
      <p className="event-switcher__note" role="status">
        행사를 불러오지 못했어요.
      </p>
    );
  }
  if (!items) {
    return (
      <p className="event-switcher__note" role="status">
        불러오는 중이에요.
      </p>
    );
  }
  return (
    <ul className="event-switcher__list" aria-label="내 행사">
      {switchOrder(items).map((item) => {
        const current = item.eventId === eventId;
        return (
          <li key={item.eventId}>
            <Link
              className={`event-switcher__option${current ? " event-switcher__option--current" : ""}`}
              to={current ? pathname : eventSwitchTarget(pathname, eventId, item.eventId)}
              aria-current={current ? "page" : undefined}
              onClick={onChoose}
            >
              <span className="event-switcher__option-name">{item.name}</span>
              {current ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
                  <path
                    d="M3.5 8.5l3 3 6-7"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
