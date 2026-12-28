import { useCallback, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { showsUnpublished } from "./boardPublication";
import { withJosa } from "./josa";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import {
  assignRooms,
  getRoomBoard,
  type Room,
  type RoomBoard,
  type RoomFields,
  type RoomParticipant,
} from "../api/rooms";
import { getMe } from "../api/session";
import { PlusIcon, ShuffleIcon } from "./Icon";
import { LeadingIconButton } from "./IconButton";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";
import { Select } from "./Select";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { AssignmentResetDialog } from "./AssignmentReset";
import { EventScreen } from "./EventScreen";
import { eventContext } from "./eventFormat";
import { SlotLegend } from "./GroupAttendance";
import type { DropTarget } from "./groupDrop";
import { OperatorShell } from "./OperatorShell";
import { participantLabel } from "./participantLabel";
import {
  EMPTY_ROOM_FILTERS,
  filterOptions,
  hasAnswerFilter,
  matchesAnswers,
  matchesFilters,
  membersOfRoom,
  roomName,
  roomGenderOptions,
  roomOption,
  type RoomAssignmentFilter,
  type RoomFilters,
} from "./roomBoardView";
import { seatsLeft } from "./rideBoardView";
import { useBoardDrag, useStableHandler, type DragOver } from "./useBoardDrag";
import { RoomCard } from "./RoomCard";
import { AddRooms } from "./RoomForm";
import { Filters, PoolCard } from "./RoomPool";
import { GroupBatch } from "./RoomGroupBatch";
import { PublishDialog } from "./RoomPublishDialog";
import { ReviewPanel } from "./RoomReviewPanel";
import { RosterScope } from "./RoomRosterScope";
import { useRoomWrites, WORDS } from "./useRoomWrites";
import "./EventGroups.css";
import "./EventRooms.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { PageHead } from "./BoardParts";
import { blockedReason, count, poolTitle, publicationHint } from "./boardText";
import { useSay } from "./eventWordsContext";

/**
 * 숙소 (G3 #458, DEC-085, api.md "숙소"). Same working-copy screen as 조 편성 and built from its parts (filters,
 * pick-then-send bar, pointer drag `useBoardDrag`, 참석 막대, confirm dialogs): room cards with 정원·성별 구분·위치 메모 and
 * the server's warnings, the 미배정 list below, and 공개 on the primary button. People move by drag and drop (onto a
 * room card, or onto the list to unassign) or by picking names and sending them; 조 단위 일괄 배정 builds one
 * request from a group's members. Nobody who does not sleep over can go in a room (the screen leaves them out and
 * says so; the server refuses with NOT_LODGING). "다시 볼 것" (A11 #461) lists people whose 숙박·참석·성별 changed since
 * they were placed; 확인 keeps the room and clears the mark. Capacity and gender never block; publishing asks again
 * only for 미배정 and for people left in a room who no longer sleep over. Copy is a draft.
 */
export function EventRooms() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <RoomsBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function RoomsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const board = useQuery({
    queryKey: queryKeys.roomBoard(eventId),
    queryFn: ({ signal }) => getRoomBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const effective = permissions.data?.effective ?? [];
  const context = eventContext(event);

  return (
    <OperatorShell
      title="숙소"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
    >
      <div className="event-groups event-rooms">
        {board.data ? (
          <Board
            eventId={eventId}
            context={context}
            board={board.data}
            fetching={board.isFetching}
            mayWrite={effective.includes("ROOM_WRITE")}
            maySetScope={effective.includes("EVENT_UPDATE")}
            permissionsPending={permissions.isPending && Boolean(me.data?.userId)}
          />
        ) : (
          <>
            <PageHead label="숙소 현황" context={context} chip={null} primary={null} />
            {isApiError(board.error) && board.error.status === 403 ? (
              <p className="event-groups__blocked" role="note">
                {sentenceLines("숙소 배정판을 볼 권한이 없어요. 행사 Owner에게 숙소 권한을 요청해 주세요.")}
              </p>
            ) : board.isError ? (
              <div className="event-groups__inline-error">
                <p>숙소 배정판을 불러오지 못했어요.</p>
                <RetryButton onClick={() => reloadQuery(board)}>
                  다시 시도
                </RetryButton>
              </div>
            ) : (
              <p className="event-groups__muted">숙소 배정판을 불러오는 중이에요.</p>
            )}
          </>
        )}
      </div>
    </OperatorShell>
  );
}

function Board({
  eventId,
  context,
  board,
  fetching,
  mayWrite,
  maySetScope,
  permissionsPending,
}: {
  eventId: string;
  context: string;
  board: RoomBoard;
  fetching: boolean;
  mayWrite: boolean;
  maySetScope: boolean;
  permissionsPending: boolean;
}) {
  const t = useSay();
  const [filters, setFilters] = useState<RoomFilters>(EMPTY_ROOM_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState("");
  const [adding, setAdding] = useState(false);
  const {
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
  } = useRoomWrites({ eventId, board, setSelected });

  const blocked = blockedReason(WORDS, board.eventStatus, mayWrite, permissionsPending);
  const editable = !blocked && mayWrite;
  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const chosen = [...selected].filter((id) => byId.has(id));
  const options = useMemo(() => filterOptions(board, t), [board, t]);
  const genderOptions = useMemo(() => roomGenderOptions(board), [board]);
  const pool = people.filter((person) => matchesFilters(person, filters));
  // 숙박 안 함 people who are not in a room cannot be put anywhere, so "모두 고르기" leaves them out.
  const pickable = pool.filter((person) => !(person.lodging === "NOT_LODGING" && person.roomId === null));
  const dimming = hasAnswerFilter(filters);
  const dim = useCallback((person: RoomParticipant) => dimming && !matchesAnswers(person, filters), [dimming, filters]);
  const membersByRoom = useMembersByRoom(people, board.rooms);
  const reviews = people.filter((person) => person.review !== null);
  const notLodging = people.filter((person) => person.lodging === "NOT_LODGING");
  const assigned = board.publication.assignedCount;
  const assignedNow = people.filter((person) => person.roomId !== null).length;

  function toggle(participantId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(participantId)) next.delete(participantId);
      else next.add(participantId);
      return next;
    });
  }

  function selectAll(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function dropPeople(ids: string[], drop: DropTarget) {
    if (!editable || busy) return;
    move(drop.kind === "pool" ? null : drop.groupId, ids, ids.length === 1 && byId.has(ids[0]) ? participantLabel(byId.get(ids[0])!) : undefined);
  }

  const { drag, start, ghostRef } = useBoardDrag({ onDropPeople: dropPeople, onDropGroup: () => {}, onPage: () => {} });
  const over = drag?.over ?? null;

  // 카드와 줄은 memo다(#1169). 넘기는 콜백은 한 번만 만들고, 부를 때 지금 값을 읽는다.
  const startPerson = useStableHandler((event: ReactPointerEvent<HTMLElement>, person: RoomParticipant, fromGrip: boolean) => {
    if (!editable || busy || person.lodging === "NOT_LODGING" && person.roomId === null) return;
    const ids = selected.has(person.participantId) ? chosen : [person.participantId];
    const label = ids.length === 1 ? participantLabel(person) : `${participantLabel(person)} 외 ${ids.length - 1}명`;
    start(event, { kind: "people", ids, label }, fromGrip);
  });
  const onToggle = useStableHandler(toggle);
  const onSend = useStableHandler((room: Room) => move(room.roomId, chosen));
  const onEdit = useStableHandler((room: Room) => setEditing(room));
  const onEditCancel = useStableHandler(() => setEditing(null));
  const onSave = useStableHandler((room: Room, fields: RoomFields) => saveRoom(editing?.roomId === room.roomId ? editing : room, fields));
  const onShift = useStableHandler((room: Room, by: -1 | 1) => shift(room, by));
  const onDelete = useStableHandler((room: Room) => setDeleting(room));
  const peopleDrag = drag?.item.kind === "people";
  const movingIds = drag?.item.kind === "people" ? drag.item.ids : null;

  /** How many of `ids` a move into the room would add: not those already there or not sleeping over. */
  const arriving = (ids: string[], roomId: string) => ids.filter((id) => byId.get(id)?.roomId !== roomId && byId.get(id)?.lodging !== "NOT_LODGING").length;

  const hint = publicationHint(board);
  const targetId = target && board.rooms.some((room) => room.roomId === target) ? target : "";

  return (
    <>
      <PageHead
        label="숙소 현황"
        context={context}
        chip={
          <p className="event-groups__chip" aria-live="polite">
            배정 {count(assigned)} · 미배정 {count(board.publication.unassignedCount)}
            {notLodging.length > 0 ? ` · 숙박 안 함 ${count(notLodging.length)}` : ""}
          </p>
        }
        primary={
          <Button
            type="button"
            variant="primary"
            size={40}
            disabled={!editable || busy}
            aria-describedby={blocked ? "rooms-blocked" : undefined}
            onClick={() => {
              setNotice(null);
              setPublishing({ unassigned: null, notLodging: null, stale: false, notify: true });
            }}
          >
            참가자에게 공개
          </Button>
        }
      />
      {/* 저장·공개 안내는 한 문장만(#496): 공개 안 한 변경이 있으면 그 문장, 없으면 마지막 공개(D04 v2 머리와 같은 정보). */}
      {hint || fetching ? (
        <p className={`event-groups__hint${showsUnpublished(board.eventStatus, board.publication) ? " event-groups__hint--unpublished" : ""}`}>
          {hint}
          {fetching ? <span className="event-groups__fetching"> 최신 상태를 확인하는 중…</span> : null}
        </p>
      ) : null}

      {blocked ? (
        <p className="event-groups__blocked" id="rooms-blocked" role="note">
          {sentenceLines(blocked)}
        </p>
      ) : null}

      <div className="event-groups__notice-slot" aria-live="polite">
        {notice ? (
          <p className={`event-groups__notice event-groups__notice--${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
            {sentenceLines(notice.text)}
          </p>
        ) : null}
      </div>

      {reviews.length > 0 ? (
        <ReviewPanel
          board={board}
          reviews={reviews}
          editable={editable}
          busy={busy}
          onConfirm={confirmReview}
          onTakeOut={(person) => move(null, [person.participantId], participantLabel(person))}
        />
      ) : null}

      <section className="event-groups__board" aria-labelledby="rooms-board-title">
        <div className="event-groups__board-head">
          <h2 id="rooms-board-title" className="event-groups__range">
            {board.rooms.length === 0 ? "아직 방이 없어요" : `방 ${board.rooms.length}개 · 정원 ${count(totalCapacity(board.rooms))}명`}
          </h2>
          <div className="event-groups__board-tools">
            {editable && (assignedNow > 0 || board.rooms.length > 0) ? (
              // 위험 동작이라 빨간 글자로 조용히 둔다(docs/design/danger-and-dialog-buttons.md).
              <Button type="button" variant="danger-text" size={32} disabled={busy} onClick={() => setResetting(true)}>
                배정 초기화
              </Button>
            ) : null}
            {/* 도구 묶음 (#957): 참가 현황 툴바와 같은 모양. 위험 동작인 배정 초기화는 묶음 밖에 둔다. */}
            {editable ? (
              <ButtonGroup label="방 도구">
                {board.rooms.length > 0 ? (
                  <LeadingIconButton icon={<ShuffleIcon />} disabled={busy || board.publication.unassignedCount === 0} onClick={autoAssign}>
                    자동 배정
                  </LeadingIconButton>
                ) : null}
                <LeadingIconButton icon={<PlusIcon />} aria-label="방 추가" disabled={busy} aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
                  방 추가
                </LeadingIconButton>
              </ButtonGroup>
            ) : null}
          </div>
        </div>
        {editable && adding ? (
          <AddRooms
            rooms={board.rooms}
            genderOptions={genderOptions}
            busy={busy}
            onCreate={(fields) => saveRoom(null, fields)}
            onCreateMany={createMany}
            onClose={() => setAdding(false)}
          />
        ) : null}
        {board.rooms.length > 0 ? <SlotLegend slots={board.slots} /> : null}
        {board.rooms.length === 0 ? (
          // 놓을 곳이 없는 빈 점선 박스와, 위 제목 "아직 방이 없어요"의 되풀이를 걷었다(#483). 할 일 한 줄만 남긴다.
          editable ? <p className="event-groups__muted">+ 방 추가로 방을 만들어 주세요.</p> : null
        ) : (
          <ol className="event-rooms__grid">
            {board.rooms.map((room, index) => (
              <li key={room.roomId}>
                <RoomCard
                  room={room}
                  slots={board.slots}
                  members={membersByRoom.get(room.roomId)!}
                  genderOptions={genderOptions}
                  first={index === 0}
                  last={index === board.rooms.length - 1}
                  editable={editable}
                  busy={busy}
                  editing={editing?.roomId === room.roomId ? editing : null}
                  selected={selected}
                  chosenCount={chosen.filter((id) => byId.get(id)?.roomId !== room.roomId).length}
                  dim={dim}
                  dragging={peopleDrag}
                  over={over?.kind === "group" && over.groupId === room.roomId}
                  sendShort={arriving(chosen, room.roomId) > seatsLeft(room)}
                  dragShort={movingIds !== null && arriving(movingIds, room.roomId) > seatsLeft(room)}
                  onToggle={onToggle}
                  onSend={onSend}
                  onEdit={onEdit}
                  onEditCancel={onEditCancel}
                  onSave={onSave}
                  onShift={onShift}
                  onDelete={onDelete}
                  onStartPerson={startPerson}
                />
              </li>
            ))}
          </ol>
        )}
        {board.rooms.length > 0 ? (
          <p className="event-groups__legend">이름 앞 점: 남 파랑, 여 분홍 · ⚑ = 다시 볼 것 · 정원·성별 경고는 방 위에 보여요</p>
        ) : null}
      </section>

      {editable && board.groups.length > 0 && board.rooms.length > 0 ? (
        <GroupBatch eventId={eventId} board={board} busy={busy} onSend={(roomId, ids, label) => move(roomId, ids, label)} />
      ) : null}

      <section
        className={`event-groups__pool${drag?.item.kind === "people" ? " event-groups__pool--target" : ""}${over?.kind === "pool" ? " event-groups__pool--over" : ""}`}
        aria-labelledby="rooms-pool-title"
        data-drop="pool"
      >
        <div className="event-groups__pool-head">
          <h2 id="rooms-pool-title" className="event-groups__pool-title">
            {roomPoolTitle(filters.assignment)} <span className="event-groups__pool-count">{count(pool.length)}명</span>
          </h2>
          {editable ? (
            <span className="event-groups__pool-hint">
              {drag?.item.kind === "people" ? "여기에 놓으면 미배정으로 빠져요" : "방으로 끌어 놓거나, 이름을 골라 방으로 보내요"}
            </span>
          ) : null}
          {editable && pickable.length > 0 ? (
            <label className="event-groups__check-all">
              <input
                type="checkbox"
                checked={pickable.length > 0 && pickable.every((person) => selected.has(person.participantId))}
                onChange={(change) => selectAll(pickable.map((person) => person.participantId), change.target.checked)}
              />
              전체 선택
            </label>
          ) : null}
        </div>
        <Filters filters={filters} options={options} onChange={setFilters} />
        {notLodging.some((person) => person.roomId === null) && filters.lodging !== "NOT_LODGING" ? (
          <p className="event-rooms__not-lodging-note">
            {sentenceLines(t`숙박하지 않는 ${notLodging.filter((person) => person.roomId === null).length}명(집회만·통근·당일)은 방에 넣지 않아요. 미배정 수에도 들지 않아요.`)}{" "}
            <button type="button" className="event-rooms__link scene-press scene-press--text" onClick={() => setFilters({ ...filters, lodging: "NOT_LODGING", assignment: "all" })}>
              명단 보기
            </button>
          </p>
        ) : null}
        {pool.length === 0 ? (
          <p className="event-groups__muted">{poolEmpty(filters, people.length)}</p>
        ) : (
          <ul className="event-groups__people" aria-label={roomPoolTitle(filters.assignment)}>
            {pool.map((person) => (
              <li key={person.participantId}>
                <PoolCard
                  person={person}
                  slots={board.slots}
                  rooms={board.rooms}
                  genderOptions={genderOptions}
                  showRoom={filters.assignment !== "unassigned"}
                  selectable={editable}
                  checked={selected.has(person.participantId)}
                  dragging={movingIds !== null && movingIds.includes(person.participantId)}
                  onToggle={onToggle}
                  onStart={startPerson}
                />
              </li>
            ))}
          </ul>
        )}
        {board.withdrawn.length > 0 ? (
          <div className="event-groups__withdrawn">
            <h3 className="event-groups__subtitle">신청 취소 · 방에 남은 {board.withdrawn.length}명</h3>
            <p className="event-groups__muted">{sentenceLines("신청을 취소해 방 인원에서 빠진 사람이에요. 다른 방으로는 옮길 수 없어요.")}</p>
            <ul className="event-groups__withdrawn-list" aria-label="신청 취소">
              {board.withdrawn.map((person) => (
                <li key={person.participantId} className="event-groups__withdrawn-row">
                  <span>
                    {person.name}
                    <span className="event-groups__meta"> · {roomName(board.rooms, person.roomId)}</span>
                  </span>
                  {editable && person.roomId !== null ? (
                    <Button
                      type="button"
                      variant="tertiary"
                      size={32}
                      disabled={busy}
                      aria-label={`${person.name} 미배정으로 빼기`}
                      onClick={() =>
                        void write(
                          async () => {
                            await assignRooms(eventId, [{ participantId: person.participantId, fromRoomId: person.roomId, toRoomId: null }]);
                            return `${withJosa(person.name, "을/를")} 방에서 뺐어요.`;
                          },
                          () => "빼지 못했어요.",
                        )
                      }
                    >
                      미배정으로 빼기
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <RosterScope eventId={eventId} maySet={maySetScope && board.eventStatus !== "ENDED" && board.eventStatus !== "ARCHIVED"} status={board.eventStatus} published={board.publication.lastPublishedAt !== null} />

      {editable && chosen.length > 0 ? (
        <div className="event-groups__bar" role="region" aria-label="고른 사람 옮기기">
          <p className="event-groups__bar-count">{chosen.length}명 골랐어요</p>
          <label className="event-groups__visually-hidden" htmlFor="rooms-target">
            보낼 방
          </label>
          <Select
            id="rooms-target"
            className="event-groups__select"
            value={targetId}
            options={[{ value: "", label: "보낼 방 고르기" }, ...board.rooms.map(roomOption)]}
            onChange={setTarget}
          />
          <Button type="button" variant="primary" size={40} disabled={busy || !targetId} onClick={() => move(targetId, chosen)}>
            보내기
          </Button>
          <Button
            type="button"
            variant="secondary"
            size={40}
            disabled={busy || chosen.every((id) => byId.get(id)?.roomId === null)}
            onClick={() => move(null, chosen)}
          >
            미배정으로 빼기
          </Button>
          <Button type="button" variant="tertiary" size={40} onClick={() => setSelected(new Set())}>
            선택 해제
          </Button>
        </div>
      ) : null}

      <p className="event-groups__visually-hidden" aria-live="assertive">
        {drag ? dragText(drag.item.label, over, board) : ""}
      </p>
      {drag ? (
        <div className="event-groups__ghost" ref={ghostRef} aria-hidden="true">
          {drag.item.label}
        </div>
      ) : null}

      {publishing ? (
        <PublishDialog
          board={board}
          state={publishing}
          busy={busy}
          onNotify={(notify) => setPublishing({ ...publishing, notify })}
          onCancel={() => setPublishing(null)}
          onConfirm={() => publish(publishing)}
        />
      ) : null}

      {resetting ? (
        <AssignmentResetDialog
          kind="room"
          assigned={assignedNow}
          containers={board.rooms.length}
          busy={busy}
          onCancel={() => setResetting(false)}
          onConfirm={(choice) => void reset(choice)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`${withJosa(deleting.name, "을/를")} 지울까요?`}
          onClose={() => setDeleting(null)}
          dismiss="취소"
          actions={
            <>
              <DialogAction variant="danger" loading={busy} onClick={() => remove(deleting)}>
                지우기
              </DialogAction>
            </>
          }
        >
          <p>
            {deleting.memberCount > 0 ? `방에 있는 ${deleting.memberCount}명은 미배정으로 돌려요.` : "아무도 없는 방이에요."} 이미 공개한 숙소는 다시 공개하기
            전까지 그대로 보여요.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/**
 * 방마다 사람. 판을 다시 읽어도 사람이 그대로인 방은 앞의 배열을 그대로 돌려줘, 사람을 옮긴 뒤에는 바뀐 방의 카드만 다시
 * 그려진다(#1169). 앞 렌더의 값은 state에 두고 입력이 바뀐 렌더에서 고쳐 쓴다.
 */
function useMembersByRoom(people: RoomParticipant[], rooms: Room[]): Map<string, RoomParticipant[]> {
  const [cache, setCache] = useState(() => ({ people, rooms, members: membersByRoom(people, rooms, null) }));
  if (cache.people === people && cache.rooms === rooms) return cache.members;
  const next = { people, rooms, members: membersByRoom(people, rooms, cache.members) };
  setCache(next);
  return next.members;
}

function membersByRoom(people: RoomParticipant[], rooms: Room[], previous: Map<string, RoomParticipant[]> | null) {
  const next = new Map<string, RoomParticipant[]>();
  for (const room of rooms) {
    const members = membersOfRoom(people, room.roomId);
    const before = previous?.get(room.roomId);
    const same = before !== undefined && before.length === members.length && before.every((person, index) => person === members[index]);
    next.set(room.roomId, same ? before : members);
  }
  return next;
}

function totalCapacity(rooms: Room[]): number {
  return rooms.reduce((sum, room) => sum + (room.capacity ?? 0), 0);
}

function dragText(label: string, over: DragOver, board: RoomBoard): string {
  const what = `${withJosa(label, "을/를")} 옮기는 중`;
  if (!over) return `${what}. 방 위에서 손을 떼세요. Esc를 누르면 취소돼요.`;
  if (over.kind === "pool") return `${what}. 여기에 놓으면 미배정이 돼요.`;
  if (over.kind === "group") return `${what}. ${roomName(board.rooms, over.groupId)}에 넣어요.`;
  return what;
}

function roomPoolTitle(assignment: RoomAssignmentFilter): string {
  return assignment === "review" ? "다시 볼 참가자" : poolTitle(assignment);
}

function poolEmpty(filters: RoomFilters, total: number): string {
  if (total === 0) return "아직 신청한 참가자가 없어요.";
  if (filters.assignment === "unassigned" && !hasAnswerFilter(filters)) return "숙박하는 사람을 모두 방에 넣었어요.";
  return "조건에 맞는 참가자가 없어요.";
}

