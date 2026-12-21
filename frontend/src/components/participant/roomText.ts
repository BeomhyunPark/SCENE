import type { ParticipantRooms } from "../../api/participantRooms";
import { participantLabel } from "../participantLabel";

/** "95 박 · 남성" — 또래 then 이름 as on 내 조 and the operator screens (#656), then the gender when there is one. */
export function personLine(person: { name: string; cohort: string | null; gender?: string | null }): string {
  return [participantLabel(person), person.gender ?? null].filter((part): part is string => Boolean(part)).join(" · ");
}

/** 방 이름 옆의 작은 줄: 위치 메모와 방의 성별 구분. */
export function roomMeta(room: { locationNote: string | null; genderLabel: string | null }): string | null {
  const parts = [room.locationNote, room.genderLabel ? `${room.genderLabel} 방` : null].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Before the arrival check-in (DEC-110): one line, no assignment. */
export const BEFORE_CHECK_IN_BOTH = `도착 체크인을 하면 조와 숙소를 알려 드려요.`;
export const BEFORE_CHECK_IN_GROUP = `도착 체크인을 하면 조를 알려 드려요.`;
export const BEFORE_CHECK_IN_ROOM = "도착 체크인을 하면 숙소를 알려 드려요.";

/** The sentence for a state without a room to show (participant-home-contract §1, DEC-085 §9). */
export function roomStateNote(data: ParticipantRooms): string | null {
  switch (data.status) {
    case "BEFORE_CHECK_IN":
      return BEFORE_CHECK_IN_ROOM;
    case "NOT_ELIGIBLE":
      return "신청 접수를 마친 참가자에게만 숙소를 보여 드려요.";
    case "NOT_PUBLISHED":
      return "숙소가 정해지면 여기에 보여요.";
    case "UNASSIGNED":
      return data.notLodging ? "숙박하지 않는다고 신청하셔서 배정한 방이 없어요." : "숙소를 정하고 있어요. 방이 정해지면 여기에 보여요.";
    case "ASSIGNED":
      return null;
  }
}

/** A room left from before the person changed the application to not stay overnight (DEC-085 Follow-up 결정 대기 7). */
export const NOT_LODGING_ASSIGNED = "숙박하지 않는다고 신청했지만 방을 배정받았어요. 궁금한 점은 운영진에게 문의해 주세요.";
