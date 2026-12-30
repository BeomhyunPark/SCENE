import { useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { getParticipantSchedule, type ParticipantScheduleItem } from "../../api/participantSchedule";
import { queryKeys } from "../../api/queryKeys";
import type { ScheduleDay } from "../../api/schedule";
import type { FamilyMember } from "../../api/participantHome";
import { useFamily, useMemberId, withMember } from "./familyContext";
import { serverNow, useParticipantFeed } from "./participantFeed";
import { nextBoundaryMs, type TimedItem } from "./scheduleNow";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";

/**
 * The 일정 read shared by the home card and the 일정 tab: one request, one cache entry. It reloads only
 * when `updates.schedule` (or `updates.group`, which can change leader-only items) changes; the screen
 * never polls this path itself (200 people on one Wi-Fi).
 */
export function useParticipantScheduleQuery(eventId: string) {
  const memberId = useMemberId();
  const query = useQuery(scheduleQuery(eventId, memberId));
  useSessionGuard(query.error);
  return query;
}

const scheduleQuery = (eventId: string, memberId: string | null) => ({
  queryKey: withMember(queryKeys.participantSchedule(eventId), memberId),
  queryFn: ({ signal }: { signal: AbortSignal }) => getParticipantSchedule(signal, memberId),
  ...participantCardQuery,
});

/** Each child of a family with what they picked (DEC-189), in the family's order; empty with one person. */
export function useFamilySchedules(eventId: string, enabled = true): { member: FamilyMember; items: ParticipantScheduleItem[] }[] {
  const family = useFamily();
  const { participantId } = useParticipantFeed();
  const queries = useQueries({
    queries: family.map((member) => ({ ...scheduleQuery(eventId, member.participantId === participantId ? null : member.participantId), enabled })),
  });
  return family.map((member, index) => ({ member, items: queries[index].data?.items ?? [] }));
}

/** Longest sleep between recomputes, so a phone waking from sleep catches up soon. */
const MAX_SLEEP_MS = 60_000;

/**
 * The corrected clock (§6) for 지금·다음, re-read on the phone's own timer at the next start or end
 * (at most a minute apart). It calls no server.
 */
export function useScheduleClock(items: readonly TimedItem[], days: readonly ScheduleDay[], timeZone?: string): number {
  const feed = useParticipantFeed();
  const [now, setNow] = useState(() => serverNow(feed));
  const offset = feed.poll.serverOffsetMs;
  useEffect(() => {
    const current = Date.now() + offset;
    // A new answer can move the offset; catch up at once instead of at the next boundary.
    const stale = Math.abs(current - now) > 1000;
    const boundary = nextBoundaryMs(items, current, days, timeZone);
    const wait = stale ? 0 : boundary === null ? MAX_SLEEP_MS : Math.min(Math.max(boundary - current, 0) + 50, MAX_SLEEP_MS);
    const timer = window.setTimeout(() => setNow(Date.now() + offset), wait);
    return () => window.clearTimeout(timer);
  }, [items, days, timeZone, offset, now]);
  return now;
}
