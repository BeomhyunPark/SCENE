import { useState } from "react";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { withJosa } from "./josa";
import "./AssignmentReset.css";
import { useSay } from "./eventWordsContext";

export type ResetChoice = { scope: "PEOPLE" | "ALL"; keepLeaders: boolean };

const WORDS = {
  group: { title: "편성을 초기화할까요?", unit: `조`, published: "공개한 편성" },
  room: { title: "배정을 초기화할까요?", unit: "방", published: "공개한 숙소" },
} as const;

/**
 * "편성 초기화"·"배정 초기화": the operator empties the working copy in one go before running 자동 편성/배정 again
 * or starting over. One line says what empties, then the scope, then the confirm. `leaders` is set on 조 편성 only:
 * the leaders and deputies can stay in their groups when only people are taken out.
 */
export function AssignmentResetDialog({
  kind,
  assigned,
  containers,
  leaders,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "group" | "room";
  /** People now in a group or room. */
  assigned: number;
  /** Groups or rooms. */
  containers: number;
  /** Leaders and deputies now in a group (조 편성 only, DEC-112). */
  leaders?: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (choice: ResetChoice) => void;
}) {
  const t = useSay();
  const words = { ...WORDS[kind], unit: t(WORDS[kind].unit) };
  const [scope, setScope] = useState<ResetChoice["scope"]>("PEOPLE");
  const [keepLeaders, setKeepLeaders] = useState(true);
  const leaderOption = leaders !== undefined && scope === "PEOPLE";
  const keep = leaderOption && keepLeaders;
  const people = Math.max(0, assigned - (keep ? (leaders ?? 0) : 0));
  const summary =
    scope === "ALL"
      ? people > 0
        ? `${count(people)}명을 미배정으로 돌리고 ${words.unit} ${count(containers)}개를 지워요.`
        : `${words.unit} ${count(containers)}개를 지워요.`
      : people > 0
        ? `${count(people)}명을 미배정으로 돌려요.`
        : "뺄 사람이 없어요.";
  return (
    <ConfirmDialog
      title={words.title}
      onClose={onCancel}
      dismiss="취소"
      dismissDisabled={busy}
      actions={
        <DialogAction variant="danger" loading={busy} onClick={() => onConfirm({ scope, keepLeaders: keep })}>
          초기화
        </DialogAction>
      }
    >
      <p className="assignment-reset__summary">
        {summary} {withJosa(words.published, "은/는")} 다시 공개하기 전까지 그대로 보여요.
      </p>
      <div className="assignment-reset__options" role="radiogroup" aria-label="초기화 범위">
        <label className="assignment-reset__option">
          <input type="radio" name="assignment-reset-scope" checked={scope === "PEOPLE"} onChange={() => setScope("PEOPLE")} />
          사람만 빼기
        </label>
        <label className="assignment-reset__option">
          <input type="radio" name="assignment-reset-scope" checked={scope === "ALL"} onChange={() => setScope("ALL")} />
          {words.unit}까지 삭제
        </label>
      </div>
      {leaderOption ? (
        <label className="assignment-reset__option assignment-reset__keep">
          <input type="checkbox" checked={keepLeaders} onChange={(change) => setKeepLeaders(change.target.checked)} />
          {t`조장·부조장은 남기기`}
        </label>
      ) : null}
    </ConfirmDialog>
  );
}

function count(value: number): string {
  return value.toLocaleString("ko-KR");
}
