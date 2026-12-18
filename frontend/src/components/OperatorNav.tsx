import { Link, useLocation } from "react-router";
import caret from "../assets/event-nav/caret.svg";
import { EventSwitcher } from "./EventSwitcher";
import { OperatorAccountMenu } from "./OperatorAccountMenu";
import { operatorMenuSections, type OperatorMenu } from "./operatorMenu";


/**
 * The operator menu shared by the desktop sidebar and the phone drawer (#368): organization or
 * event menus with the current page marked, then the organization and account menu (#606). `onNavigate` runs after a
 * menu link is chosen, so the drawer can close.
 */
export function OperatorNav({ onNavigate, ...menu }: OperatorMenu & { onNavigate?: () => void }) {
  const { pathname } = useLocation();
  // Inside an event 홈 is the event's name with the event switcher (#609).
  const eventId = menu.eventHref ? /^\/events\/([^/]+)$/.exec(menu.eventHref)?.[1] : undefined;
  return (
    <>
      <nav className="operator-shell__nav" aria-label="운영 메뉴">
        {/* Inside an event the organization sits one step up, above the event's own menu, so the depth shows. */}
        {eventId && menu.eventName ? (
          <Link className="operator-shell__up" to="/events" title={menu.spaceName || "행사 목록"} onClick={onNavigate}>
            <img className="operator-shell__up-icon" src={caret} alt="" />
            <span className="operator-shell__label">{menu.spaceName || "행사 목록"}</span>
          </Link>
        ) : null}
        {operatorMenuSections(menu, pathname).map((section, index) => {
          const list = (
            <ul key={index} className="operator-shell__group">
              {section.items.map((item) => (
                <li key={item.key}>
                  {/* 홈 carries the event's name and the switcher (Figma P07-01). */}
                  {item.key === "event" && menu.eventName && eventId && item.to ? (
                    <EventSwitcher
                      eventId={eventId}
                      eventName={menu.eventName}
                      home={{ to: item.to, icon: item.icon, current: item.current }}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    <NavItem item={item} onNavigate={onNavigate} />
                  )}
                </li>
              ))}
            </ul>
          );
          return section.label ? (
            <div key={index} className="operator-shell__section">
              <p className="operator-shell__section-label">{section.label}</p>
              {list}
            </div>
          ) : (
            list
          );
        })}
      </nav>
      <OperatorAccountMenu spaceName={menu.spaceName} onNavigate={onNavigate} />
    </>
  );
}

function NavItem({
  item,
  onNavigate,
}: {
  item: { label: string; icon: string; caret?: boolean; current?: boolean; to?: string; badge?: string | null };
  onNavigate?: () => void;
}) {
  const current = item.current ?? false;
  const className = `operator-shell__item${current ? " operator-shell__item--current" : ""}`;
  const content = (
    <>
      <span className="operator-shell__item-main">
        <img src={item.icon} alt="" />
        <span className="operator-shell__label">{item.label}</span>
      </span>
      {item.badge ? (
        <span className="operator-shell__badge" aria-label={`읽지 않은 알림 ${item.badge}개`}>
          {item.badge}
        </span>
      ) : null}
      {item.caret ? <img src={caret} alt="" /> : null}
    </>
  );
  if (item.to) {
    return (
      <Link
        className={className}
        to={item.to}
        title={item.badge ? `${item.label} (읽지 않음 ${item.badge})` : item.label}
        aria-current={current ? "page" : undefined}
        onClick={onNavigate}
      >
        {content}
      </Link>
    );
  }
  return (
    <button className={className} type="button" title={item.label} aria-current={current ? "page" : undefined}>
      {content}
    </button>
  );
}
