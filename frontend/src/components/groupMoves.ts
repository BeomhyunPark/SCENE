import type { Dispatch, SetStateAction } from "react";
import { isApiError } from "../api/errors";
import {
  ASSIGNMENT_CHANGES_MAX,
  assignParticipants,
  assignmentConflicts,
  problemParticipantIds,
  problemReason,
  reorderGroupMembers,
  reorderGroups,
  type BoardParticipant,
  type GroupBoard,
} from "../api/groups";
import { queryKeys } from "../api/queryKeys";
import { commonFailure } from "./boardText";
import { groupName } from "./groupBoardView";
import { WORDS, type GroupBoardWrite } from "./groupBoardWrite";
import type { ConflictReport } from "./GroupConflictPanel";
import { planDrop, planGroupOrder, stepPlan, type DropPlan, type DropTarget } from "./groupDrop";
import { withJosa } from "./josa";
import { participantLabel } from "./participantLabel";
import type { DragItem, DragOver } from "./useBoardDrag";
import { useSay } from "./eventWordsContext";
import { plain, type Say } from "../api/eventWords";

/**
 * 사람·조를 옮기고 저장한다: 고른 사람 보내기(move), 끌어 놓기(dropPeople, dropGroup), 손잡이 화살표(step).
 * 옮긴 결과를 먼저 보여 주고, 서버가 거절하면 다시 읽은 편성판이 되돌린다.
 */
export function useGroupMoves({
  eventId,
  board,
  editable,
  saving,
  setSelected,
}: {
  eventId: string;
  board: GroupBoard;
  editable: boolean;
  saving: GroupBoardWrite;
  setSelected: Dispatch<SetStateAction<ReadonlySet<string>>>;
}) {
  const t = useSay();
  const { queryClient, busy, setBusy, setNotice, setConflict, reload, write, showFirst } = saving;
  const byId = new Map(board.participants.map((person) => [person.participantId, person]));

  async function move(toGroupId: string | null, ids: string[], before: string | null = null) {
    const movers = ids.filter((id) => byId.has(id) && byId.get(id)!.groupId !== toGroupId);
    if (movers.length === 0) {
      setNotice({ tone: "info", text: t`이미 그 조에 있어요.` });
      return;
    }
    if (movers.length > ASSIGNMENT_CHANGES_MAX) {
      setNotice({ tone: "error", text: `한 번에 ${ASSIGNMENT_CHANGES_MAX}명까지 옮길 수 있어요.` });
      return;
    }
    const toName = groupName(board.groups, toGroupId);
    const seen = new Map(movers.map((id) => [id, byId.get(id)!.groupId]));
    const seenNames = new Map(board.groups.map((group) => [group.groupId, group.name]));
    setBusy(true);
    setNotice(null);
    setConflict(null);
    let show: () => void;
    const changes = movers.map((participantId) => ({
      participantId,
      fromGroupId: seen.get(participantId) ?? null,
      toGroupId,
      ...(toGroupId !== null && before !== null ? { beforeParticipantId: before } : {}),
    }));
    try {
      await showFirst({ kind: "assign", toGroupId, changes });
      const result = await assignParticipants(eventId, changes);
      setSelected(new Set());
      show = () => setNotice({
        tone: "success",
        text:
          toGroupId === null
            ? `${movers.length}명을 미배정으로 뺐어요.`
            : `${movers.length}명을 ${withJosa(toName, "으로/로")} 보냈어요.${result.alreadyApplied > 0 ? t` ${result.alreadyApplied}명은 이미 그 조에 있었어요.` : ""}`,
      });
    } catch (error) {
      const conflicts = assignmentConflicts(error);
      if (conflicts.length > 0) {
        const report: ConflictReport = {
          toGroupId,
          toName,
          items: conflicts.map((item) => {
            const from = seen.get(item.participantId) ?? null;
            const person = byId.get(item.participantId);
            return {
              participantId: item.participantId,
              label: person ? participantLabel(person) : "참가자",
              seenName: from === null ? "미배정" : (seenNames.get(from) ?? t`지워진 조`),
              currentGroupId: item.currentGroupId,
            };
          }),
        };
        show = () => setConflict(report);
      } else if (isApiError(error, "INVALID_STATE_TRANSITION") && problemReason(error) === "APPLICATION_NOT_SUBMITTED") {
        const names = problemParticipantIds(error)
          .map((id) => byId.get(id))
          .filter((person): person is BoardParticipant => Boolean(person))
          .map(participantLabel);
        setSelected((current) => new Set([...current].filter((id) => !problemParticipantIds(error).includes(id))));
        show = () => setNotice({
          tone: "error",
          text: `신청을 취소한 사람이 있어 아무것도 저장하지 않았어요.${names.length > 0 ? ` (${names.join(", ")})` : ""} 그 사람을 빼고 다시 보내 주세요.`,
        });
      } else {
        if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
        }
        show = () => setNotice({ tone: "error", text: commonFailure({ ...WORDS, subject: t(WORDS.subject) }, error) ?? "옮기지 못했어요. 편성판을 다시 불러왔어요." });
      }
    }
    await reload();
    show();
    setBusy(false);
  }

  /** Saves one group's member order; shown first, put back by the reload when someone changed the group meanwhile. */
  function reorder(plan: Extract<DropPlan, { kind: "reorder" }>, text: string) {
    void write(
      async () => {
        await showFirst(plan);
        await reorderGroupMembers(eventId, plan.groupId, plan.participantIds);
        return { tone: "success", text };
      },
      (error) =>
        assignmentConflicts(error).length > 0
          ? t`다른 운영자가 그사이 이 조의 조원을 바꿔서 순서를 저장하지 않았어요. 최신 상태를 불러왔으니 다시 옮겨 주세요.`
          : "순서를 바꾸지 못했어요.",
    );
  }

  function dropPeople(ids: string[], target: DropTarget) {
    if (!editable || busy) return;
    const plan = planDrop(board, ids, target);
    if (!plan) return;
    if (plan.kind === "reorder") {
      const who = ids.length === 1 && byId.has(ids[0]) ? participantLabel(byId.get(ids[0])!) : `${ids.length}명`;
      const at = plan.participantIds.indexOf(ids[0]) + 1;
      reorder(plan, `${withJosa(who, "을/를")} ${groupName(board.groups, plan.groupId)} ${at}번째로 옮겼어요.`);
      return;
    }
    const before = plan.changes[0]?.beforeParticipantId ?? null;
    void move(plan.toGroupId, plan.changes.map((change) => change.participantId), before);
  }

  function step(person: BoardParticipant, by: -1 | 1) {
    if (!editable || busy) return;
    const plan = stepPlan(board, person.participantId, by);
    if (plan?.kind !== "reorder") return;
    const at = plan.participantIds.indexOf(person.participantId) + 1;
    reorder(plan, `${withJosa(participantLabel(person), "을/를")} ${groupName(board.groups, plan.groupId)} ${at}번째로 옮겼어요.`);
  }

  function dropGroup(groupId: string, beforeGroupId: string | null) {
    if (!editable || busy) return;
    const ids = planGroupOrder(board.groups, groupId, beforeGroupId);
    if (!ids) return;
    const name = groupName(board.groups, groupId);
    void write(
      async () => {
        await reorderGroups(eventId, ids);
        return `${withJosa(name, "을/를")} ${ids.indexOf(groupId) + 1}번째로 옮겼어요.`;
      },
      (error) =>
        isApiError(error, "CONFLICT") ? t`다른 운영자가 조를 바꿔서 순서를 저장하지 않았어요. 최신 순서를 불러왔어요.` : "순서를 바꾸지 못했어요.",
    );
  }

  return { move, dropPeople, step, dropGroup };
}

export function dragAnnouncement(item: DragItem, over: DragOver, board: GroupBoard, t: Say = plain): string {
  const what = `${withJosa(item.label, "을/를")} 옮기는 중`;
  if (!over) return `${what}. 놓을 곳 위에서 손을 떼세요. Esc를 누르면 취소돼요.`;
  if (over.kind === "page") return t`${what}. ${over.dir < 0 ? "이전" : "다음"} 조로 넘어가요.`;
  if (over.kind === "pool") return `${what}. 여기에 놓으면 미배정이 돼요.`;
  if (over.kind === "group-slot") {
    return `${what}. ${over.beforeGroupId ? `${groupName(board.groups, over.beforeGroupId)} 앞` : "맨 뒤"}에 놓여요.`;
  }
  const before = over.beforeId ? board.participants.find((person) => person.participantId === over.beforeId) : null;
  return `${what}. ${groupName(board.groups, over.groupId)} ${before ? `${participantLabel(before)} 앞` : "맨 뒤"}에 놓여요.`;
}
