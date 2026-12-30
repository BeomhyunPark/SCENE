import { eventWords } from "../../api/eventWords";
import { EventWordsProvider } from "../EventWordsProvider";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes } from "react-router";
import type { ParticipantMe } from "../../api/participant";
import { queryKeys } from "../../api/queryKeys";
import type { ParticipantFeatureKey } from "../../api/participantHome";
import symbol from "../../assets/scene-symbol-header.svg";
import "../ParticipantGate.css";
import "./ParticipantShell.css";
import { GroupTab } from "./GroupTab";
import { HeadcountScreen } from "./HeadcountScreen";
import { HomeTab } from "./HomeTab";
import { InboxBell, InboxScreen } from "./InboxScreen";
import { MeTab } from "./MeTab";
import { NoticesTab } from "./NoticesTab";
import { ParticipantTabBar } from "./ParticipantTabBar";
import { RoomsScreen } from "./RoomsScreen";
import { ChoiceScreen } from "./ChoiceScreen";
import { ScheduleTab } from "./ScheduleTab";
import { SurveyScreen } from "./SurveyScreen";
import { EmptyNote } from "./HomeCard";
import { useParticipantHomeQuery } from "./homeQuery";
import { lastSeenText, ParticipantFeedContext, type ParticipantFeed } from "./participantFeed";
import { startOfflineSaving, touchOfflineSnapshot } from "./offlineSnapshot";
import { participantPath } from "./participantTabs";
import { useParticipantUpdates } from "./useParticipantUpdates";
import type { LeaveKind } from "./leaveKind";
import { syncPushOnThisPhone } from "../../pwa/participantPush";
import { setUpParticipantPwa } from "../../pwa/participantPwa";

/**
 * The signed-in participant screen (#425, DEC-080): header, the tab under the address, bottom tabs.
 * `home` decides which tabs show; once it has answered, the poll starts from the `updates` it carried.
 */
export function ParticipantShell({
  eventId,
  me,
  restoredAt,
  onLeave,
}: {
  eventId: string;
  me: ParticipantMe;
  /**
   * B6 (#549): the server could not be reached and the screen draws from the copy saved on this phone
   * at this time. Null when the reads come from the server.
   */
  restoredAt: number | null;
  /** Logout, the person's own withdraw (#817) or a lost session: drop participant reads and show the sign-in screen. */
  onLeave: (left: LeaveKind) => void;
}) {
  const name = me.name.trim();
  const home = useParticipantHomeQuery(eventId);
  const queryClient = useQueryClient();
  // Saved only while the reads come from the server; a restored screen is not saved again.
  useEffect(() => (restoredAt === null ? startOfflineSaving(queryClient, me, eventId) : undefined), [queryClient, me, eventId, restoredAt]);
  // The shared short address `/e/{code}` (A14, DEC-096) reaches this screen inside the app, so the
  // load-time setup in main.tsx did not see a participant path: set up manifest and worker here too.
  useEffect(() => {
    setUpParticipantPwa({ production: import.meta.env.PROD, pathname: window.location.pathname });
  }, []);
  // D7: a subscription already on this phone is saved again for this session (re-sign-in, key rotation).
  useEffect(() => {
    if (restoredAt === null) void syncPushOnThisPhone().catch(() => undefined);
  }, [me.participantId, restoredAt]);
  const sessionLost = useCallback(() => onLeave("lost"), [onLeave]);
  // Once home has answered (or failed) the tabs stay; a later reload keeps them on screen.
  const [settled, setSettled] = useState(false);
  if (!settled && !home.isPending) setSettled(true);
  return settled ? (
    <Feed
      eventId={eventId}
      name={name}
      participantId={me.participantId}
      restoredAt={restoredAt}
      home={home.data ?? null}
      homeAt={home.dataUpdatedAt || null}
      sessionLost={sessionLost}
      onLeave={onLeave}
    />
  ) : (
    <Frame eventId={eventId} features={null} status={null} bell={null}>
      <EmptyNote>불러오는 중이에요.</EmptyNote>
    </Frame>
  );
}

function Feed({
  eventId,
  name,
  participantId,
  restoredAt,
  home,
  homeAt,
  sessionLost,
  onLeave,
}: {
  eventId: string;
  name: string;
  participantId: string;
  restoredAt: number | null;
  home: ParticipantFeed["home"];
  homeAt: number | null;
  sessionLost: () => void;
  onLeave: (left: LeaveKind) => void;
}) {
  const poll = useParticipantUpdates({
    eventId,
    initial: home?.updates ?? null,
    initialAt: homeAt,
    enabled: true,
    onSessionLost: sessionLost,
    restoredAt,
  });
  const queryClient = useQueryClient();
  const restoredOnce = useRef(restoredAt);
  useEffect(() => {
    const at = poll.lastSuccessAt;
    if (at === null) return;
    if (restoredOnce.current !== null && at !== restoredOnce.current) {
      // The server answers again after a restored screen: read everything once, `me` included.
      restoredOnce.current = null;
      void queryClient.invalidateQueries({ queryKey: queryKeys.participantAll });
      return;
    }
    if (restoredOnce.current === null) touchOfflineSnapshot(participantId, at);
  }, [poll.lastSuccessAt, participantId, queryClient]);
  const features = home?.features ?? null;
  // A read's answer wins until the next good `updates`, which is the server's word again.
  const [readBack, setReadBack] = useState<{ count: number; at: number | null } | null>(null);
  const unreadCount = readBack && readBack.at === poll.lastSuccessAt ? readBack.count : poll.unreadCount;
  const lastSuccessAt = poll.lastSuccessAt;
  const reportUnread = useCallback((count: number) => setReadBack({ count, at: lastSuccessAt }), [lastSuccessAt]);
  const feed = useMemo<ParticipantFeed>(
    () => ({ eventId, name, participantId, home, features, poll, sessionLost, unreadCount, reportUnread }),
    [eventId, name, participantId, home, features, poll, sessionLost, unreadCount, reportUnread],
  );
  const last = poll.lastSuccessAt ? ` · 마지막 갱신 ${lastSeenText(poll.lastSuccessAt)}` : "";
  const status = poll.offline ? `연결이 끊겼어요${last}` : poll.failing ? `새 소식을 확인하지 못했어요${last}` : null;
  const area = (feature: ParticipantFeatureKey, element: ReactNode) =>
    features?.[feature] ? element : <Navigate to={participantPath(eventId, "home")} replace />;

  const words = useMemo(() => eventWords(home?.event.words), [home?.event.words]);
  return (
    <ParticipantFeedContext.Provider value={feed}>
      <EventWordsProvider words={words}>
      <Frame eventId={eventId} features={features} status={status} bell={<InboxBell eventId={eventId} unread={unreadCount} />}>
        <Routes>
          <Route index element={<HomeTab />} />
          <Route path="schedule/:itemId" element={area("schedule", <ChoiceScreen />)} />
          <Route path="schedule/*" element={area("schedule", <ScheduleTab />)} />
          <Route path="notices/*" element={area("notices", <NoticesTab />)} />
          <Route path="group/*" element={area("groups", <GroupTab />)} />
          {/* 숙소 opens from the home card and stays under the 홈 tab (DEC-085 Follow-up, G4 #459). */}
          <Route path="rooms/*" element={area("rooms", <RoomsScreen />)} />
          {/* 인원 확인 (DEC-176): opened from the 내 차량 card. */}
          <Route path="rides/:rideId/headcount" element={area("rides", <HeadcountScreen of="ride" />)} />
          {/* 알림함 (B5 #463): opened from the header bell, under the 홈 tab like 숙소. */}
          <Route path="inbox/*" element={<InboxScreen />} />
          {/* 설문 (DEC-116): opened from its home card or the inbox, under the 홈 tab. */}
          <Route path="survey" element={<SurveyScreen />} />
          <Route path="me/*" element={<MeTab onLeave={onLeave} />} />
          <Route path="*" element={<Navigate to={participantPath(eventId, "home")} replace />} />
        </Routes>
      </Frame>
      </EventWordsProvider>
    </ParticipantFeedContext.Provider>
  );
}

function Frame({
  eventId,
  features,
  status,
  bell,
  children,
}: {
  eventId: string;
  features: ParticipantFeed["features"];
  status: string | null;
  bell: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="participant-shell">
      <header className="participant-shell__header">
        <Link className="participant-gate__brand" to={participantPath(eventId, "home")} aria-label="참가자 홈">
          <img src={symbol} alt="" width={32} height={32} aria-hidden="true" />
          <span className="scene-wordmark">SCENE</span>
        </Link>
        {/* B5 #463: the bell stays on every tab; the five bottom tabs stay as they are (DEC-080 Follow-up). */}
        <div className="participant-shell__actions">{bell}</div>
      </header>
      {status ? (
        <p className="participant-shell__status" role="status">
          {status}
        </p>
      ) : null}
      <main className="participant-shell__main">{children}</main>
      <ParticipantTabBar eventId={eventId} features={features} />
    </div>
  );
}
