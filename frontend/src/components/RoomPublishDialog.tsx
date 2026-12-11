import type { RoomBoard } from "../api/rooms";
import { count } from "./boardText";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { participantLabel } from "./participantLabel";
import { sentenceLines } from "./sentenceLines";

export type Publishing = { unassigned: number | null; notLodging: number | null; stale: boolean; notify: boolean };

export function PublishDialog({
  board,
  state,
  busy,
  onNotify,
  onCancel,
  onConfirm,
}: {
  board: RoomBoard;
  state: Publishing;
  busy: boolean;
  onNotify: (notify: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const publication = board.publication;
  const first = publication.lastPublishedAt === null;
  const unchanged = !first && !publication.hasUnpublishedChanges;
  const unassigned = state.unassigned ?? publication.unassignedCount;
  const notLodging = state.notLodging ?? publication.notLodgingAssignedCount;
  const asking = state.unassigned !== null || state.notLodging !== null;
  const warned = board.rooms.filter((room) => room.warnings.length > 0).length;
  const notLodgingPeople = board.participants.filter((person) => person.lodging === "NOT_LODGING" && person.roomId !== null);
  const title = asking
    ? [state.unassigned !== null ? `미배정 ${count(unassigned)}명` : null, state.notLodging !== null ? `방에 남은 숙박 안 함 ${count(notLodging)}명` : null]
        .filter(Boolean)
        .join(", ") + "을 두고 공개할까요?"
    : "참가자에게 숙소를 공개할까요?";
  return (
    <ConfirmDialog
      title={title}
      onClose={onCancel}
      scroll
      dismiss="취소"
      actions={
        <>
          <DialogAction variant="primary" loading={busy} onClick={onConfirm}>
            {asking ? "확인하고 공개" : "공개"}
          </DialogAction>
        </>
      }
    >
      {state.stale ? (
        <p className="event-groups__publish-stale" role="alert">
          {sentenceLines("그사이 배정판이 바뀌어 공개하지 않았어요. 최신 배정판을 불러왔으니 아래 내용을 다시 확인해 주세요.")}
        </p>
      ) : null}
      {state.unassigned !== null ? (
        <p>아직 방이 없는 숙박 참가자 {count(unassigned)}명은 숙소 화면에서 &ldquo;아직 방이 정해지지 않았어요&rdquo;로 보여요.</p>
      ) : null}
      {state.notLodging !== null ? (
        <p>
          {sentenceLines(
            `방에 넣은 뒤 숙박을 뺀 ${count(notLodging)}명(${notLodgingPeople.map(participantLabel).join(", ")})이 방에 남아 있어요. 공개하면 그 방 명단에 다른 사람과 똑같이 보여요. 빼려면 취소하고 미배정으로 빼 주세요.`,
          )}
        </p>
      ) : null}
      {!asking ? <p>{sentenceLines("참가자는 자기 방 이름과 위치 메모를 볼 수 있어요. 공개 범위에 따라 같은 방 사람이나 전체 방 배정표도 보여요. 연락처는 보이지 않아요.")}</p> : null}
      <div className="event-groups__publish-box">
        <p className="event-groups__publish-box-title">{first ? "처음 공개" : unchanged ? "바뀐 내용 없음" : "이번에 바뀌는 내용"}</p>
        <ul className="event-groups__publish-list" aria-label="공개되는 내용">
          <li>방이 바뀌는 사람 {count(publication.changedParticipantCount)}명</li>
          <li>바뀐 방 {count(publication.roomChanges)}개</li>
          <li>미배정 {count(unassigned)}명</li>
          {notLodging > 0 ? <li>방에 남은 숙박 안 함 {count(notLodging)}명</li> : null}
          {warned > 0 ? <li>정원·성별 경고가 있는 방 {count(warned)}개 (공개는 막지 않아요)</li> : null}
        </ul>
        {unchanged ? <p className="event-groups__publish-box-note">지금 참가자에게 보이는 숙소 배정과 같아요.</p> : null}
      </div>
      <label className="event-rooms__notify">
        <input type="checkbox" checked={state.notify} onChange={(change) => onNotify(change.target.checked)} />
        {first ? "방이 정해진 참가자에게 알림 보내기" : "방이 바뀐 참가자에게 알림 보내기"}
      </label>
    </ConfirmDialog>
  );
}
