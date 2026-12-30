import type { Printout } from "../api/printout";
import type { RideBoard } from "../api/rides";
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

/** 카풀은 붙일 표지가 없다. */
export function rideSigns(board: RideBoard): Sign[] {
  const dates = new Map(board.days.map((day) => [day.day, day.date]));
  return board.rides
    .filter((ride) => !ride.carpool && ride.kind === "VEHICLE")
    .map((ride) => {
      const date = ride.departureDay ? dates.get(ride.departureDay) : undefined;
      const when = [date ? `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일` : "", ride.departureTime ?? ""].filter(Boolean).join(" ");
      return {
        key: ride.rideId,
        name: ride.name,
        sub: [when ? `${when} 출발` : "", ride.meetingPoint ?? ""].filter(Boolean).join(" · "),
        extra: { arrow: null, roster: board.participants.filter((p) => p.publishedRideId === ride.rideId).map((p) => ({ name: p.name, group: p.group?.name ?? null })) },
      };
    });
}

export function placeNames(schedule: PublishedSchedule | undefined): string[] {
  return [...new Set((schedule?.items ?? []).filter((item) => item.audience !== "STAFF").map((item) => item.place?.trim() ?? "").filter(Boolean))];
}

export function placeSign(key: string, name: string, arrow: ArrowWay | null): Sign {
  return { key, name, sub: "", extra: { arrow, roster: [] } };
}

export const EMPTY_TEXT: Record<Exclude<SignKind, "place">, string> = { room: "공개한 방이 없어요.", ride: "차량이 없어요.", group: "공개한 조가 없어요." };
