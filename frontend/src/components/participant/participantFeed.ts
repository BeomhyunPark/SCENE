import { createContext, useContext } from "react";
import type { ParticipantFeatures, ParticipantHome } from "../../api/participantHome";
import type { ParticipantPollState } from "./useParticipantUpdates";

/**
 * What every participant tab and card can read: the event, the areas that are on, the poll state
 * (last update, offline, server clock offset for "지금·다음") and the way out on a lost session.
 */
export type ParticipantFeed = {
  eventId: string;
  name: string;
  /** The signed-in person (DEC-130: the family member whose reads carry no `participantId`). */
  participantId: string;
  home: ParticipantHome | null;
  features: ParticipantFeatures | null;
  poll: ParticipantPollState;
  /** A card got `401`: drop the participant reads and show the sign-in screen. */
  sessionLost: () => void;
  /**
   * Unread notifications for the 알림함 bell (B5 #463): the last `updates` value, or the count a read
   * answered with until the next good `updates`. Null until the server sends `notifications`.
   */
  unreadCount: number | null;
  /** A `POST /participant/notifications/read` answered with this count: show it now. */
  reportUnread: (count: number) => void;
};

export const ParticipantFeedContext = createContext<ParticipantFeed | null>(null);

export function useParticipantFeed(): ParticipantFeed {
  const feed = useContext(ParticipantFeedContext);
  if (!feed) throw new Error("useParticipantFeed outside ParticipantShell");
  return feed;
}

/** Phone time corrected by the last `serverTime` (§6). For C5's "지금·다음 일정". */
export function serverNow(feed: Pick<ParticipantFeed, "poll">, phoneNow = Date.now()): number {
  return phoneNow + feed.poll.serverOffsetMs;
}

const clockFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function seoulParts(at: number): Record<string, string> {
  return Object.fromEntries(clockFormat.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
}

/** "HH:mm" in Korea time, for "마지막 갱신 HH:mm". */
export function clockText(at: number): string {
  const parts = seoulParts(at);
  return `${parts.hour}:${parts.minute}`;
}

/** "HH:mm" today, "M/D HH:mm" for an earlier day (B6: a screen saved yesterday must not read as today). */
export function lastSeenText(at: number, now = Date.now()): string {
  const then = seoulParts(at);
  const today = seoulParts(now);
  const time = `${then.hour}:${then.minute}`;
  return then.month === today.month && then.day === today.day ? time : `${then.month}/${then.day} ${time}`;
}
