import type { WatchFailure, WatchNewcomer, WatchSpace, WatchView } from "../api/watch";
import { ONLINE_WINDOW_MS } from "./lastActiveLabel";
import { spaceStage } from "./watchSteps";

const WEEK = 7 * 86_400_000;

/** Up to 신청서 만들기. Later steps, such as opening the form, may simply wait for their day. */
const STUCK_STAGES = 2;

export type Attention =
  | { kind: "error"; at: string; failure: WatchFailure }
  | { kind: "space"; at: string; space: WatchSpace }
  | { kind: "newcomer"; at: string; newcomer: WatchNewcomer };

/** Left the app within the last week, and is not in it now. */
function left(at: string | null, now: number): at is string {
  if (!at) return false;
  const gone = now - Date.parse(at);
  return gone >= ONLINE_WINDOW_MS && gone < WEEK;
}

/** What the app's owner should look at now (#1392): what broke, then who stopped early, newest first. */
export function watchAttention(view: WatchView, now: number): Attention[] {
  const stopped: Attention[] = [];
  const broken = new Set(view.errors.map((failure) => failure.spaceId));
  for (const space of view.spaces) {
    // One line for one organization: its error already says where to look.
    if (broken.has(space.spaceId)) continue;
    if (left(space.lastActiveAt, now) && spaceStage(space) < STUCK_STAGES) stopped.push({ kind: "space", at: space.lastActiveAt, space });
  }
  for (const newcomer of view.newcomers) {
    const at = newcomer.lastActiveAt ?? newcomer.signedUpAt;
    if (left(at, now)) stopped.push({ kind: "newcomer", at, newcomer });
  }
  stopped.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return [...view.errors.map((failure): Attention => ({ kind: "error", at: failure.lastAt, failure })), ...stopped];
}
