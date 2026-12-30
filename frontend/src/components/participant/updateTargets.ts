import type { QueryKey } from "@tanstack/react-query";
import type { FeedKey, ParticipantUpdates } from "../../api/participantHome";
import { queryKeys } from "../../api/queryKeys";

/**
 * Which reads an `updates` key reloads (participant-home-contract §4). This table is the only place
 * that joins the two; the poll hook invalidates exactly these keys when a value differs.
 *
 * Adding a card (C5 일정, D4 공지, G4 숙소, B5 알림함): put the card's `useQuery` under the
 * key already listed here — `queryKeys.participantSchedule(eventId)`, `participantNotices(eventId)`,
 * `participantRooms`, `participantNotifications` — or under a key that starts
 * with it (`[...queryKeys.participantNotices(eventId), "detail", id]`). Nothing else needs to change:
 * invalidation matches by prefix, reloads the queries on screen now, and marks the rest stale so they
 * load when their tab opens. Give those queries `staleTime: Infinity` (see `participantCardQuery`) so
 * a tab switch or window focus does not read again on its own; `updates` is the signal.
 */
export const UPDATE_TARGETS: Record<
  FeedKey,
  (eventId: string) => readonly QueryKey[]
> = {
  // 참석 확인 starting or moving its last day opens the application for changes (DEC-180).
  home: (eventId) => [queryKeys.participantHome(eventId), queryKeys.participantApplication(eventId)],
  schedule: (eventId) => [queryKeys.participantSchedule(eventId)],
  notices: (eventId) => [queryKeys.participantNotices(eventId)],
  // Becoming or leaving a leader is a group publication; leader-only notices and items change with it.
  group: (eventId) => [
    queryKeys.participantGroup(eventId),
    queryKeys.participantNotices(eventId),
    queryKeys.participantSchedule(eventId),
  ],
  // A leader's member list shows each member's room (api.md "숙소" `GET /participant/rooms`); a room publication does not raise `group`.
  rooms: (eventId) => [
    queryKeys.participantRooms(eventId),
    queryKeys.participantGroup(eventId),
    // A notice can be for some rooms, rides or 회비 미납자 (DEC-178): moving in or out shows or hides it.
    queryKeys.participantNotices(eventId),
  ],
  // 내 차량 (DEC-118): the first publication turns `features.rides` on, so home is read again with the card.
  rides: (eventId) => [
    queryKeys.participantRides(eventId),
    queryKeys.participantHome(eventId),
    queryKeys.participantNotices(eventId),
  ],
  // A check-in or its cancel opens or closes 내 조·숙소 (DEC-110).
  checkIn: (eventId) => [
    queryKeys.participantCheckIn(eventId),
    queryKeys.participantGroup(eventId),
    queryKeys.participantRooms(eventId),
  ],
  application: (eventId) => [queryKeys.participantApplication(eventId)],
  // 회비 (DEC-132): the settings or the person's own 입금 확인 changed.
  fee: (eventId) => [queryKeys.participantFee(eventId), queryKeys.participantNotices(eventId)],
};

/** Notifications (B5): a new item or a read changes the list and the badge. */
export const NOTIFICATION_TARGETS = (eventId: string): readonly QueryKey[] => [
  queryKeys.participantNotifications(eventId),
];

/**
 * Keys to reload between two `updates` answers. A value counts as changed when it differs, larger or
 * smaller (§4). A key missing from either side is left alone, so a server that adds or drops a key
 * does not reload anything by itself.
 */
export function changedTargets(
  eventId: string,
  before: ParticipantUpdates,
  after: ParticipantUpdates,
): QueryKey[] {
  const out: QueryKey[] = [];
  const seen = new Set<string>();
  const add = (keys: readonly QueryKey[]) => {
    for (const key of keys) {
      const id = JSON.stringify(key);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(key);
    }
  };
  for (const key of Object.keys(UPDATE_TARGETS) as FeedKey[]) {
    const old = before.versions[key];
    const next = after.versions[key];
    if (old === undefined || next === undefined || old === next) continue;
    add(UPDATE_TARGETS[key](eventId));
  }
  const a = before.notifications;
  const b = after.notifications;
  // An archived notice leaves the list and comes back on unarchive (#719) without moving latestSeq or
  // unreadCount (archiving already marked its rows read), so a notice-board change reloads the list too (#767).
  const noticesChanged =
    before.versions.notices !== undefined &&
    after.versions.notices !== undefined &&
    before.versions.notices !== after.versions.notices;
  if (
    (a &&
      b &&
      (a.latestSeq !== b.latestSeq || a.unreadCount !== b.unreadCount)) ||
    noticesChanged
  )
    add(NOTIFICATION_TARGETS(eventId));
  return out;
}

/** Shared query options for participant cards: read once, then only when `updates` says so. */
export const participantCardQuery = {
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;
