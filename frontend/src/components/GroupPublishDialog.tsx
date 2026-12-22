import type { GroupBoard } from "../api/groups";
import { count } from "./boardText";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/** The publish confirmation (#302). `unassigned` is set after 409 CONFIRMATION_REQUIRED; `stale` after a version conflict. */
export type Publishing = { unassigned: number | null; stale: boolean };

/** Figma 1325:5581 shape: title, one line of context, a tinted box of what changes, 취소 · primary. */
export function PublishDialog({
  board,
  state,
  busy,
  onCancel,
  onConfirm,
}: {
  board: GroupBoard;
  state: Publishing;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useSay();
  const publication = board.publication;
  const first = publication.lastPublishedAt === null;
  const unchanged = !first && !publication.hasUnpublishedChanges;
  const unassigned = state.unassigned ?? publication.unassignedCount;
  return (
    <ConfirmDialog
      title={state.unassigned !== null ? `미배정 ${count(unassigned)}명을 두고 공개할까요?` : t`참가자에게 조 편성을 공개할까요?`}
      onClose={onCancel}
      dismiss="취소"
      actions={
        <>
          <DialogAction variant="primary" loading={busy} onClick={onConfirm}>
            {state.unassigned !== null ? "미배정 두고 공개" : "공개"}
          </DialogAction>
        </>
      }
    >
      {state.stale ? (
        <p className="event-groups__publish-stale" role="alert">
          {sentenceLines("그사이 편성판이 바뀌어 공개하지 않았어요. 최신 편성판을 불러왔으니 아래 내용을 다시 확인해 주세요.")}
        </p>
      ) : null}
      {state.unassigned !== null ? (
        <p>
          {sentenceLines(
            t`아직 조가 없는 참가자 ${count(unassigned)}명은 내 조 화면에서 “아직 조가 정해지지 않았어요”로 보여요. 나중에 배정하고 다시 공개할 수 있어요.`,
          )}
        </p>
      ) : (
        <p>
          {sentenceLines(
            t`참가자는 조 이름과 조장 이름을 볼 수 있어요. “조원 명단 공개”를 켜면 같은 조 사람도 보여요. 조장은 조원의 도착 여부, 신청 답, 연락처를 볼 수 있어요.`,
          )}
        </p>
      )}
      <div className="event-groups__publish-box">
        <p className="event-groups__publish-box-title">{first ? "처음 공개" : unchanged ? "바뀐 내용 없음" : "이번에 바뀌는 내용"}</p>
        <ul className="event-groups__publish-list" aria-label="공개되는 내용">
          <li>{t`조가 바뀌는 사람`} {count(publication.changedParticipantCount)}명</li>
          <li>{t`바뀐 조`} {count(publication.groupChanges)}개</li>
          <li>미배정 {count(unassigned)}명</li>
        </ul>
        {unchanged ? <p className="event-groups__publish-box-note">{t`지금 참가자에게 보이는 조 편성과 같아요.`}</p> : null}
      </div>
    </ConfirmDialog>
  );
}
