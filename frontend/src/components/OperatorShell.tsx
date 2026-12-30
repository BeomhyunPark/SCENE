import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import caret from "../assets/event-nav/caret.svg";
import { AskOrb, AskPanel } from "./AskAi";
import { OperatorBrand } from "./OperatorBrand";
import { OperatorBottomNav } from "./OperatorBottomNav";
import { OperatorMenuDrawer } from "./OperatorMenuDrawer";
import { OperatorNav } from "./OperatorNav";
import { badgeText } from "../api/operatorNotifications";
import { useOperatorUpdatesPolling, useOperatorUpdatesValue } from "./useOperatorUpdates";
import { useOrgNotifications } from "./useOrgNotifications";
import { FeatureOff } from "./FeatureOff";
import { enabledFeatures, featureOfPath } from "../api/eventFeatures";
import { getEvent } from "../api/events";
import { getDesignAiAvailable } from "../api/eventDesignAi";
import { ridesName } from "../api/eventKinds";
import { queryKeys } from "../api/queryKeys";
import { IdleCountdown } from "./IdleCountdown";
import "./OperatorShell.css";
import { TermsAgreementGate } from "./TermsAgreementGate";
import { OpenSettings } from "./settingsContext";
import { SettingsDialog } from "./SettingsDialog";

// The start-up from /login/done plays once per history entry, even if the shell mounts again
// (a loading shell first, then the page).
const bootedKeys = new Set<string>();

function useBootEntrance(): boolean {
  const location = useLocation();
  const [boot] = useState(() => {
    const asked = (location.state as { boot?: boolean } | null)?.boot === true;
    if (!asked || bootedKeys.has(location.key)) return false;
    bootedKeys.add(location.key);
    return true;
  });
  return boot;
}

const COLLAPSED_KEY = "scene.operatorSidebar.collapsed";

/** Collapsed state is a per-browser convenience; storage failures fall back to expanded. */
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, "1");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Keep the in-memory state only.
  }
}

export function OperatorShell({
  title,
  leading,
  action,
  eventName,
  eventHref,
  framed,
  wide,
  spaceName,
  children,
}: {
  title: string;
  leading?: ReactNode;
  action?: ReactNode;
  eventName?: string;
  eventHref?: string;
  framed?: boolean;
  /** The body uses the whole window width instead of the 1128px column (참가 현황 sheet, #509). */
  wide?: boolean;
  spaceName?: string;
  children: ReactNode;
}) {
  // Inside an event the shell runs the operator refresh check and shows the unread badge (#436).
  const eventId = eventHref ? /^\/events\/([^/]+)$/.exec(eventHref)?.[1] : undefined;
  useOperatorUpdatesPolling(eventId);
  const updates = useOperatorUpdatesValue(eventId);
  const notificationsBadge = updates ? badgeText(updates.notifications.unreadCount) : null;
  // Outside an event an organization OWNER also gets 알림 with the organization's unread count (#604).
  const orgNotifications = useOrgNotifications(!eventName);
  // Features on for this event (#1005): the page has usually loaded the event already, so this reads the
  // cache. Until it answers every feature counts as on, so nothing flickers out for an existing event.
  const eventQuery = useQuery({
    queryKey: queryKeys.event(eventId ?? ""),
    queryFn: () => getEvent(eventId ?? ""),
    enabled: Boolean(eventId),
  });
  const features = eventId && eventQuery.data ? enabledFeatures(eventQuery.data) : undefined;
  const { pathname } = useLocation();
  const offFeature = eventHref && features ? featureOfPath(eventHref, pathname) : null;
  const showOff = offFeature !== null && features !== undefined && !features.has(offFeature);
  const teamOnly = Boolean(eventId && eventQuery.data?.myTeamId);
  const unassigned = Boolean(eventId && eventQuery.data?.myUnassigned);
  // The key goes in without a new build (DEC-190), so the menu asks the server.
  const design = useQuery({ queryKey: queryKeys.designAi, queryFn: ({ signal }) => getDesignAiAvailable(signal), enabled: Boolean(eventId), staleTime: 5 * 60_000, retry: false });
  const menu = {
    eventName,
    eventHref,
    spaceName,
    notificationsBadge,
    orgNotifications,
    features,
    teamOnly,
    unassigned,
    ridesName: ridesName(eventQuery.data?.eventType),
    design: design.data === true,
  };
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const boot = useBootEntrance();
  const drawerId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    // Focus returns to the button that opened the drawer (header or bottom bar) once the page is no longer inert.
    if (wasOpen.current && !menuOpen && !settingsOpen && opener.current?.isConnected) opener.current.focus();
    wasOpen.current = menuOpen || (wasOpen.current && settingsOpen);
  }, [menuOpen, settingsOpen]);
  // The drawer gives way to 설정 (#1461); closing 설정 then returns focus to the drawer's button.
  const openSettings = useCallback(() => {
    setMenuOpen(false);
    setSettingsOpen(true);
  }, []);
  function openMenu(from: HTMLElement) {
    opener.current = from;
    setMenuOpen(true);
  }
  function toggleCollapsed() {
    setCollapsed((value) => {
      writeCollapsed(!value);
      return !value;
    });
  }
  return (
    <OpenSettings value={openSettings}>
      <div
        className={`operator-shell${collapsed ? " operator-shell--collapsed" : ""}${boot ? " operator-shell--boot" : ""}`}
      >
        {boot ? <div className="operator-shell__curtain" aria-hidden="true" /> : null}
        <aside className="operator-shell__sidebar" inert={menuOpen}>
          <div className="operator-shell__brand">
            <OperatorBrand spaceName={spaceName} inEvent={Boolean(eventName && eventHref)} />
            <button
              className="operator-shell__collapse scene-press scene-press--quiet"
              type="button"
              aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"}
              aria-expanded={!collapsed}
              onClick={toggleCollapsed}
            >
              <img className="operator-shell__collapse-icon" src={caret} alt="" />
            </button>
          </div>
          <OperatorNav {...menu} />
        </aside>
        <main
          className={
            framed ? `operator-shell__main operator-shell__main--framed${wide ? " operator-shell__main--wide" : ""}` : "operator-shell__main"
          }
          inert={menuOpen}
        >
          <header className="operator-shell__header">
            <div className="operator-shell__heading">
              <button
                className="operator-shell__menu-button"
                type="button"
                aria-label="메뉴 열기"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                aria-controls={drawerId}
                onClick={(event) => openMenu(event.currentTarget)}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M4 6.5h16M4 12h16M4 17.5h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
              {leading}
              {/* Below 1024px the event switcher sits in the closed drawer, so the event name follows the screen name
                  on the same line, small and cut short when long (#656, one line since the phone feedback of 2026-12-08). */}
              <div className="operator-shell__titles">
                {/* From 1024px: where this screen sits, organization › event, above its title. */}
                {eventName && eventHref ? (
                  <nav className="operator-shell__crumbs" aria-label="현재 위치">
                    <Link to="/events">{spaceName || "행사 목록"}</Link>
                    <span aria-hidden="true">›</span>
                    <Link to={eventHref}>{eventName}</Link>
                  </nav>
                ) : null}
                <h1 className="operator-shell__title">{title}</h1>
                {eventName ? <p className="operator-shell__event">{eventName}</p> : null}
              </div>
            </div>
            <div className="operator-shell__end">
              <IdleCountdown />
              {showOff ? null : action}
            </div>
          </header>
          {showOff && eventId && offFeature ? <FeatureOff eventId={eventId} feature={offFeature} eventType={eventQuery.data?.eventType} /> : children}
        </main>
        <OperatorBottomNav menu={menu} drawerId={drawerId} menuOpen={menuOpen} onOpenMenu={openMenu} />
        {/* AI에게 묻기 (DEC-193): inside an event only. The window goes on from screen to screen (AskProvider). */}
        <AskOrb place="corner" />
        <AskPanel />
        <OperatorMenuDrawer id={drawerId} open={menuOpen} onClose={() => setMenuOpen(false)} menu={menu} />
        {settingsOpen ? <SettingsDialog eventId={eventId} onClose={() => setSettingsOpen(false)} /> : null}
        <TermsAgreementGate />
      </div>
    </OpenSettings>
  );
}
