import type { Printout } from "../api/printout";
import type { PublishedSchedule } from "../api/schedule";
import type { ArrowWay, SignExtra } from "../nameTag/template";
import type { SignKind } from "./signDesigns";

/** 표지 한 장에 들어가는 것. 방·차량·조·장소는 앱에 이미 있는 것을 그대로 읽는다. 문 앞은 누구나 지나가므로 이름만 쓴다. */
export type Sign = { key: string; name: string; sub: string; extra: SignExtra };

export function roomSigns(printout: Printout): Sign[] {
  return printout.rooms.rooms.map((room) => ({
    key: room.roomId,
    name: room.name,
    sub: room.locationNote ?? "",
    extra: { arrow: null, roster: room.members.map((m) => ({ name: m.name, group: m.group })) },
  }));
}

export function groupSigns(printout: Printout, leaderWord: string): Sign[] {
  return printout.groups.groups.map((group) => {
    const leaders = group.members.filter((m) => m.leader).map((m) => m.name);
    return { key: group.groupId, name: group.name, sub: leaders.length ? `${leaderWord} ${leaders.join(", ")}` : "", extra: { arrow: null, roster: group.members.map((m) => ({ name: m.name, group: null })) } };
  });
}

/** 공개한 차량. 갈 때와 올 때 차가 다 있으면 어느 쪽인지 먼저 쓴다. */
export function rideSigns(printout: Printout, days: readonly string[]): Sign[] {
  const { rides } = printout.rides;
  const both = new Set(rides.map((ride) => ride.leg)).size > 1;
  return rides.map((ride) => {
    const date = ride.departureDay ? days[ride.departureDay - 1] : undefined;
    const when = [date ? `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일` : "", ride.departureTime ?? ""].filter(Boolean).join(" ");
    return {
      key: ride.rideId,
      name: ride.name,
      sub: [both ? (ride.leg === "RETURN" ? "올 때" : "갈 때") : "", when ? `${when} 출발` : "", ride.meetingPoint ?? ""].filter(Boolean).join(" · "),
      extra: { arrow: null, roster: ride.members.map((m) => ({ name: m.name, group: m.group })) },
    };
  });
}

/** 참가자에게 공개한 일정의 장소. 표지를 붙인 곳은 누구나 보므로 운영진·조장 일정의 장소는 넣지 않는다. */
export function placeNames(schedule: PublishedSchedule | undefined): string[] {
  return [...new Set((schedule?.items ?? []).filter((item) => item.audience === "ALL").map((item) => item.place?.trim() ?? "").filter(Boolean))];
}

export function placeSign(key: string, name: string, arrow: ArrowWay | null): Sign {
  return { key, name, sub: "", extra: { arrow, roster: [] } };
}

const NAMES = ["김하늘", "박지호", "이준서", "최시우", "정민재", "한도윤"];

/** 아직 찍을 것이 없을 때 디자인을 보여 줄 표지. 방과 장소를 정하기 전에도 디자인을 고를 수 있다. */
export function sampleSign(kind: SignKind, groupWord: string): Sign {
  const sign = (name: string, sub: string, names: string[] = [], arrow: ArrowWay | null = null): Sign => ({ key: "sample", name, sub, extra: { arrow, roster: names.map((one) => ({ name: one, group: null })) } });
  switch (kind) {
    case "room":
      return sign("201호", "2층", NAMES);
    case "ride":
      return sign("1호차", "9:00 출발", NAMES);
    case "group":
      return sign(`3${groupWord}`, "", NAMES);
    case "place":
      return sign("예배실", "", [], "right");
  }
}
