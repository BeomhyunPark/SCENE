import type { Group, GroupBoard } from "../api/groups";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { isDefaultGroupNameIn } from "./groupBoardView";
import { withJosa } from "./josa";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/** 조 지우기 확인: 조원이 미배정이 되는지, 뒤의 "N조" 번호가 당겨지는지 알려 준다. */
export function GroupDeleteDialog({
  deleting,
  board,
  busy,
  onClose,
  onDelete,
}: {
  deleting: Group;
  board: GroupBoard;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  const t = useSay();
  const people = board.participants;
  return (
    <ConfirmDialog
      title={`${withJosa(deleting.name, "을/를")} 지울까요?`}
      onClose={onClose}
      dismiss="취소"
      actions={
        <>
          <DialogAction variant="danger" loading={busy} onClick={onDelete}>
            지우기
          </DialogAction>
        </>
      }
    >
      <p>
        {(() => {
          const count = people.filter((person) => person.groupId === deleting.groupId).length;
          const at = board.groups.findIndex((group) => group.groupId === deleting.groupId);
          // Later "N조" groups move up a number (#1098); groups with their own names keep them.
          const pulled = board.groups.slice(at + 1).some((group) => isDefaultGroupNameIn(group.name, t`조`));
          return sentenceLines(
            [
              count > 0 ? t`조원 ${count}명을 미배정으로 돌리고 조장·부조장 지정도 해제해요.` : t`조원이 없는 조예요.`,
              pulled ? t`뒤에 있는 조는 번호를 하나씩 앞당겨요.` : "",
              "이미 공개한 편성은 다시 공개하기 전까지 그대로 보여요.",
            ]
              .filter(Boolean)
              .join(" "),
          );
        })()}
      </p>
    </ConfirmDialog>
  );
}
