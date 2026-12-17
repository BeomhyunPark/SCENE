import type { EventType } from "../../api/events";

/**
 * The generated questions' wording that names where the event happens (DEC-128), the same strings
 * as the server's `PresetWording.java`. 수련회 says 수련회장, 캠프 캠프장, and every other type leaves
 * the place out. An event without a type was made before the type was asked and keeps 수련회장.
 */
export type PresetWording = {
  arrivalSlot: string;
  departureSlot: string;
  arrivalAt: string;
  departureAt: string;
  noLodging: string;
  partialNote: string;
  transportIn: string;
  shuttleIn: string;
  transportOut: string;
  shuttleOut: string;
};

const RETREAT: PresetWording = {
  arrivalSlot: "수련회장에 언제 도착하나요?",
  departureSlot: "수련회장에서 언제 출발하나요?",
  arrivalAt: "수련회장에 언제 도착할 예정인가요?",
  departureAt: "수련회장에서 언제 출발할 예정인가요?",
  noLodging: "수련회장에서 숙박하지 않아요",
  partialNote: "중간에 나갔다가 다시 오거나 수련회장에서 자지 않는다면 적어 주세요.",
  transportIn: "수련회장에 어떻게 가세요?",
  shuttleIn: "교회에서 수련회장으로 가는 차량이에요. 타는 날을 모두 골라 주세요.",
  transportOut: "수련회장에서 어떻게 돌아가세요?",
  shuttleOut: "수련회장에서 교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.",
};

const CAMP: PresetWording = {
  arrivalSlot: "캠프장에 언제 도착하나요?",
  departureSlot: "캠프장에서 언제 출발하나요?",
  arrivalAt: "캠프장에 언제 도착할 예정인가요?",
  departureAt: "캠프장에서 언제 출발할 예정인가요?",
  noLodging: "캠프장에서 숙박하지 않아요",
  partialNote: "중간에 나갔다가 다시 오거나 캠프장에서 자지 않는다면 적어 주세요.",
  transportIn: "캠프장에 어떻게 가세요?",
  shuttleIn: "교회에서 캠프장으로 가는 차량이에요. 타는 날을 모두 골라 주세요.",
  transportOut: "캠프장에서 어떻게 돌아가세요?",
  shuttleOut: "캠프장에서 교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.",
};

const NEUTRAL: PresetWording = {
  arrivalSlot: "언제부터 참석하나요?",
  departureSlot: "언제까지 참석하나요?",
  arrivalAt: "언제부터 참석할 예정인가요?",
  departureAt: "언제까지 참석할 예정인가요?",
  noLodging: "숙박하지 않아요",
  partialNote: "중간에 나갔다가 다시 오거나 숙박하지 않는다면 적어 주세요.",
  transportIn: "갈 때 어떻게 가세요?",
  shuttleIn: "교회에서 출발하는 차량이에요. 타는 날을 모두 골라 주세요.",
  transportOut: "올 때 어떻게 오세요?",
  shuttleOut: "교회로 돌아오는 차량이에요. 타는 날을 모두 골라 주세요.",
};

/** Every wording, for the test that compares this file with the server's. */
export const PRESET_WORDINGS = { RETREAT, CAMP, NEUTRAL } as const;

export function presetWording(type: EventType | null | undefined): PresetWording {
  if (type === null || type === undefined || type === "RETREAT") return RETREAT;
  if (type === "CAMP") return CAMP;
  return NEUTRAL;
}
