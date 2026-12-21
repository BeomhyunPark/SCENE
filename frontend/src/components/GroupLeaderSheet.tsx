import { useState } from "react";
import { isApiError } from "../api/errors";
import { sentenceLines } from "./sentenceLines";
import {
  GROUPS_MAX,
  appointLeaders,
  problemParticipantIds,
  problemReason,
  setGroupLeaders,
  type BoardParticipant,
  type Group,
  type GroupBoard,
} from "../api/groups";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { Button } from "./Button";
import { Select } from "./Select";
import { participantLabel } from "./participantLabel";
import { STAFF_WORD } from "./GroupPerson";
import { membersOf } from "./groupBoardView";
import "./GroupLeaderSheet.css";
import { useWords } from "./eventWordsContext";
import { josa } from "../api/eventWords";

type Line = { tone: "success" | "error"; text: string };

/**
 * 조장 정하기 (DEC-112): the one place where leaders and deputies are set. Pick people (search, several checks)
 * and 임명: each gets a new "N조" with them as its leader. Below, each group shows its leader with 해제 (the
 * group stays, the seat empties), a member list to fill an empty seat, and an optional 부조장 among its members.
 * Every write sends what this screen saw; the board is read again after each one (`onChanged`).
 */
export function GroupLeaderSheet({
  eventId,
  board,
  onChanged,
  onClose,
}: {
  eventId: string;
  board: GroupBoard;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
}) {
  const w = useWords();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const groupName = new Map(board.groups.map((group) => [group.groupId, group.name]));
  // 교사·스태프 first (#1303): they are who an operator usually appoints.
  const candidates = people.filter((person) => !person.leader).sort((a, b) => Number(b.staff) - Number(a.staff));
  const needle = query.trim();
  const shown = needle ? candidates.filter((person) => participantLabel(person).includes(needle)) : candidates;
  const chosen = [...picked].filter((id) => byId.has(id) && !byId.get(id)!.leader);

  async function run(action: () => Promise<string>, failure: (error: unknown) => string) {
    setBusy(true);
    setLine(null);
    let next: Line;
    try {
      next = { tone: "success", text: await action() };
    } catch (error) {
      next = { tone: "error", text: failure(error) };
    }
    await onChanged();
    setLine(next);
    setBusy(false);
  }

  function toggle(id: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function appoint() {
    const ids = chosen;
    if (ids.length === 0) return;
    void run(
      async () => {
        const result = await appointLeaders(eventId, ids, board.boardVersion);
        setPicked(new Set());
        setQuery("");
        const names = result.groups.map((group) => group.name);
        return names.length === 1 ? `${josa(names[0], "를")} 만들었어요.` : `${names[0]}–${josa(names.at(-1)!, "를")} 만들었어요.`;
      },
      (error) => {
        if (isApiError(error, "CONCURRENT_MODIFICATION")) return "다른 운영자가 편성판을 바꿨어요. 다시 눌러 주세요.";
        if (isApiError(error, "CONFLICT") && problemReason(error) === "GROUPS_MAX") return `${josa(w.group, "는")} ${GROUPS_MAX}개까지예요.`;
        if (isApiError(error, "CONFLICT") && problemReason(error) === "ALREADY_LEADER") {
          return `이미 ${josa(w.leader, "이에요")}: ${names(problemParticipantIds(error))}`;
        }
        if (isApiError(error, "INVALID_STATE_TRANSITION")) return `신청을 취소한 사람이 있어요: ${names(problemParticipantIds(error))}`;
        return "임명하지 못했어요.";
      },
    );
  }

  function save(group: Group, leaderIds: string[], deputyIds: string[] | undefined, done: string) {
    void run(
      async () => {
        await setGroupLeaders(eventId, group.groupId, leaderIds, group.version, deputyIds);
        return done;
      },
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? `다른 운영자가 이 ${josa(w.group, "를")} 먼저 바꿨어요. 다시 골라 주세요.`
          : isApiError(error, "VALIDATION_FAILED") && problemReason(error) === "NOT_ALLOWED_TOGETHER"
            ? `같은 ${w.group} 피하기로 정한 두 사람이에요. 한 ${w.group}의 ${w.leader}·${josa(w.deputy, "로")} 함께 정할 수 없어요.`
          : isApiError(error, "CONFLICT")
            ? `그사이 ${josa(w.member, "이")} 바뀌었어요. 다시 골라 주세요.`
            : "저장하지 못했어요.",
    );
  }

  function names(ids: string[]): string {
    return ids.map((id) => byId.get(id)).filter((person): person is BoardParticipant => Boolean(person)).map(participantLabel).join(", ");
  }

  return (
    <ConfirmDialog
      title={`${w.leader} 정하기`}
      dismiss="닫기"
      onClose={onClose}
      scroll
      actions={
        <DialogAction variant="primary" loading={busy} disabled={chosen.length === 0} onClick={appoint}>
          {chosen.length > 0 ? `${chosen.length}명 임명` : "임명"}
        </DialogAction>
      }
    >
      <div className="leader-sheet">
        <label className="leader-sheet__search">
          <span className="leader-sheet__visually-hidden">이름 검색</span>
          <input
            className="leader-sheet__input"
            type="search"
            value={query}
            placeholder="이름 검색"
            autoComplete="off"
            data-autofocus=""
            onChange={(change) => setQuery(change.target.value)}
          />
        </label>
        <ul className="leader-sheet__people" aria-label={`${w.leader} 후보`}>
          {shown.map((person) => (
            <li key={person.participantId}>
              <label className="leader-sheet__person">
                <input
                  type="checkbox"
                  checked={picked.has(person.participantId)}
                  aria-label={`${participantLabel(person)} 고르기`}
                  disabled={busy}
                  onChange={() => toggle(person.participantId)}
                />
                <span className="leader-sheet__name">{participantLabel(person)}</span>
                <span className="leader-sheet__meta">
                  {[person.staff ? STAFF_WORD : null, person.groupId ? groupName.get(person.groupId) : null].filter(Boolean).join(" · ")}
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 ? <li className="leader-sheet__empty">{needle ? "찾는 사람이 없어요." : `모두 ${josa(w.leader, "이에요")}.`}</li> : null}
        </ul>
        <p className="leader-sheet__note">{w.leader} 한 명당 {josa(w.group, "를")} 하나씩 만들어요.</p>

        {board.groups.length > 0 ? (
          <section className="leader-sheet__groups" aria-label={`${w.group}별 ${w.leader}`}>
            <h3 className="leader-sheet__subtitle">{w.group}별 {w.leader} · {w.deputy}</h3>
            <ul className="leader-sheet__group-list">
              {board.groups.map((group) => (
                <GroupRow key={group.groupId} group={group} members={membersOf(people, group.groupId)} busy={busy} onSave={save} />
              ))}
            </ul>
          </section>
        ) : null}
        <p className={`leader-sheet__line${line ? ` leader-sheet__line--${line.tone}` : ""}`} role={line?.tone === "error" ? "alert" : "status"}>
          {line ? sentenceLines(line.text) : ""}
        </p>
      </div>
    </ConfirmDialog>
  );
}

function GroupRow({
  group,
  members,
  busy,
  onSave,
}: {
  group: Group;
  members: BoardParticipant[];
  busy: boolean;
  onSave: (group: Group, leaderIds: string[], deputyIds: string[] | undefined, done: string) => void;
}) {
  const w = useWords();
  const leader = members.find((person) => person.leader) ?? null;
  const deputy = members.find((person) => person.deputy) ?? null;
  const others = members.filter((person) => !person.leader);
  return (
    <li className="leader-sheet__group">
      <span className="leader-sheet__group-name">{group.name}</span>
      <span className="leader-sheet__seat">
        <span className="leader-sheet__role leader-sheet__role--leader">{w.leader}</span>
        {leader ? (
          <>
            <span className="leader-sheet__seat-name">{participantLabel(leader)}</span>
            <Button
              type="button"
              variant="tertiary"
              size={32}
              disabled={busy}
              aria-label={`${group.name} ${w.leader} ${participantLabel(leader)} 해제`}
              onClick={() => onSave(group, [], undefined, `${group.name} ${josa(w.leader, "을")} 비웠어요.`)}
            >
              해제
            </Button>
          </>
        ) : others.length > 0 ? (
          <Select
            className="leader-sheet__select"
            aria-label={`${group.name} ${w.leader}`}
            value=""
            placeholder={`${w.member} 중에서`}
            disabled={busy}
            options={[{ value: "", label: `${w.member} 중에서` }, ...others.map((person) => ({ value: person.participantId, label: participantLabel(person) }))]}
            onChange={(id) => {
              if (id) onSave(group, [id], undefined, `${group.name} ${josa(w.leader, "을")} 정했어요.`);
            }}
          />
        ) : (
          <span className="leader-sheet__seat-empty">비어 있음</span>
        )}
      </span>
      <span className="leader-sheet__seat">
        <span className="leader-sheet__role">{w.deputy}</span>
        <Select
          className="leader-sheet__select"
          aria-label={`${group.name} ${w.deputy}`}
          value={deputy?.participantId ?? ""}
          disabled={busy || others.length === 0}
          options={[{ value: "", label: "없음" }, ...others.map((person) => ({ value: person.participantId, label: participantLabel(person) }))]}
          onChange={(id) =>
            onSave(group, leader ? [leader.participantId] : [], id ? [id] : [], id ? `${group.name} ${josa(w.deputy, "을")} 정했어요.` : `${group.name} ${josa(w.deputy, "을")} 비웠어요.`)
          }
        />
      </span>
    </li>
  );
}
