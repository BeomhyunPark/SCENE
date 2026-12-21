import type { Group } from "../api/groups";
import { Button } from "./Button";
import { groupName } from "./groupBoardView";
import { withJosa } from "./josa";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/** One row of the "아무것도 저장하지 않았어요" report after a 409 CONCURRENT_MODIFICATION. */
export type ConflictReport = {
  toGroupId: string | null;
  toName: string;
  items: { participantId: string; label: string; seenName: string; currentGroupId: string | null }[];
};

export function ConflictPanel({
  report,
  groups,
  busy,
  editable,
  onRetry,
  onClose,
}: {
  report: ConflictReport;
  groups: Group[];
  busy: boolean;
  editable: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const t = useSay();
  return (
    <div className="event-groups__conflict" role="alert">
      <p className="event-groups__conflict-title">
        {sentenceLines("다른 운영자가 먼저 바꾼 사람이 있어 아무것도 저장하지 않았어요. 최신 편성판을 다시 불러왔어요.")}
      </p>
      <ul className="event-groups__conflict-list" aria-label="먼저 바뀐 사람">
        {report.items.map((item) => (
          <li key={item.participantId}>
            <strong>{item.label}</strong> {t`— 내가 본 조`} {item.seenName} → 지금 {groupName(groups, item.currentGroupId)}
          </li>
        ))}
      </ul>
      <p className="event-groups__muted">
        {report.toGroupId === null ? "미배정으로 빼기" : `${withJosa(report.toName, "으로/로")} 보내기`}를 최신 상태로 다시 하려면 아래를 눌러 주세요.
      </p>
      <div className="event-groups__conflict-actions">
        {editable ? (
          <Button type="button" variant="primary" size={40} disabled={busy} onClick={onRetry}>
            최신 상태로 다시 보내기
          </Button>
        ) : null}
        <Button type="button" variant="tertiary" size={40} onClick={onClose}>
          닫기
        </Button>
      </div>
    </div>
  );
}
