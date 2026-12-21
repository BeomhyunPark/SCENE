import { eventKind } from "../api/eventKinds";
import type { EventType } from "../api/events";

/**
 * 팀 이름 제안 (#1273 follow-up, 2026-12-19). Only names to tap in 팀 추가: the OWNER makes every team
 * and may type any name. Nothing here creates a team or is stored anywhere.
 */
/** Suggested names for this event, without the ones the event already has. */
export function teamSuggestions(eventType: EventType | null, taken: readonly string[]): string[] {
  const names = new Set(taken.map((name) => name.trim()));
  return eventKind(eventType).teams.filter((name) => !names.has(name));
}
