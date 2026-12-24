import { apiRequest } from "./client";
import type { LifecycleStatus } from "./events";

/** One event on the app owner's overview (#1390) and how far it got. */
export type WatchEvent = {
  eventId: string;
  name: string;
  lifecycleStatus: LifecycleStatus;
  startDate: string | null;
  endDate: string | null;
  dates: string[] | null;
  formMade: boolean;
  formOpened: boolean;
  applied: boolean;
  /** Applications that stand; withdrawn ones are left out. */
  applications: number;
  schedulePublished: boolean;
};

export type WatchSpace = {
  spaceId: string;
  name: string;
  ownerNames: string[];
  memberCount: number;
  lastActiveAt: string | null;
  /** This month's (Asia/Seoul) answered AI calls and about what they cost. */
  aiCalls: number;
  aiCostUsd: number;
  events: WatchEvent[];
};

/** Every organization, for the one account the server is set to. Anyone else gets 404. The key goes in a header, out of the access log. */
export function getWatch(key: string, signal?: AbortSignal): Promise<WatchSpace[]> {
  return apiRequest<{ spaces: WatchSpace[] }>("/api/v1/operator/watch", { headers: { "X-Watch-Key": encodeURIComponent(key) }, signal }).then(
    (view) => view.spaces,
  );
}
