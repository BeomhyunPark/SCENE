import type { EventType } from "../api/events";

/**
 * 팀 이름 제안 (#1273 follow-up, 2026-12-19). Only names to tap in 팀 추가: the OWNER makes every team
 * and may type any name. Nothing here creates a team or is stored anywhere.
 */
const COMMON = ["찬양팀", "방송팀", "진행팀", "식사팀", "차량팀", "기도팀"];

const BY_TYPE: Partial<Record<EventType, readonly string[]>> = {
  RETREAT: COMMON,
  CAMP: ["진행팀", "찬양팀", "방송팀", "식사팀", "안전팀", "차량팀"],
  BIBLE_SCHOOL: ["교사팀", "찬양팀", "간식팀", "안전팀", "진행팀", "차량팀"],
  VISION_TRIP: ["사역팀", "공연팀", "미디어팀", "기도팀", "회계팀", "의료팀"],
  SHORT_TERM_MISSION: ["사역팀", "공연팀", "미디어팀", "기도팀", "회계팀", "의료팀"],
  OUTREACH: ["전도팀", "찬양팀", "안내팀", "미디어팀", "기도팀", "간식팀"],
  WORKSHOP: ["진행팀", "접수팀", "안내팀", "방송팀", "식사팀", "기도팀"],
};

/** Suggested names for this event, without the ones the event already has. */
export function teamSuggestions(eventType: EventType | null, taken: readonly string[]): string[] {
  const names = new Set(taken.map((name) => name.trim()));
  return (BY_TYPE[eventType ?? "OTHER"] ?? COMMON).filter((name) => !names.has(name));
}
