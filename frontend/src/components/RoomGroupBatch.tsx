import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getGroupBoard } from "../api/groups";
import { queryKeys } from "../api/queryKeys";
import type { RoomBoard } from "../api/rooms";
import { Button } from "./Button";
import { groupMembers, roomOptionLabel } from "./roomBoardView";
import { Select } from "./Select";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/** 조 단위 일괄 배정 (DEC-085 §5): one request with the group's members; people who do not sleep over stay out. */
export function GroupBatch({
  eventId,
  board,
  busy,
  onSend,
}: {
  eventId: string;
  board: RoomBoard;
  busy: boolean;
  onSend: (roomId: string, ids: string[], label: string) => void;
}) {
  const t = useSay();
  const hasDraft = board.participants.some((person) => person.draftGroupId !== null);
  const [source, setSource] = useState<"published" | "draft">("published");
  const [groupId, setGroupId] = useState("");
  const [roomId, setRoomId] = useState("");
  const draftBoard = useQuery({
    queryKey: queryKeys.groupBoard(eventId),
    queryFn: ({ signal }) => getGroupBoard(eventId, signal),
    enabled: hasDraft && source === "draft",
    retry: false,
  });
  const groups =
    source === "draft"
      ? (draftBoard.data?.groups ?? []).map((group) => ({ groupId: group.groupId, name: group.name }))
      : board.groups.map((group) => ({ groupId: group.groupId, name: group.name }));
  const group = groups.find((item) => item.groupId === groupId) ?? null;
  const members = group ? groupMembers(board.participants, group.groupId, source) : [];
  const skipped = members.filter((person) => person.lodging === "NOT_LODGING").length;
  const room = board.rooms.find((item) => item.roomId === roomId) ?? null;
  const moving = room ? members.filter((person) => person.lodging !== "NOT_LODGING" && person.roomId !== room.roomId).length : 0;
  return (
    <section className="event-rooms__batch" aria-labelledby="rooms-batch-title">
      <h2 id="rooms-batch-title" className="event-groups__subtitle">
        {t`조 단위로 넣기`}
      </h2>
      <p className="event-groups__muted">
        {sentenceLines(t`${source === "draft" ? t`조 편성 작업본` : t`공개한 조 편성`}의 조원을 한 번에 한 방에 넣어요. 나중에 조가 바뀌어도 방은 그대로예요.`)}
      </p>
      <div className="event-groups__filters">
        {hasDraft ? (
          <label className="event-groups__field">
            <span className="event-groups__field-label">{t`조 기준`}</span>
            <Select
              className="event-groups__select"
              value={source}
              options={[
                { value: "published", label: t`공개된 조` },
                { value: "draft", label: t`작업 중인 조` },
              ]}
              onChange={(value) => {
                setSource(value as "published" | "draft");
                setGroupId("");
              }}
            />
          </label>
        ) : null}
        <label className="event-groups__field">
          <span className="event-groups__field-label">{t`조`}</span>
          <Select
            className="event-groups__select"
            value={group ? groupId : ""}
            options={[
              { value: "", label: t`조 고르기` },
              ...groups.map((item) => ({ value: item.groupId, label: `${item.name} (${groupMembers(board.participants, item.groupId, source).length}명)` })),
            ]}
            onChange={setGroupId}
          />
        </label>
        <label className="event-groups__field">
          <span className="event-groups__field-label">방</span>
          <Select
            className="event-groups__select"
            value={room ? roomId : ""}
            options={[{ value: "", label: "방 고르기" }, ...board.rooms.map((item) => ({ value: item.roomId, label: roomOptionLabel(item) }))]}
            onChange={setRoomId}
          />
        </label>
        <Button
          type="button"
          variant="primary"
          size={40}
          disabled={busy || !group || !room || moving === 0}
          onClick={() => group && room && onSend(room.roomId, members.map((person) => person.participantId), `${group.name} ${moving}명`)}
        >
          {group && room ? `${group.name} ${moving}명 넣기` : "넣기"}
        </Button>
      </div>
      {group && skipped > 0 ? <p className="event-rooms__not-lodging-note">숙박하지 않는 {skipped}명은 빼고 넣어요.</p> : null}
      {group && room && room.capacity !== null && room.memberCount + moving > room.capacity ? (
        <p className="event-rooms__not-lodging-note">{sentenceLines(`정원 ${room.capacity}명을 넘지만 넣을 수는 있어요.`)}</p>
      ) : null}
    </section>
  );
}
