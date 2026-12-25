import { describe, expect, it } from "vitest";
import type { Room, RoomBoard, RoomParticipant } from "../api/rooms";
import { applyRoomMove, applyRoomResult, groupMembers, nextRoomName, nightsText, numberedRoomNames, planRoomMove, warningText } from "./roomBoardView";

function person(id: string, patch: Partial<RoomParticipant> = {}): RoomParticipant {
  return {
    participantId: id,
    applicationId: null,
    name: id,
    cohort: null,
    gender: null,
    attendance: "FULL",
    slotIds: null,
    lodging: "LODGING",
    lodgingNights: [1, 2],
    group: null,
    draftGroupId: null,
    roomId: null,
    publishedRoomId: null,
    review: null,
    ...patch,
  };
}

function room(name: string): Room {
  return { roomId: name, name, locationNote: null, capacity: null, gender: null, sortOrder: 0, version: 0, memberCount: 0, warnings: [] };
}

describe("room board view (G3 #458)", () => {
  it("plans a move with what this screen saw and leaves out people who do not sleep over", () => {
    const people = [
      person("a"),
      person("b", { roomId: "r1" }),
      person("c", { lodging: "NOT_LODGING", lodgingNights: [] }),
      person("d", { roomId: "r2" }),
      person("e", { lodging: "NOT_LODGING", lodgingNights: [], roomId: "r1" }),
    ];
    const into = planRoomMove(people, ["a", "b", "c", "d", "e", "zz"], "r1");
    expect(into.changes).toEqual([
      { participantId: "a", fromRoomId: null, toRoomId: "r1" },
      { participantId: "d", fromRoomId: "r2", toRoomId: "r1" },
    ]);
    expect(into.notLodging.map((item) => item.participantId)).toEqual(["c"]);
    // Taking out is always allowed, also for someone who dropped lodging.
    const out = planRoomMove(people, ["b", "e", "a"], null);
    expect(out.changes.map((change) => change.participantId)).toEqual(["b", "e"]);
    expect(out.notLodging).toEqual([]);
  });

  it("shows a move before the server answers: rooms, 인원, 정원 초과 and the counts (#1467)", () => {
    const board: RoomBoard = {
      eventStatus: "ACTIVE",
      boardVersion: 5,
      rooms: [
        { ...room("r1"), memberCount: 2, warnings: [{ code: "NOT_LODGING", participantIds: ["b"] }] },
        { ...room("r2"), capacity: 1, memberCount: 1 },
        room("r3"),
      ],
      participants: [
        person("a", { roomId: "r1", publishedRoomId: "r1", review: { reasons: ["LODGING_CHANGED"], assignedAt: null } }),
        person("b", { roomId: "r1", publishedRoomId: "r1", lodging: "NOT_LODGING", lodgingNights: [] }),
        person("c", { roomId: "r2", publishedRoomId: "r2" }),
        person("d"),
      ],
      withdrawn: [],
      publication: {
        lastPublishedAt: null,
        lastPublishedByDisplayName: null,
        lastPublishedBoardVersion: null,
        activeCount: 4,
        eligibleCount: 3,
        assignedCount: 3,
        unassignedCount: 1,
        notLodgingAssignedCount: 1,
        changedParticipantCount: 0,
        roomChanges: 0,
        hasUnpublishedChanges: false,
      },
      groups: [],
      slots: null,
    };
    const next = applyRoomMove(board, [
      { participantId: "a", fromRoomId: "r1", toRoomId: "r2" },
      { participantId: "b", fromRoomId: "r1", toRoomId: null },
      { participantId: "d", fromRoomId: null, toRoomId: "r2" },
    ]);
    expect(next.participants.map((item) => item.roomId)).toEqual(["r2", null, "r2", "r2"]);
    expect(next.participants[0].review).toBeNull();
    expect(next.rooms[0]).toMatchObject({ memberCount: 0, warnings: [] });
    expect(next.rooms[1]).toMatchObject({ memberCount: 3, warnings: [{ code: "OVER_CAPACITY", count: 3, capacity: 1 }] });
    // Untouched rooms and people keep their identity, so their memoized cards do not render again.
    expect(next.rooms[2]).toBe(board.rooms[2]);
    expect(next.participants[2]).toBe(board.participants[2]);
    expect(next.publication).toMatchObject({ assignedCount: 3, unassignedCount: 0, notLodgingAssignedCount: 0, changedParticipantCount: 3, hasUnpublishedChanges: true });

    const answer = { changed: 3, alreadyApplied: 0, rooms: [{ roomId: "r2", memberCount: 3, warnings: [] }] };
    expect(applyRoomResult(next, { ...answer, boardVersion: 6 })).toMatchObject({ boardVersion: 6, rooms: [{}, { warnings: [] }, {}] });
    // Someone else wrote in between: the old version stays until the board is read again.
    expect(applyRoomResult(next, { ...answer, boardVersion: 8 }).boardVersion).toBe(5);
  });

  it("reads a group from the publication or from the working copy", () => {
    const people = [person("a", { group: { groupId: "g1", name: "1조" }, draftGroupId: "g2" }), person("b", { draftGroupId: "g1" })];
    expect(groupMembers(people, "g1", "published").map((item) => item.participantId)).toEqual(["a"]);
    expect(groupMembers(people, "g1", "draft").map((item) => item.participantId)).toEqual(["b"]);
  });

  it("names rooms", () => {
    expect(nextRoomName([])).toBe("방 1");
    expect(nextRoomName([room("301호"), room("302호")])).toBe("303호");
    expect(nextRoomName([room("A-09")])).toBe("A-10");
    expect(numberedRoomNames("", 301, 303, "호")).toEqual(["301호", "302호", "303호"]);
    expect(numberedRoomNames("본관 ", 1, 2, "")).toEqual(["본관 1", "본관 2"]);
    expect(numberedRoomNames("", 5, 4, "호")).toEqual([]);
    expect(numberedRoomNames("", 1, 101, "")).toEqual([]);
  });

  it("describes nights and warnings", () => {
    expect(nightsText(person("a"))).toBe("1·2박째");
    expect(nightsText(person("a", { lodging: "UNKNOWN", lodgingNights: null }))).toBe("숙박 모름");
    expect(nightsText(person("a", { lodging: "NOT_LODGING", lodgingNights: [] }))).toBe("숙박 안 함");
    expect(warningText({ code: "OVER_CAPACITY", count: 7, capacity: 6 })).toBe("정원 초과 7/6");
    expect(warningText({ code: "GENDER_UNKNOWN", participantIds: ["a", "b"] })).toBe("성별 모름 2명");
  });
});
