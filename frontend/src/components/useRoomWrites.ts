import { useState, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import {
  ROOM_CHANGES_MAX,
  ROOMS_MAX,
  assignRooms,
  autoAssignRooms,
  resetRooms,
  confirmRoomReview,
  createRoom,
  deleteRoom,
  problemIds,
  publishRooms,
  reorderRooms,
  roomConflicts,
  updateRoom,
  type Room,
  type RoomBoard,
  type RoomChange,
  type RoomFields,
  type RoomParticipant,
} from "../api/rooms";
import type { ResetChoice } from "./AssignmentReset";
import { commonFailure, count, type BoardWords, type Notice } from "./boardText";
import { withJosa } from "./josa";
import { participantLabel } from "./participantLabel";
import { applyRoomMove, applyRoomResult, planRoomMove, roomName, warningSummary } from "./roomBoardView";
import { seatsLeft, seatsShort } from "./rideBoardView";
import type { Publishing } from "./RoomPublishDialog";
import { useBoardNotice } from "./useBoardNotice";

export const WORDS: BoardWords = { subject: "숙소", board: "배정판" };

/**
 * 숙소 배정판의 쓰기 흐름: 알림 줄·바쁨 상태와, 수정하기·지우기·공개·초기화 창의 상태, 그리고 그 창들과 옮기기·확인·
 * 자동 배정·순서가 부르는 쓰기. 쓰기마다 배정판을 다시 읽은 뒤 결과를 알림 줄에 한 줄로 보인다. 옮기기만은 결과를 먼저
 * 보여 주고 저장하며, 다시 읽기를 기다리지 않는다(#1467). EventRooms.tsx의 Board에서 그대로 옮겼다(#1153).
 */
export function useRoomWrites({
  eventId,
  board,
  setSelected,
}: {
  eventId: string;
  board: RoomBoard;
  setSelected: Dispatch<SetStateAction<ReadonlySet<string>>>;
}) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useBoardNotice();
  const [busy, setBusy] = useState(false);
  // The room as it was when 수정하기 opened (#732). The board may be read again meanwhile, but the form still
  // holds these values, so saving keeps this version and gets "먼저 고쳐서". A conflict moves it to the latest.
  const [editing, setEditing] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState<Room | null>(null);
  const [publishing, setPublishing] = useState<Publishing | null>(null);
  const [resetting, setResetting] = useState(false);

  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));

  const boardKey = queryKeys.roomBoard(eventId);

  function reload() {
    return queryClient.invalidateQueries({ queryKey: boardKey });
  }

  /**
   * Runs a write, reads the board again, then shows the outcome so the message never runs ahead of the board.
   * With `moved` the board already shows the result (#1467): the last message stays until the new one replaces it, so
   * the board does not jump, and the next move need not wait for the read. A refused move goes back first.
   */
  async function write(action: () => Promise<string | Notice | null>, failure: (error: unknown) => string, moved?: RoomChange[]) {
    setBusy(true);
    if (!moved) setNotice(null);
    let outcome: Notice | null = null;
    let before: RoomBoard | undefined;
    try {
      if (moved) {
        // A read already on its way would put the old board back over the move.
        await queryClient.cancelQueries({ queryKey: boardKey });
        before = queryClient.getQueryData<RoomBoard>(boardKey);
        queryClient.setQueryData<RoomBoard>(boardKey, (current) => (current ? applyRoomMove(current, moved) : current));
      }
      const done = await action();
      if (done) outcome = typeof done === "string" ? { tone: "success", text: done } : done;
      if (moved) {
        void reload();
        setNotice(outcome);
        setBusy(false);
        return;
      }
    } catch (error) {
      if (before) queryClient.setQueryData(boardKey, before);
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      if (isApiError(error, "FORBIDDEN")) void queryClient.invalidateQueries({ queryKey: ["events", eventId, "operators"] });
      outcome = { tone: "error", text: commonFailure(WORDS, error) ?? failure(error) };
    }
    await reload();
    setNotice(outcome);
    setBusy(false);
  }

  /**
   * Puts `ids` in `toRoomId` (null takes them out) in one request. People who do not sleep over are left out of a
   * move into a room before sending; if the server still refuses some (their answer changed meanwhile), nothing is
   * saved and they are named.
   */
  function move(toRoomId: string | null, ids: string[], label?: string) {
    const { changes, notLodging: skipped } = planRoomMove(people, ids, toRoomId);
    const skippedText =
      skipped.length > 0
        ? ` 숙박하지 않는 ${skipped.length}명(${skipped.map(participantLabel).join(", ")})은 방에 넣을 수 없어 뺐어요.`
        : "";
    if (changes.length === 0) {
      setNotice(
        skipped.length > 0
          ? { tone: "error", text: `숙박하지 않는 사람은 방에 넣을 수 없어요.${skippedText}` }
          : { tone: "info", text: toRoomId === null ? "이미 미배정이에요." : "이미 그 방에 있어요." },
      );
      return;
    }
    if (changes.length > ROOM_CHANGES_MAX) {
      setNotice({ tone: "error", text: `한 번에 ${ROOM_CHANGES_MAX}명까지 옮길 수 있어요.` });
      return;
    }
    const toName = roomName(board.rooms, toRoomId);
    const to = board.rooms.find((room) => room.roomId === toRoomId);
    if (to && changes.length > seatsLeft(to)) {
      setNotice({ tone: "error", text: `${withJosa(to.name, "은/는")} ${seatsShort(seatsLeft(to))}.` });
      return;
    }
    void write(
      async () => {
        const result = await assignRooms(eventId, changes);
        queryClient.setQueryData<RoomBoard>(boardKey, (current) => (current ? applyRoomResult(current, result) : current));
        setSelected(new Set());
        const who = label ?? `${result.changed}명`;
        const base = toRoomId === null ? `${withJosa(who, "을/를")} 미배정으로 뺐어요.` : `${withJosa(who, "을/를")} ${toName}에 넣었어요.`;
        const already = result.alreadyApplied > 0 ? ` ${result.alreadyApplied}명은 이미 그 방에 있었어요.` : "";
        const warned = warningSummary(board.rooms, result.rooms.filter((room) => room.roomId === toRoomId));
        return { tone: warned ? "info" : "success", text: `${base}${already}${skippedText}${warned}` };
      },
      (error) => {
        if (isApiError(error, "INVALID_STATE_TRANSITION")) {
          const ids = problemIds(error);
          const names = ids.map((id) => byId.get(id)).filter((person): person is RoomParticipant => Boolean(person));
          setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
          const list = names.length > 0 ? ` (${names.map(participantLabel).join(", ")})` : "";
          return error.extensions.reason === "NOT_LODGING"
            ? `숙박하지 않는 사람이 있어 아무것도 저장하지 않았어요${list}. 그사이 신청이 바뀐 것 같아요. 그 사람을 빼고 다시 보내 주세요.`
            : `신청을 취소한 사람이 있어 아무것도 저장하지 않았어요${list}. 그 사람을 빼고 다시 보내 주세요.`;
        }
        const conflicts = roomConflicts(error);
        if (conflicts.length > 0) {
          const names = conflicts
            .map((item) => {
              const person = byId.get(item.participantId);
              return person ? `${participantLabel(person)}(지금 ${roomName(board.rooms, item.currentRoomId)})` : null;
            })
            .filter(Boolean);
          return `다른 운영자가 먼저 옮긴 사람이 있어 아무것도 저장하지 않았어요: ${names.join(", ")}. 최신 배정판을 불러왔으니 다시 보내 주세요.`;
        }
        if (isApiError(error, "CONFLICT") && error.extensions.reason === "OVER_CAPACITY") return `그사이 ${toName}에 자리가 부족해져 저장하지 않았어요. 최신 배정판을 불러왔어요.`;
        if (isApiError(error, "RESOURCE_NOT_FOUND")) return "그사이 지워진 방이 있어 저장하지 않았어요. 최신 배정판을 불러왔어요.";
        return "옮기지 못했어요. 배정판을 다시 불러왔어요.";
      },
      changes,
    );
  }

  function confirmReview(ids: string[], label: string) {
    void write(
      async () => {
        const result = await confirmRoomReview(eventId, ids);
        return result.confirmed > 0 ? `${label} 확인했어요. 방은 그대로예요.` : { tone: "info", text: "이미 확인한 내용이에요." };
      },
      () => "확인하지 못했어요. 배정판을 다시 불러왔어요.",
    );
  }

  function saveRoom(room: Room | null, fields: RoomFields): Promise<boolean> {
    let ok = false;
    let stale = false;
    return write(
      async () => {
        if (room) {
          await updateRoom(eventId, room.roomId, fields, room.version).catch((error: unknown) => {
            stale = isApiError(error, "CONCURRENT_MODIFICATION");
            throw error;
          });
          setEditing(null);
          ok = true;
          return `${withJosa(fields.name ?? room.name, "을/를")} 고쳤어요.`;
        }
        const result = await createRoom(eventId, fields);
        ok = true;
        return `${withJosa(result.room.name, "을/를")} 만들었어요.`;
      },
      (error) => roomWriteFailure(error, board.rooms.length),
    ).then(() => {
      // "최신 상태를 불러왔으니 다시 확인해 주세요": the form shows the room as it is now.
      if (stale && room) {
        const latest = queryClient.getQueryData<RoomBoard>(boardKey)?.rooms.find((item) => item.roomId === room.roomId);
        setEditing(latest ?? null);
      }
      return ok;
    });
  }

  function createMany(names: string[], fields: Omit<RoomFields, "name">): Promise<boolean> {
    let ok = false;
    return write(
      async () => {
        if (board.rooms.length + names.length > ROOMS_MAX) {
          return { tone: "error", text: `방은 ${ROOMS_MAX}개까지예요. 지금 ${board.rooms.length}개가 있어요.` };
        }
        const taken = new Set(board.rooms.map((room) => room.name));
        let made = 0;
        const skipped: string[] = [];
        for (const name of names) {
          if (taken.has(name)) {
            skipped.push(name);
            continue;
          }
          try {
            await createRoom(eventId, { ...fields, name });
            made += 1;
          } catch (error) {
            if (isApiError(error, "CONFLICT") && error.extensions.reason !== "ROOM_LIMIT") {
              skipped.push(name);
              continue;
            }
            // Rooms made before the failure stay; say how many, whatever the failure was.
            if (made === 0) throw error;
            return { tone: "error", text: `방 ${made}개를 만든 뒤 멈췄어요. ${commonFailure(WORDS, error) ?? roomWriteFailure(error, board.rooms.length + made)}` };
          }
        }
        ok = made > 0;
        return {
          tone: skipped.length > 0 ? "info" : "success",
          text: `방 ${made}개를 만들었어요.${skipped.length > 0 ? ` 같은 이름이 있어 ${withJosa(skipped.join(", "), "은/는")} 건너뛰었어요.` : ""}`,
        };
      },
      (error) => roomWriteFailure(error, board.rooms.length),
    ).then(() => ok);
  }

  function remove(room: Room) {
    void write(
      async () => {
        const result = await deleteRoom(eventId, room.roomId, room.version);
        setDeleting(null);
        return result.unassignedCount > 0 ? `${withJosa(room.name, "을/를")} 지웠어요. ${result.unassignedCount}명이 미배정이 됐어요.` : `${withJosa(room.name, "을/를")} 지웠어요.`;
      },
      (error) => {
        setDeleting(null);
        return isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 이 방을 먼저 고쳐서 지우지 않았어요. 최신 상태를 확인하고 다시 지워 주세요."
          : isApiError(error, "RESOURCE_NOT_FOUND")
            ? "이미 지워진 방이에요."
            : "방을 지우지 못했어요.";
      },
    );
  }

  /** 자동 배정 (DEC-105): one request; the result is one line in the notice slot. */
  function autoAssign() {
    void write(
      async () => {
        const result = await autoAssignRooms(eventId, board.boardVersion);
        const placed = result.assigned > 0 ? `${result.assigned}명을 방에 넣었어요.` : "더 넣을 수 있는 사람이 없어요.";
        const left = [
          result.noRoom > 0 ? `${result.noRoom}명은 자리가 없어요.` : null,
          result.noGender > 0 ? `${result.noGender}명은 성별 정보가 없어요. 직접 배정해 주세요.` : null,
        ].filter(Boolean);
        return left.length > 0 ? { tone: "info", text: [placed, ...left].join(" ") } : placed;
      },
      (error) => (isApiError(error, "CONCURRENT_MODIFICATION") ? "다른 운영자가 먼저 바꿔서 배정하지 않았어요. 최신 상태를 확인하고 다시 눌러 주세요." : "자동 배정을 하지 못했어요."),
    );
  }

  /** 배정 초기화: empties the working copy in one request; the result is one line in the notice slot. */
  async function reset(choice: ResetChoice) {
    setSelected(new Set());
    await write(
      async () => {
        const result = await resetRooms(eventId, { expectedBoardVersion: board.boardVersion, scope: choice.scope });
        if (result.unassigned === 0 && result.deletedRooms === 0) return { tone: "info", text: "비울 것이 없어요." };
        const people = result.unassigned > 0 ? `${count(result.unassigned)}명을 미배정으로 뺐어요.` : null;
        const rooms = result.deletedRooms > 0 ? `방 ${count(result.deletedRooms)}개를 지웠어요.` : null;
        return [people, rooms].filter(Boolean).join(" ");
      },
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 먼저 바꿔서 초기화하지 않았어요. 최신 상태를 확인하고 다시 눌러 주세요."
          : "초기화하지 못했어요. 다시 시도해 주세요.",
    );
    setResetting(false);
  }

  function shift(room: Room, by: -1 | 1) {
    const ids = board.rooms.map((item) => item.roomId);
    const from = ids.indexOf(room.roomId);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    void write(
      async () => {
        await reorderRooms(eventId, ids);
        return null;
      },
      (error) => (isApiError(error, "CONFLICT") ? "다른 운영자가 방을 바꿔서 순서를 저장하지 않았어요. 최신 순서를 불러왔어요." : "순서를 바꾸지 못했어요."),
    );
  }

  /** Sends the version this screen shows; CONFIRMATION_REQUIRED and a version conflict keep the dialog open. */
  function publish(state: Publishing) {
    const expected = board.boardVersion;
    void write(
      async () => {
        try {
          const result = await publishRooms(eventId, {
            expectedBoardVersion: expected,
            confirmUnassigned: state.unassigned !== null,
            confirmNotLodging: state.notLodging !== null,
            notify: state.notify,
          });
          setPublishing(null);
          if (result.result === "ALREADY_PUBLISHED") {
            return { tone: "info", text: "참가자에게 보이는 숙소 배정과 같아서 새로 공개하지 않았어요." };
          }
          const parts = [`방이 바뀐 사람 ${count(result.changedParticipantCount)}명`];
          if (result.unassignedCount > 0) parts.push(`미배정 ${count(result.unassignedCount)}명`);
          if (result.roomsWithWarnings > 0) parts.push(`경고가 있는 방 ${count(result.roomsWithWarnings)}개`);
          parts.push(state.notify ? `알림 ${count(result.notifiedCount)}명` : "알림 보내지 않음");
          return `참가자에게 숙소를 공개했어요. ${parts.join(" · ")}`;
        } catch (error) {
          if (isApiError(error, "CONFIRMATION_REQUIRED")) {
            const unassigned = extensionCount(error, "unassignedCount");
            const notLodgingCount = extensionCount(error, "notLodgingAssignedCount");
            setPublishing({
              ...state,
              unassigned: unassigned > 0 ? unassigned : null,
              notLodging: notLodgingCount > 0 ? notLodgingCount : null,
              stale: false,
            });
            return null;
          }
          if (isApiError(error, "CONCURRENT_MODIFICATION")) {
            setPublishing({ ...state, unassigned: null, notLodging: null, stale: true });
            return null;
          }
          setPublishing(null);
          throw error;
        }
      },
      () => "공개하지 못했어요. 배정판을 다시 불러왔어요.",
    );
  }

  return {
    notice,
    setNotice,
    busy,
    editing,
    setEditing,
    deleting,
    setDeleting,
    publishing,
    setPublishing,
    resetting,
    setResetting,
    write,
    move,
    confirmReview,
    saveRoom,
    createMany,
    remove,
    autoAssign,
    reset,
    shift,
    publish,
  };
}

function roomWriteFailure(error: unknown, roomCount: number): string {
  if (isApiError(error, "CONFLICT")) {
    return error.extensions.reason === "ROOM_LIMIT" || roomCount >= ROOMS_MAX
      ? `방은 ${ROOMS_MAX}개까지 만들 수 있어요.`
      : "같은 이름의 방이 있어요. 다른 이름을 써 주세요.";
  }
  if (isApiError(error, "CONCURRENT_MODIFICATION")) return "다른 운영자가 이 방을 먼저 고쳐서 저장하지 않았어요. 최신 상태를 불러왔으니 다시 확인해 주세요.";
  if (isApiError(error, "VALIDATION_FAILED")) return "방 정보를 다시 확인해 주세요. 성별 구분은 신청서의 성별 보기 중에서 골라 주세요.";
  return "방을 저장하지 못했어요.";
}

function extensionCount(error: unknown, key: string): number {
  if (!isApiError(error)) return 0;
  const raw = error.extensions[key];
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : 0;
}
