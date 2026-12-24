import type { WatchEvent, WatchSpace } from "../api/watch";

/** What an organization does from making an event to publishing its schedule, in order (#1390). */
export const WATCH_STEPS = ["행사 만들기", "신청서 만들기", "신청 열기", "첫 신청", "일정 공개"] as const;

/** 0 is still before the first step; `WATCH_STEPS.length` is through all of them. */
export type WatchStage = number;

export function eventSteps(event: WatchEvent): { label: string; done: boolean }[] {
  return [
    { label: "신청서", done: event.formMade },
    { label: "신청 열기", done: event.formOpened },
    { label: event.applied ? `신청 ${event.applications}명` : "첫 신청", done: event.applied },
    { label: "일정 공개", done: event.schedulePublished },
  ];
}

function eventStage(event: WatchEvent): WatchStage {
  const missing = eventSteps(event).findIndex((step) => !step.done);
  return missing === -1 ? WATCH_STEPS.length : missing + 1;
}

/** Where the organization stopped, read from the event that got furthest. */
export function spaceStage(space: WatchSpace): WatchStage {
  return Math.max(0, ...space.events.map(eventStage));
}

export function stageLabel(stage: WatchStage): string {
  return stage === WATCH_STEPS.length ? "다 마침" : `${WATCH_STEPS[stage]} 전`;
}

/** Organization, owner or event name, ignoring spaces and case. */
export function matchesWatch(space: WatchSpace, query: string): boolean {
  const plain = (text: string) => text.normalize("NFC").replace(/\s+/g, "").toLowerCase();
  const wanted = plain(query);
  return [space.name, ...space.ownerNames, ...space.events.map((event) => event.name)].some((name) => plain(name).includes(wanted));
}
