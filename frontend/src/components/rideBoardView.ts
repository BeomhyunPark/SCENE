import { sameLane, type Ride, type RideAssignResult, type RideBoard, type RideChange, type RideKind, type RideLane, type RideParticipant } from "../api/rides";
import { genderTone } from "./roomBoardView";

/** 차량 배정판의 거르기·이름·출발 문구 (DEC-118). 화면과 시험이 같은 규칙을 쓴다. */
export const ANY = "any";
/** 이동 수단 거르기: 차량이 필요한 사람(단체 이동 차량, 또는 이동 수단 질문이 없는 행사). */
export const WANTS = "wants";
/** 이동 수단 답이 없거나 그 보기가 숨겨진 사람. */
export const NO_TRANSPORT = "none";

export type RideFilters = {
  q: string;
  /** `WANTS`, `ANY`, `NO_TRANSPORT`, or an option id. */
  transport: string;
};

export const EMPTY_RIDE_FILTERS: RideFilters = { q: "", transport: WANTS };

/** 미배정 목록에 보일 사람. 탄 사람은 차량 카드에 있다(DEC-168). */
export function matchesRideFilters(person: RideParticipant, filters: RideFilters): boolean {
  if (person.rideId !== null) return false;
  if (filters.transport === WANTS && !person.wantsRide) return false;
  if (filters.transport === NO_TRANSPORT && person.transport !== null) return false;
  if (filters.transport !== WANTS && filters.transport !== ANY && filters.transport !== NO_TRANSPORT && person.transport?.optionId !== filters.transport) {
    return false;
  }
  return matchesName(person, filters.q);
}

/** 이름 검색. 미배정과 차량 카드가 함께 쓴다. 카풀 희망자는 동네로도 찾는다(DEC-170). */
export function matchesName(person: Pick<RideParticipant, "name" | "cohort" | "carpoolArea">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = `${person.cohort ?? ""} ${person.name} ${person.carpoolArea ?? ""}`.toLowerCase();
  return q.split(/[\s,]+/).filter(Boolean).every((word) => text.includes(word));
}

/** 한 조의 사람들. `groupId`가 null이면 조가 없는 사람이다. `total`은 그 조에서 차량이 필요하거나 이미 탄 사람 수(카풀은 뺀다). */
export type RideGroupPeople = { groupId: string | null; name: string | null; people: RideParticipant[]; total: number };

export type RideGroups = {
  /** 조가 하나라도 있는가. 없으면 묶지 않고 이름만 늘어놓는다. */
  any: boolean;
  split: (people: RideParticipant[]) => RideGroupPeople[];
};

/**
 * 사람을 조별로 묶는다(DEC-168). 조 편성 작업본을 볼 수 있으면 작업본, 아니면 공개한 조다. 그래서 조를 공개하기 전에도
 * 묶인다. 조는 조 편성의 순서, 조 없는 사람은 맨 뒤, 한 조 안에서는 남·여 순이다.
 */
export function rideGroups(board: Pick<RideBoard, "groups" | "draftGroups" | "participants" | "lane" | "rides">): RideGroups {
  const draft = board.draftGroups.length > 0;
  const groups = [...(draft ? board.draftGroups : board.groups)].sort((a, b) => a.sortOrder - b.sortOrder);
  const known = new Set(groups.map((group) => group.groupId));
  const groupOf = (person: RideParticipant) => {
    const id = draft ? person.draftGroupId : (person.group?.groupId ?? null);
    return id !== null && known.has(id) ? id : null;
  };
  const carpools = new Set(board.rides.filter((ride) => ride.carpool).map((ride) => ride.rideId));
  const totals = new Map<string | null, number>();
  for (const person of board.participants) {
    if (board.lane.kind !== "FLIGHT" && !person.wantsRide && person.rideId === null) continue;
    // 카풀을 기다리거나 카풀로 가는 사람은 조와 따로 움직인다. 없는 셈 쳐야 나머지가 다 모인 조가 나뉜 것처럼 보이지 않는다.
    if (person.wantsCarpool && (person.rideId === null || carpools.has(person.rideId))) continue;
    totals.set(groupOf(person), (totals.get(groupOf(person)) ?? 0) + 1);
  }
  const order = { male: 0, female: 1, none: 2 };
  return {
    any: groups.length > 0,
    split: (people) => {
      const buckets = new Map<string | null, RideParticipant[]>();
      for (const person of people) {
        const id = groupOf(person);
        const bucket = buckets.get(id);
        if (bucket) bucket.push(person);
        else buckets.set(id, [person]);
      }
      return [...groups.map((group) => ({ groupId: group.groupId as string | null, name: group.name as string | null })), { groupId: null, name: null }].flatMap((group) => {
        const bucket = buckets.get(group.groupId);
        if (!bucket) return [];
        return [{ ...group, people: bucket.sort((a, b) => order[rideTone(a)] - order[rideTone(b)]), total: totals.get(group.groupId) ?? 0 }];
      });
    },
  };
}

export function rideTone(person: Pick<RideParticipant, "gender">): "male" | "female" | "none" {
  return person.gender ? genderTone(person.gender.optionId, [{ value: person.gender.optionId, label: person.gender.label }]) : "none";
}

/** 남·여 인원. 성별을 아는 사람이 없으면 null이라 숫자를 보이지 않는다. */
export function genderCounts(people: RideParticipant[]): { male: number; female: number } | null {
  const male = people.filter((person) => rideTone(person) === "male").length;
  const female = people.filter((person) => rideTone(person) === "female").length;
  return male + female > 0 ? { male, female } : null;
}

/** 이동 수단 거르기의 보기: 차량 필요, 전체, 답한 보기마다(인원), 답 없음. */
export function transportOptions(board: RideBoard): { value: string; label: string }[] {
  const counts = new Map<string, { label: string; count: number }>();
  let none = 0;
  for (const person of board.participants) {
    if (!person.transport) {
      none += 1;
      continue;
    }
    const item = counts.get(person.transport.optionId) ?? { label: person.transport.label, count: 0 };
    item.count += 1;
    counts.set(person.transport.optionId, item);
  }
  const wants = board.participants.filter((person) => person.wantsRide).length;
  return [
    { value: WANTS, label: `차량 필요 (${wants})` },
    { value: ANY, label: "전체" },
    ...[...counts.entries()].map(([value, item]) => ({ value, label: `${item.label} (${item.count})` })),
    ...(none > 0 ? [{ value: NO_TRANSPORT, label: `답 없음 (${none})` }] : []),
  ];
}

export function rideName(rides: Ride[], rideId: string | null): string {
  if (rideId === null) return "미배정";
  return rides.find((ride) => ride.rideId === rideId)?.name ?? "지워진 차량";
}

/** "40/45": 정원이 없으면 "40". */
export function seatsText(ride: Pick<Ride, "memberCount" | "capacity">): string {
  return `${ride.memberCount}${ride.capacity !== null ? `/${ride.capacity}` : ""}`;
}

/** Seats left on a ride (DEC-166); `Infinity` without a capacity, 0 when full or already over. */
export function seatsLeft(ride: Pick<Ride, "memberCount" | "capacity">): number {
  return ride.capacity === null ? Infinity : Math.max(0, ride.capacity - ride.memberCount);
}

/** Why more people than `left` do not fit: "정원이 찼어요" or "2자리만 남았어요". */
export function seatsShort(left: number): string {
  return left === 0 ? "정원이 찼어요" : `${left}자리만 남았어요`;
}

/** "1일차 07:30" (기간이 있으면 "1/22 07:30"), 정하지 않았으면 null. */
export function departureLabel(ride: Pick<Ride, "departureDay" | "departureTime">, days: RideBoard["days"]): string | null {
  const date = ride.departureDay === null ? null : days.find((day) => day.day === ride.departureDay)?.date;
  const match = date ? /^\d{4}-(\d{2})-(\d{2})$/.exec(date) : null;
  const day = match ? `${Number(match[1])}/${Number(match[2])}` : ride.departureDay !== null ? `${ride.departureDay}일차` : null;
  const parts = [day, ride.departureTime].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? `${parts.join(" ")} 출발` : null;
}

/** 차량 or 항공편 (DEC-134). */
export function rideNoun(kind: RideKind): string {
  return kind === "FLIGHT" ? "항공편" : "차량";
}

/** "갈 때 항공편": a lane's name on the board. */
export function laneLabel(lane: RideLane): string {
  return `${lane.leg === "RETURN" ? "올 때" : "갈 때"} ${rideNoun(lane.kind)}`;
}

/**
 * 미배정 for a publication. One board publishes every lane at once and a person counts once per lane, so with more
 * than one lane in use the total is larger than the number of people: each lane gets its own line instead.
 */
export function unassignedLines(lanes: Array<RideLane & { unassignedCount: number }>, total: number): string[] {
  if (lanes.length < 2) return [`미배정 ${total.toLocaleString("ko-KR")}명`];
  const lines = lanes.filter((lane) => lane.unassignedCount > 0).map((lane) => `${laneLabel(lane)} 미배정 ${lane.unassignedCount.toLocaleString("ko-KR")}명`);
  return lines.length > 0 ? lines : ["미배정 0명"];
}

/** A stable value for a lane in a control. */
export function laneKey(lane: RideLane): string {
  return `${lane.leg}:${lane.kind}`;
}

/**
 * "3/2 ICN 10:30 → PNH 13:20" (arrival on another day: "→ ICN 07:00 (3/3)"). Times are as written on the ticket, each in
 * its airport's zone, so nothing is converted. Null when nothing is set.
 */
export function flightLine(
  ride: Pick<Ride, "meetingPoint" | "departureDay" | "departureTime" | "arrivalPoint" | "arrivalDay" | "arrivalTime">,
  days: RideBoard["days"],
): string | null {
  const date = (day: number | null) => {
    if (day === null) return null;
    const iso = arrivalDays(days).find((item) => item.day === day)?.date;
    const match = iso ? /^\d{4}-(\d{2})-(\d{2})$/.exec(iso) : null;
    return match ? `${Number(match[1])}/${Number(match[2])}` : `${day}일차`;
  };
  const join = (parts: (string | null)[]) => parts.filter((part): part is string => Boolean(part)).join(" ");
  const from = join([date(ride.departureDay), ride.meetingPoint, ride.departureTime]);
  const laterDay = ride.arrivalDay !== null && ride.arrivalDay !== ride.departureDay ? `(${date(ride.arrivalDay)})` : null;
  const to = join([ride.arrivalPoint, ride.arrivalTime, laterDay]);
  if (!from && !to) return null;
  return to ? `${from} → ${to}`.trim() : from;
}

/**
 * The days a flight can land on: the event days and the day after the last one, for a night flight home that
 * lands the next morning (the server takes `arrivalDay` up to the event length + 1).
 */
export function arrivalDays(days: RideBoard["days"]): RideBoard["days"] {
  const last = days[days.length - 1];
  const match = last ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(last.date) : null;
  if (!last || !match) return days;
  const next = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1));
  return [...days, { day: last.day + 1, date: next.toISOString().slice(0, 10) }];
}

/**
 * The board as it will be once `changes` are saved, to show before the server answers (#1467), as `applyRoomMove` does
 * for 숙소: each person's ride in this lane, the rides' 인원 and 정원 초과, and the lane's 배정·미배정 counts.
 */
export function applyRideMove(board: RideBoard, changes: RideChange[]): RideBoard {
  const to = new Map(changes.map((change) => [change.participantId, change.toRideId]));
  const delta = new Map<string, number>();
  const add = (rideId: string | null, by: number) => {
    if (rideId !== null) delta.set(rideId, (delta.get(rideId) ?? 0) + by);
  };
  let assigned = 0;
  let unassigned = 0;
  let unpublished = false;
  const participants = board.participants.map((person) => {
    const rideId = to.get(person.participantId);
    if (rideId === undefined || rideId === person.rideId) return person;
    add(person.rideId, -1);
    add(rideId, 1);
    const by = Number(rideId !== null) - Number(person.rideId !== null);
    assigned += by;
    // Everyone needs a flight; a vehicle only who chose one (DEC-134).
    if (board.lane.kind === "FLIGHT" || person.wantsRide) unassigned -= by;
    if (rideId !== person.publishedRideId) unpublished = true;
    return { ...person, rideId };
  });
  return {
    ...board,
    participants,
    rides: board.rides.map((ride) => {
      const by = delta.get(ride.rideId);
      if (by === undefined) return ride;
      const memberCount = ride.memberCount + by;
      return { ...ride, memberCount, warnings: ride.capacity !== null && memberCount > ride.capacity ? [{ code: "OVER_CAPACITY", count: memberCount, capacity: ride.capacity }] : [] };
    }),
    lanes: board.lanes.map((lane) =>
      sameLane(lane, board.lane) ? { ...lane, assignedCount: lane.assignedCount + assigned, unassignedCount: lane.unassignedCount + unassigned } : lane,
    ),
    // The publication covers every lane, so only the next read can say that nothing is left to publish.
    publication: { ...board.publication, hasUnpublishedChanges: board.publication.hasUnpublishedChanges || unpublished },
  };
}

/** Puts the server's answer on the board shown first; the version rule is `applyRoomResult`'s. */
export function applyRideResult(board: RideBoard, result: RideAssignResult): RideBoard {
  const states = new Map(result.rides.map((ride) => [ride.rideId, ride]));
  return {
    ...board,
    boardVersion: result.boardVersion === board.boardVersion + 1 ? result.boardVersion : board.boardVersion,
    rides: board.rides.map((ride) => {
      const state = states.get(ride.rideId);
      return state ? { ...ride, memberCount: state.memberCount, warnings: state.warnings } : ride;
    }),
  };
}
