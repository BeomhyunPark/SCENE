import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { showsUnpublished } from "./boardPublication";
import { withJosa } from "./josa";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail, LifecycleStatus } from "../api/events";
import {
  ASSIGNMENT_CHANGES_MAX,
  GROUP_NAME_MAX,
  assignParticipants,
  assignmentConflicts,
  createGroup,
  deleteGroup,
  getGroupBoard,
  getGroupContact,
  publishGroups,
  problemCount,
  problemParticipantIds,
  problemReason,
  renameGroup,
  reorderGroupMembers,
  reorderGroups,
  resetGroups,
  type AttendanceSlot,
  type AutoOptions,
  type BoardParticipant,
  type Group,
  type GroupBoard,
} from "../api/groups";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ApplicantDetailLink, ApplicantLink } from "./ApplicantLink";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, ExpandIcon, LeaderIcon, PlusIcon } from "./Icon";
import { LeadingIconButton } from "./IconButton";
import { RowMenu } from "./RowMenu";
import { useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";
import { Select, type SelectOption } from "./Select";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { eventContext, formatPublishedAt } from "./eventFormat";
import { AttendanceBar, SlotHeadcount, SlotHeader, SlotLegend } from "./GroupAttendance";
import {
  ANY,
  ATTENDANCE_LABEL,
  EMPTY_FILTERS,
  attendanceCounts,
  cohortAverage,
  cohortItems,
    filterOptions,
  genderSummary,
  groupName,
  hasAnswerFilter,
  isDefaultGroupName,
  matchesAnswers,
  matchesFilters,
  membersOf,
  nextGroupName,
  slotRunsText,
  type AssignmentFilter,
  type GroupFilters,
} from "./groupBoardView";
import { applyPlan, draggedPeople, planDrop, planGroupOrder, stepPlan, type DropPlan, type DropTarget } from "./groupDrop";
import { GroupRosterSwitch } from "./GroupRosterSwitch";
import { useGroupsView, type GroupsView } from "./groupsView";
import { GroupAutoAssign } from "./GroupAutoAssign";
import { GroupAutoOptionsDialog } from "./GroupAutoOptions";
import { GroupSeparations } from "./GroupSeparations";
import { SeparationGroupChip, SeparationMark, SeparationWarningsProvider } from "./GroupSeparationWarnings";
import { GroupLeaderSheet } from "./GroupLeaderSheet";
import { AssignmentResetDialog, type ResetChoice } from "./AssignmentReset";
import { autoAssignGroups, autoAssignMessage, leadersReady } from "../api/groupAutoAssign";
import { PersonName } from "./PersonName";
import { OperatorShell } from "./OperatorShell";
import { useBoardDrag, type DragItem, type DragOver } from "./useBoardDrag";
import { participantLabel } from "./participantLabel";
import "./EventGroups.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

type Notice = { tone: "success" | "info" | "error"; text: string };

/** The publish confirmation (#302). `unassigned` is set after 409 CONFIRMATION_REQUIRED; `stale` after a version conflict. */
type Publishing = { unassigned: number | null; stale: boolean };

/** One row of the "아무것도 저장하지 않았어요" report after a 409 CONCURRENT_MODIFICATION. */
type ConflictReport = {
  toGroupId: string | null;
  toName: string;
  items: { participantId: string; label: string; seenName: string; currentGroupId: string | null }[];
};

/**
 * 조 편성 (#301, DEC-072). Layout follows Figma P16-26 (1325:5129): page head with the 배정·미배정 chip
 * and one primary button (left for 공개, #302; the 행사 홈 button was dropped for the back arrow, #496), group
 * cards four at a time with 이전/다음, member row cards, and the 미배정 list below as divided rows (#496). The board is the working copy: every
 * change is saved at once and is not shown to participants until it is published. People move by drag and
 * drop (#343: mouse anywhere on a row, touch on the grip; onto a member row to place them there, onto a
 * card or its end zone, onto the 미배정 area to unassign; checked people move together; group cards drag by
 * their grip to reorder; the edge zones turn pages while dragging) or by pick-then-send (press names, then
 * "이 조로 보내기" or the bar at the bottom). The grip also moves a member up and down with the arrow keys.
 * A move shows at once and is undone if the server refuses. Leaders and deputies are set only in "조장 정하기"
 * (DEC-112, GroupLeaderSheet); the cards show them as badges. Each move sends what this screen saw (`fromGroupId`); if anyone changed in
 * between, nothing is saved, the board is read again and the differences are listed. Attendance shows
 * the ATTENDANCE tag and, when the board has 참석 칸 (#315), a bar per person and 시간대별 인원 (GroupAttendance, #318).
 * 공개 (#302) is the primary button: a confirmation shows what goes out (people whose group changes, groups
 * changed, 미배정) and what participants see, then sends the board version this screen shows. Copy is a draft.
 */
export function EventGroups() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>{(event, spaceName) => <GroupsBody event={event} spaceName={spaceName} />}</EventScreen>
  );
}

function GroupsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const board = useQuery({
    queryKey: queryKeys.groupBoard(eventId),
    queryFn: ({ signal }) => getGroupBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const mayWrite = permissions.data?.effective.includes("GROUP_WRITE") ?? false;
  const mayUpdateEvent = permissions.data?.effective.includes("EVENT_UPDATE") ?? false;
  // 참가 현황 전화 열과 같은 권한 (#956): 없으면 인적사항에 연락처 줄이 없고 묻지도 않는다.
  const mayReadContact = permissions.data?.effective.includes("PARTICIPANT_CONTACT_READ") ?? false;
  const context = [eventContext(event), spaceName ?? ""].filter((part) => part.length > 0).join(" · ");

  return (
    <OperatorShell
      title="조 편성"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
      wide
    >
      <div className="event-groups">
        {board.data ? (
          <SeparationWarningsProvider eventId={eventId} board={board.data}>
            <Board
              eventId={eventId}
              context={context}
              board={board.data}
              fetching={board.isFetching}
              mayWrite={mayWrite}
              mayUpdateEvent={mayUpdateEvent}
              mayReadContact={mayReadContact}
              permissionsPending={permissions.isPending && Boolean(me.data?.userId)}
            />
          </SeparationWarningsProvider>
        ) : (
          <>
            <PageHead context={context} chip={null} primary={null} />
            {isApiError(board.error) && board.error.status === 403 ? (
              <p className="event-groups__blocked" role="note">
                {sentenceLines("조 편성을 볼 권한이 없어요. 행사 Owner에게 조 편성 권한을 요청해 주세요.")}
              </p>
            ) : board.isError ? (
              <div className="event-groups__inline-error">
                <p>편성판을 불러오지 못했어요.</p>
                <RetryButton onClick={() => reloadQuery(board)}>
                  다시 시도
                </RetryButton>
              </div>
            ) : (
              <p className="event-groups__muted">편성판을 불러오는 중이에요.</p>
            )}
          </>
        )}
      </div>
    </OperatorShell>
  );
}

function PageHead({
  context,
  chip,
  primary,
}: {
  context: string;
  chip: ReactNode;
  primary: ReactNode;
}) {
  return (
    <section className="event-groups__head" aria-label="편성 현황">
      <div className="event-groups__head-text">
        {context ? <p className="event-groups__context">{context}</p> : null}
      </div>
      <div className="event-groups__head-actions">
        {chip}
        {/* Figma의 주 버튼 자리("변경 영향 확인")에 공개를 둔다. 영향은 공개 확인 창에서 보여 준다. */}
        <div className="event-groups__primary-slot" data-slot="publish">
          {primary}
        </div>
      </div>
    </section>
  );
}

const PAGE_QUERIES = [
  { query: "(min-width: 1680px)", size: 5 },
  { query: "(min-width: 1200px)", size: 4 },
  { query: "(min-width: 720px)", size: 2 },
];

function subscribeWidth(callback: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const lists = PAGE_QUERIES.map((item) => window.matchMedia(item.query));
  for (const list of lists) list.addEventListener("change", callback);
  return () => {
    for (const list of lists) list.removeEventListener("change", callback);
  };
}

/** Groups per carousel page: 5 on a wide window, 4 on desktop as in the design, 2 on tablets, 1 on phones. jsdom has no matchMedia: 4. */
function usePageSize(): number {
  return useSyncExternalStore(subscribeWidth, () => {
    if (typeof window.matchMedia !== "function") return 4;
    return PAGE_QUERIES.find((item) => window.matchMedia(item.query).matches)?.size ?? 1;
  });
}

function Board({
  eventId,
  context,
  board,
  fetching,
  mayWrite,
  mayUpdateEvent,
  mayReadContact,
  permissionsPending,
}: {
  eventId: string;
  context: string;
  board: GroupBoard;
  fetching: boolean;
  mayWrite: boolean;
  mayUpdateEvent: boolean;
  mayReadContact: boolean;
  permissionsPending: boolean;
}) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<GroupFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<string>("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [conflict, setConflict] = useState<ConflictReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoChoosing, setAutoChoosing] = useState(false);
  const refreshCredits = useRefreshAiCredits(eventId);
  // The group as it was when 이름 바꾸기 opened (#732). The board may be read again meanwhile, so saving
  // keeps this version and gets "먼저 바꿔서". A conflict moves it to the latest; the typed name stays.
  const [renaming, setRenaming] = useState<Group | null>(null);
  const [deleting, setDeleting] = useState<Group | null>(null);
  const [publishing, setPublishing] = useState<Publishing | null>(null);
  const [resetting, setResetting] = useState(false);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [leaderSheet, setLeaderSheet] = useState(false);
  const [view, setView] = useGroupsView();
  const overview = view === "overview";
  // 간단히 보기에서 이름을 눌러 연 인적사항 (#956). 사람이 편성판에서 사라지면 닫힌다.
  const [personCard, setPersonCard] = useState<{ participantId: string; anchor: HTMLElement } | null>(null);
  const pageSize = usePageSize();

  // 알림은 화면 아래에 떠서 잠시 뒤 사라진다. 줄을 끼워 넣지 않으니 조장 표시·옮기기 때 화면이 밀리지 않는다.
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const timer = window.setTimeout(() => setNotice((current) => (current === notice ? null : current)), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const blocked = blockedReason(board.eventStatus, mayWrite, permissionsPending);
  const editable = !blocked && mayWrite;
  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const chosen = [...selected].filter((id) => byId.has(id));
  const options = filterOptions(people);
  const pool = people.filter((person) => matchesFilters(person, filters));
  const dimming = hasAnswerFilter(filters);
  const assigned = people.filter((person) => person.groupId !== null).length;
  // 초기화의 "조장·부조장은 남기기"가 남기는 사람 수 (DEC-112).
  const leaderCount = people.filter((person) => (person.leader || person.deputy) && person.groupId !== null).length;

  const pages = Math.max(1, Math.ceil(board.groups.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = board.groups.slice(current * pageSize, current * pageSize + pageSize);
  const shownIds = new Set(shown.map((group) => group.groupId));
  const hiddenGroups = board.groups.length - shown.length;
  const hiddenAssigned = people.filter((person) => person.groupId !== null && !shownIds.has(person.groupId)).length;

  // A new group is added at the end; show the page it landed on.
  const [groupCount, setGroupCount] = useState(board.groups.length);
  if (board.groups.length !== groupCount) {
    if (board.groups.length > groupCount) setPage(Math.floor((board.groups.length - 1) / pageSize));
    setGroupCount(board.groups.length);
  }

  function reload() {
    return queryClient.invalidateQueries({ queryKey: queryKeys.groupBoard(eventId) });
  }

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

  /** Runs a write, reads the board again, then shows the outcome, so the message never runs ahead of the board. */
  async function write(action: () => Promise<string | Notice | null>, failure: (error: unknown) => string) {
    setBusy(true);
    setNotice(null);
    setConflict(null);
    let outcome: Notice | null = null;
    try {
      const done = await action();
      if (done) outcome = typeof done === "string" ? { tone: "success", text: done } : done;
    } catch (error) {
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      }
      if (isApiError(error, "FORBIDDEN")) {
        void queryClient.invalidateQueries({ queryKey: ["events", eventId, "operators"] });
      }
      outcome = { tone: "error", text: commonFailure(error) ?? failure(error) };
    }
    await reload();
    setNotice(outcome);
    setBusy(false);
  }

  /** 편성 초기화: empties the working copy in one request; the result is one line in the notice slot. */
  async function reset(choice: ResetChoice) {
    setSelected(new Set());
    await write(
      async () => {
        const result = await resetGroups(eventId, { expectedBoardVersion: board.boardVersion, ...choice });
        if (result.unassigned === 0 && result.deletedGroups === 0) return { tone: "info", text: "비울 것이 없어요." };
        const people = result.unassigned > 0 ? `${result.unassigned.toLocaleString("ko-KR")}명을 미배정으로 뺐어요.` : null;
        const groups = result.deletedGroups > 0 ? `조 ${result.deletedGroups.toLocaleString("ko-KR")}개를 지웠어요.` : null;
        return [people, groups].filter(Boolean).join(" ");
      },
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 먼저 바꿔서 초기화하지 않았어요. 최신 상태로 다시 눌러 주세요."
          : "초기화하지 못했어요. 다시 시도해 주세요.",
    );
    setResetting(false);
  }

  /** 자동 편성 (DEC-103): fills the working copy; the operator edits and publishes as before. */
  async function autoAssign(options: AutoOptions) {
    setAutoRunning(true);
    await write(
      async () => autoAssignMessage(await autoAssignGroups(eventId, board.boardVersion, options)),
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 편성판을 바꿨어요. 다시 눌러 주세요."
          : isApiError(error, "INVALID_STATE_TRANSITION")
            ? "조마다 조장을 먼저 정해 주세요."
            : "나누지 못했어요. 다시 시도해 주세요.",
    );
    setAutoRunning(false);
    setAutoChoosing(false);
    refreshCredits();
  }

  /** Shows the plan at once; the reload after the request puts the board back if the server refused it. */
  async function showFirst(plan: DropPlan) {
    await queryClient.cancelQueries({ queryKey: queryKeys.groupBoard(eventId) });
    queryClient.setQueryData<GroupBoard>(queryKeys.groupBoard(eventId), (current) => (current ? applyPlan(current, plan) : current));
  }

  async function move(toGroupId: string | null, ids: string[], before: string | null = null) {
    const movers = ids.filter((id) => byId.has(id) && byId.get(id)!.groupId !== toGroupId);
    if (movers.length === 0) {
      setNotice({ tone: "info", text: "이미 그 조에 있어요." });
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
            : `${movers.length}명을 ${withJosa(toName, "으로/로")} 보냈어요.${result.alreadyApplied > 0 ? ` ${result.alreadyApplied}명은 이미 그 조에 있었어요.` : ""}`,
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
              seenName: from === null ? "미배정" : (seenNames.get(from) ?? "지워진 조"),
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
        show = () => setNotice({ tone: "error", text: commonFailure(error) ?? "옮기지 못했어요. 편성판을 다시 불러왔어요." });
      }
    }
    await reload();
    show();
    setBusy(false);
  }

  function create() {
    const name = nextGroupName(board.groups);
    void write(
      async () => {
        const result = await createGroup(eventId, name);
        return `${withJosa(result.group.name, "을/를")} 만들었어요.`;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? board.groups.length >= 100
            ? "조는 100개까지 만들 수 있어요."
            : "조 목록이 바뀌었어요. 다시 눌러 주세요."
          : "조를 만들지 못했어요.",
    );
  }

  function rename(group: Group, name: string) {
    const trimmed = name.trim();
    if (trimmed.length === 0 || [...trimmed].length > GROUP_NAME_MAX) {
      setNotice({ tone: "error", text: `조 이름은 1–${GROUP_NAME_MAX}자로 써 주세요.` });
      return;
    }
    let stale = false;
    void write(
      async () => {
        const result = await renameGroup(eventId, group.groupId, trimmed, group.version).catch((error: unknown) => {
          stale = isApiError(error, "CONCURRENT_MODIFICATION");
          throw error;
        });
        setRenaming(null);
        // Any "N조" comes back as the group's own position number (#1098), so the notice shows the saved name.
        return result.group.name === group.name ? null : `이름을 ${withJosa(result.group.name, "으로/로")} 바꿨어요.`;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? "같은 이름의 조가 있어요. 다른 이름을 써 주세요."
          : isApiError(error, "CONCURRENT_MODIFICATION")
            ? "다른 운영자가 이 조를 먼저 바꿔서 저장하지 않았어요. 최신 상태를 불러왔으니 다시 확인해 주세요."
            : "이름을 바꾸지 못했어요.",
    ).then(() => {
      if (!stale) return;
      const latest = queryClient.getQueryData<GroupBoard>(queryKeys.groupBoard(eventId))?.groups.find((item) => item.groupId === group.groupId);
      setRenaming(latest ?? null);
    });
  }

  function remove(group: Group) {
    void write(
      async () => {
        const result = await deleteGroup(eventId, group.groupId, group.version);
        setDeleting(null);
        return result.unassignedCount > 0
          ? `${withJosa(group.name, "을/를")} 지웠어요. ${result.unassignedCount}명이 미배정이 됐어요.`
          : `${withJosa(group.name, "을/를")} 지웠어요.`;
      },
      (error) => {
        setDeleting(null);
        return isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 이 조를 먼저 바꿔서 지우지 않았어요. 최신 상태를 확인하고 다시 지워 주세요."
          : isApiError(error, "RESOURCE_NOT_FOUND")
            ? "이미 지워진 조예요."
            : "조를 지우지 못했어요.";
      },
    );
  }

  function shift(group: Group, by: -1 | 1) {
    const ids = board.groups.map((item) => item.groupId);
    const from = ids.indexOf(group.groupId);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    void write(
      async () => {
        await reorderGroups(eventId, ids);
        return null;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? "다른 운영자가 조를 바꿔서 순서를 저장하지 않았어요. 최신 순서를 불러왔어요."
          : "순서를 바꾸지 못했어요.",
    );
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
          ? "다른 운영자가 그사이 이 조의 조원을 바꿔서 순서를 저장하지 않았어요. 최신 상태를 불러왔으니 다시 옮겨 주세요."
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
        isApiError(error, "CONFLICT") ? "다른 운영자가 조를 바꿔서 순서를 저장하지 않았어요. 최신 순서를 불러왔어요." : "순서를 바꾸지 못했어요.",
    );
  }

  const { drag, start } = useBoardDrag({
    onDropPeople: dropPeople,
    onDropGroup: dropGroup,
    onPage: (dir) => setPage((value) => Math.min(Math.max(value + dir, 0), pages - 1)),
  });
  const over = drag?.over ?? null;

  function startPerson(event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) {
    if (!editable || busy) return;
    const ids = draggedPeople(person.participantId, selected, people);
    const label = ids.length === 1 ? participantLabel(person) : `${participantLabel(person)} 외 ${ids.length - 1}명`;
    start(event, { kind: "people", ids, label }, fromGrip);
  }

  function startGroup(event: ReactPointerEvent<HTMLElement>, group: Group, fromGrip: boolean) {
    if (!editable || busy) return;
    start(event, { kind: "group", groupId: group.groupId, label: group.name }, fromGrip);
  }

  /**
   * Sends the version this screen shows. CONFIRMATION_REQUIRED and a version conflict keep the dialog open
   * (the board is read again first); anything else closes it and reports through write().
   */
  function publish(confirmUnassigned: boolean) {
    const expected = board.boardVersion;
    void write(
      async () => {
        try {
          const result = await publishGroups(eventId, expected, confirmUnassigned);
          setPublishing(null);
          if (result.result === "ALREADY_PUBLISHED") {
            return { tone: "info", text: "참가자에게 보이는 조 편성과 같아서 새로 공개하지 않았어요." };
          }
          return `참가자에게 공개했어요. 조가 바뀐 사람 ${result.changedParticipantCount.toLocaleString("ko-KR")}명${
            result.unassignedCount > 0 ? ` · 미배정 ${result.unassignedCount.toLocaleString("ko-KR")}명` : ""
          }`;
        } catch (error) {
          if (isApiError(error, "CONFIRMATION_REQUIRED")) {
            setPublishing({ unassigned: problemCount(error, "unassignedCount") ?? board.publication.unassignedCount, stale: false });
            return null;
          }
          if (isApiError(error, "CONCURRENT_MODIFICATION")) {
            setPublishing({ unassigned: null, stale: true });
            return null;
          }
          setPublishing(null);
          throw error;
        }
      },
      () => "공개하지 못했어요. 편성판을 다시 불러왔어요.",
    );
  }

  const hint = publicationHint(board);
  const targetId = target && board.groups.some((group) => group.groupId === target) ? target : "";
  const rangeText =
    board.groups.length === 0
      ? "아직 조가 없어요"
      : overview
        ? `전체 ${board.groups.length}개 조`
        : `전체 ${board.groups.length}개 조 중 ${
          shown.length === 1 ? current * pageSize + 1 : `${current * pageSize + 1}–${current * pageSize + shown.length}`
        }번째${
          hiddenGroups > 0 ? ` · 나머지 ${hiddenGroups}개 조에 ${hiddenAssigned}명 배정` : ""
        }`;

  /** 보기를 바꾸면 고른 사람은 풀어 둔다: 간단히 보기에는 체크 칸이 없어 고른 줄 모르고 함께 끌게 된다. */
  function changeView(next: GroupsView) {
    if (next === view) return;
    setSelected(new Set());
    setView(next);
  }

  /** 같은 사람을 다시 누르면 닫는다. */
  function openPerson(person: BoardParticipant, anchor: HTMLElement) {
    setPersonCard((current) => (current?.participantId === person.participantId ? null : { participantId: person.participantId, anchor }));
  }

  function onCarouselKey(key: KeyboardEvent<HTMLElement>) {
    if (overview) return;
    if (key.target !== key.currentTarget) return;
    if (key.key === "ArrowRight" && current < pages - 1) setPage(current + 1);
    if (key.key === "ArrowLeft" && current > 0) setPage(current - 1);
  }

  return (
    <>
      <PageHead
        context={context}
        chip={
          <p className="event-groups__chip" aria-live="polite">
            전체 {people.length.toLocaleString("ko-KR")} · 배정 {assigned.toLocaleString("ko-KR")} · 미배정{" "}
            {(people.length - assigned).toLocaleString("ko-KR")}
          </p>
        }
        primary={
          <Button
            type="button"
            variant="primary"
            size={40}
            disabled={!editable || busy}
            aria-describedby={blocked ? "groups-blocked" : undefined}
            onClick={() => {
              setNotice(null);
              setPublishing({ unassigned: null, stale: false });
            }}
          >
            참가자에게 공개
          </Button>
        }
      />
      {/* 저장·공개 안내는 한 문장만(#496): 공개 안 한 변경이 있으면 그 문장, 없으면 마지막 공개(D04 v2 머리와 같은 정보). */}
      {/* 다시 읽는 중 표시는 줄을 새로 만들지 않는다(보이지 않게 읽어 준다): 줄이 생겼다 사라지면 화면이 흔들린다. */}
      {hint ? (
        <p className={`event-groups__hint${showsUnpublished(board.eventStatus, board.publication) ? " event-groups__hint--unpublished" : ""}`}>
          {hint}
        </p>
      ) : null}
      <p className="event-groups__visually-hidden" aria-live="polite">
        {fetching ? "최신 상태를 확인하는 중…" : ""}
      </p>

      <GroupRosterSwitch eventId={eventId} canWrite={mayUpdateEvent} status={board.eventStatus} />

      {blocked ? (
        <p className="event-groups__blocked" id="groups-blocked" role="note">
          {sentenceLines(blocked)}
        </p>
      ) : null}

      <div className={`event-groups__toast-dock${editable && chosen.length > 0 ? " event-groups__toast-dock--raised" : ""}`} aria-live="polite">
        {notice ? (
          <p
            className={`event-groups__notice event-groups__notice--${notice.tone} event-groups__toast`}
            role={notice.tone === "error" ? "alert" : "status"}
          >
            <span>{sentenceLines(notice.text)}</span>
            <button type="button" className="event-groups__toast-close" aria-label="알림 닫기" onClick={() => setNotice(null)}>
              <CloseIcon size={16} />
            </button>
          </p>
        ) : null}
      </div>
      <div className="event-groups__notice-slot">
        {conflict ? (
          <ConflictPanel
            report={conflict}
            groups={board.groups}
            busy={busy}
            editable={editable}
            onRetry={() => void move(conflict.toGroupId, chosen)}
            onClose={() => setConflict(null)}
          />
        ) : null}
      </div>

      <section
        className="event-groups__board"
        aria-labelledby="groups-board-title"
        aria-roledescription={overview ? undefined : "carousel"}
        tabIndex={-1}
        onKeyDown={onCarouselKey}
      >
        <div className="event-groups__board-head">
          <div className="event-groups__board-title">
            {/* 보기 전환 (#942, #956): 같은 편성판을 카드로 보거나, 모든 조를 한 화면에 훑는다(간단히 보기). 브라우저에 기억한다. */}
            <div className="event-groups__views" role="group" aria-label="편성판 보기">
              {(
                [
                  ["cards", "조별 카드"],
                  ["overview", "간단히 보기"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="event-groups__view scene-press scene-press--quiet"
                  aria-pressed={view === value}
                  onClick={() => changeView(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <h2 id="groups-board-title" className="event-groups__range">
              {rangeText}
            </h2>
          </div>
          <div className="event-groups__board-tools">
            {!overview && board.groups.length > pageSize ? (
              <span className="event-groups__pager-page" aria-live="polite">
                {current + 1} / {pages}
              </span>
            ) : null}
            {editable && (assigned > 0 || board.groups.length > 0) ? (
              // 위험 동작이라 빨간 글자로 조용히 둔다(docs/design/danger-and-dialog-buttons.md).
              <Button type="button" variant="danger-text" size={32} disabled={busy} onClick={() => setResetting(true)}>
                편성 초기화
              </Button>
            ) : null}
            {/* 도구 묶음 (#957): 참가 현황 툴바와 같은 모양. 위험 동작인 편성 초기화는 묶음 밖에 둔다. */}
            {editable ? (
              <ButtonGroup label="조 도구">
                {/* 조장 정하기 (DEC-112): 조장을 여러 명 임명하면 조가 하나씩 생긴다. 조장·부조장은 여기서만 바꾼다. */}
                <LeadingIconButton type="button" icon={<LeaderIcon />} disabled={busy} onClick={() => setLeaderSheet(true)}>
                  조장 정하기
                </LeadingIconButton>
                {/* 조 추가는 맨 뒤 자리 번호의 조를 바로 만든다. 이름은 조 메뉴의 이름 바꾸기로 고친다 (#890, #1098). */}
                <LeadingIconButton type="button" icon={<PlusIcon />} aria-label="조 추가" disabled={busy} onClick={create}>
                  조 추가
                </LeadingIconButton>
              </ButtonGroup>
            ) : null}
          </div>
        </div>
        {board.groups.length > 0 && !overview ? <SlotLegend slots={board.slots} /> : null}
        {board.groups.length === 0 ? (
          <p className="event-groups__empty">
            {editable ? "조장 정하기로 조장을 임명하면 조가 생겨요." : "아직 만든 조가 없어요."}
          </p>
        ) : overview ? (
          <ol className="event-groups__overview" aria-label="모든 조">
            {board.groups.map((group, index) => (
              <li key={group.groupId}>
                <OverviewCard
                  group={group}
                  nextGroupId={board.groups[index + 1]?.groupId ?? null}
                  members={membersOf(people, group.groupId)}
                  genderOrder={options.gender}
                  editable={editable}
                  drag={drag?.item ?? null}
                  over={over}
                  onStartPerson={startPerson}
                  onStartGroup={(event) => startGroup(event, group, false)}
                  onOpenPerson={openPerson}
                />
              </li>
            ))}
          </ol>
        ) : (
          <div className="event-groups__grid-wrap">
          {/* 조 넘기기는 카드 양옆에 뜬 화살표로 한다(다른 편성 앱처럼). 끌고 있을 때는 그 자리가 넘김 칸이 된다. */}
          {board.groups.length > pageSize && !drag ? (
            <div className="event-groups__pager" role="group" aria-label="조 넘겨 보기">
              <button
                type="button"
                className="event-groups__side-arrow event-groups__side-arrow--prev"
                aria-label="이전 조"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                className="event-groups__side-arrow event-groups__side-arrow--next"
                aria-label="다음 조"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRightIcon />
              </button>
            </div>
          ) : null}
          {drag && current > 0 ? (
            <div className="event-groups__page-zone event-groups__page-zone--prev" data-drop="page" data-dir="-1" aria-hidden="true">
              ‹ 이전 조
            </div>
          ) : null}
          {drag && current < pages - 1 ? (
            <div className="event-groups__page-zone event-groups__page-zone--next" data-drop="page" data-dir="1" aria-hidden="true">
              다음 조 ›
            </div>
          ) : null}
          <ol className="event-groups__grid" style={{ ["--groups-per-page" as string]: pageSize }}>
            {shown.map((group) => {
              const index = board.groups.indexOf(group);
              return (
                <li key={group.groupId}>
                  <GroupCard
                    nextGroupId={board.groups[index + 1]?.groupId ?? null}
                    drag={drag?.item ?? null}
                    over={over}
                    onStartPerson={startPerson}
                    onStartGroup={(event, fromGrip) => startGroup(event, group, fromGrip)}
                    onStep={step}
                    group={group}
                    slots={board.slots}
                    members={leadersFirst(membersOf(people, group.groupId))}
                    genderOrder={options.gender}
                    first={index === 0}
                    last={index === board.groups.length - 1}
                    editable={editable}
                    busy={busy}
                    selected={selected}
                    chosenCount={chosen.filter((id) => byId.get(id)?.groupId !== group.groupId).length}
                    dim={(person) => dimming && !matchesAnswers(person, filters)}
                    renaming={renaming?.groupId === group.groupId}
                    onToggle={toggle}
                    onSend={() => void move(group.groupId, chosen)}
                    onRenameStart={() => setRenaming(group)}
                    onRenameCancel={() => setRenaming(null)}
                    onRename={(name) => rename(renaming?.groupId === group.groupId ? renaming : group, name)}
                    onShift={(by) => {
                      shift(group, by);
                      const moved = index + by;
                      if (Math.floor(moved / pageSize) !== current) setPage(Math.floor(moved / pageSize));
                    }}
                    onDelete={() => setDeleting(group)}
                    onExpand={() => setExpanded(group.groupId)}
                  />
                </li>
              );
            })}
          </ol>
          </div>
        )}
        {board.groups.length > 0 ? (
          <p className="event-groups__legend">
            이름 앞 점: 남 파랑, 여 분홍
          </p>
        ) : null}
      </section>

      {overview ? (
        <SimplePool people={people.filter((person) => person.groupId === null)} onOpenPerson={openPerson} />
      ) : (
        <section
          className={`event-groups__pool${drag?.item.kind === "people" ? " event-groups__pool--target" : ""}${over?.kind === "pool" ? " event-groups__pool--over" : ""}`}
          aria-labelledby="groups-pool-title"
          data-drop="pool"
        >
          <div className="event-groups__pool-head">
            <h2 id="groups-pool-title" className="event-groups__pool-title">
              {poolTitle(filters.assignment)} <span className="event-groups__pool-count">{pool.length.toLocaleString("ko-KR")}명</span>
            </h2>
            {editable ? (
              <span className="event-groups__pool-hint">
                {drag?.item.kind === "people" ? "여기에 놓으면 미배정으로 빠져요" : "조로 끌어 놓거나, 이름을 눌러 고른 뒤 조로 보내요"}
              </span>
            ) : null}
            {editable && pool.length > 0 ? (
              <label className="event-groups__check-all">
                <input
                  type="checkbox"
                  checked={pool.every((person) => selected.has(person.participantId))}
                  onChange={(change) => selectAll(pool.map((person) => person.participantId), change.target.checked)}
                />
                전체 선택
              </label>
            ) : null}
          </div>
          {editable && assigned < people.length ? (
            <GroupAutoAssign
              ready={leadersReady(board.groups, people)}
              running={autoRunning}
              disabled={busy}
              onRun={() => setAutoChoosing(true)}
              eventId={eventId}
            />
          ) : null}
          {/* 같은 조 피하기 (DEC-125): nothing at all unless the operator holds GROUP_SEPARATION_MANAGE. */}
          <GroupSeparations eventId={eventId} board={board} />
          <Filters filters={filters} options={options} onChange={setFilters} />
          {pool.length === 0 ? (
            <p className="event-groups__muted">{poolEmpty(filters, people.length)}</p>
          ) : (
            <ul className="event-groups__people event-groups__people--cards" aria-label={poolTitle(filters.assignment)}>
              {pool.map((person) => (
                <li key={person.participantId}>
                  <PoolCard
                    person={person}
                    slots={board.slots}
                    groups={board.groups}
                    showGroup={filters.assignment !== "unassigned"}
                    selectable={editable}
                    checked={selected.has(person.participantId)}
                    dragging={drag?.item.kind === "people" && drag.item.ids.includes(person.participantId)}
                    onToggle={() => toggle(person.participantId)}
                    onStart={(event, fromGrip) => startPerson(event, person, fromGrip)}
                  />
                </li>
              ))}
            </ul>
          )}
          {board.withdrawn.length > 0 ? (
            <div className="event-groups__withdrawn">
              <h3 className="event-groups__subtitle">신청 취소 · 이전 조 {board.withdrawn.length}명</h3>
              <p className="event-groups__muted">{sentenceLines("신청을 취소해 조별 인원에서 빠진 사람이에요. 다른 조로는 옮길 수 없어요.")}</p>
              <ul className="event-groups__withdrawn-list" aria-label="신청 취소">
                {board.withdrawn.map((person) => (
                  <li key={person.participantId} className="event-groups__withdrawn-row">
                    <span>
                      {person.name}
                      <span className="event-groups__meta"> · 이전 조 {groupName(board.groups, person.groupId)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      )}

      {editable && chosen.length > 0 ? (
        <div className="event-groups__bar event-groups__bar--float" role="region" aria-label="고른 사람 옮기기">
          <p className="event-groups__bar-count">{chosen.length}명 골랐어요</p>
          <label className="event-groups__visually-hidden" htmlFor="groups-target">
            보낼 조
          </label>
          <Select
            id="groups-target"
            className="event-groups__select"
            value={targetId}
            options={[{ value: "", label: "보낼 조 고르기" }, ...board.groups.map((group) => ({ value: group.groupId, label: group.name }))]}
            onChange={setTarget}
          />
          <Button type="button" variant="primary" size={40} disabled={busy || !targetId} onClick={() => void move(targetId, chosen)}>
            보내기
          </Button>
          <Button
            type="button"
            variant="secondary"
            size={40}
            disabled={busy || chosen.every((id) => byId.get(id)?.groupId === null)}
            onClick={() => void move(null, chosen)}
          >
            미배정으로 빼기
          </Button>
          <Button type="button" variant="tertiary" size={40} onClick={() => setSelected(new Set())}>
            선택 해제
          </Button>
        </div>
      ) : null}

      <p className="event-groups__visually-hidden" aria-live="assertive">
        {drag ? dragAnnouncement(drag.item, drag.over, board) : ""}
      </p>
      {drag ? (
        <div className="event-groups__ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {drag.item.label}
        </div>
      ) : null}

      {(() => {
        const group = expanded ? board.groups.find((item) => item.groupId === expanded) : undefined;
        return group ? (
          <GroupDetailDialog
            group={group}
            slots={board.slots}
            members={leadersFirst(membersOf(people, group.groupId))}
            genderOrder={options.gender}
            onClose={() => setExpanded(null)}
          />
        ) : null;
      })()}

      {leaderSheet ? (
        <GroupLeaderSheet eventId={eventId} board={board} onChanged={reload} onClose={() => setLeaderSheet(false)} />
      ) : null}

      {publishing ? (
        <PublishDialog
          board={board}
          state={publishing}
          busy={busy}
          onCancel={() => setPublishing(null)}
          onConfirm={() => publish(publishing.unassigned !== null)}
        />
      ) : null}

      {overview && personCard && byId.has(personCard.participantId) ? (
        <PersonPopover
          eventId={eventId}
          mayReadContact={mayReadContact}
          person={byId.get(personCard.participantId)!}
          groups={board.groups}
          slots={board.slots}
          anchor={personCard.anchor}
          onClose={() => setPersonCard(null)}
        />
      ) : null}

      {autoChoosing ? (
        <GroupAutoOptionsDialog
          eventId={eventId}
          board={board}
          busy={autoRunning}
          onCancel={() => setAutoChoosing(false)}
          onRun={(options) => void autoAssign(options)}
        />
      ) : null}

      {resetting ? (
        <AssignmentResetDialog
          kind="group"
          assigned={assigned}
          containers={board.groups.length}
          leaders={leaderCount}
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
            {(() => {
              const count = people.filter((person) => person.groupId === deleting.groupId).length;
              const at = board.groups.findIndex((group) => group.groupId === deleting.groupId);
              // Later "N조" groups move up a number (#1098); groups with their own names keep them.
              const pulled = board.groups.slice(at + 1).some((group) => isDefaultGroupName(group.name));
              return sentenceLines(
                [
                  count > 0 ? `조원 ${count}명은 미배정이 되고 조장·부조장 표시도 풀려요.` : "조원이 없는 조예요.",
                  pulled ? "뒤의 조는 번호가 하나씩 당겨져요." : "",
                  "이미 공개한 편성은 다시 공개하기 전까지 그대로 보여요.",
                ]
                  .filter(Boolean)
                  .join(" "),
              );
            })()}
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function Filters({
  filters,
  options,
  onChange,
}: {
  filters: GroupFilters;
  options: ReturnType<typeof filterOptions>;
  onChange: (filters: GroupFilters) => void;
}) {
  const set = (patch: Partial<GroupFilters>) => onChange({ ...filters, ...patch });
  const active =
    filters.q.trim().length > 0 ||
    [filters.gender, filters.cohort, filters.attendance, filters.middleGroup, filters.cell, filters.newcomer].some(
      (value) => value !== ANY,
    ) ||
    filters.assignment !== "unassigned";
  return (
    <div className="event-groups__filters" role="group" aria-label="참가자 거르기">
      <label className="event-groups__field event-groups__field--search">
        <span className="event-groups__field-label">이름 검색</span>
        <input
          className="event-groups__input"
          type="search"
          value={filters.q}
          placeholder="예: 김하늘, 94"
          autoComplete="off"
          onChange={(change) => set({ q: change.target.value })}
        />
      </label>
      <FilterSelect
        label="배정 상태"
        value={filters.assignment}
        options={[
          { value: "unassigned", label: "미배정" },
          { value: "assigned", label: "배정됨" },
          { value: "all", label: "전체" },
        ]}
        onChange={(value) => set({ assignment: value as AssignmentFilter })}
      />
      <AnswerSelect label="성별" value={filters.gender} options={options.gender} onChange={(gender) => set({ gender })} />
      <AnswerSelect label="또래" value={filters.cohort} options={options.cohort} onChange={(cohort) => set({ cohort })} />
      <AnswerSelect
        label="참석 방식"
        value={filters.attendance}
        options={options.attendance}
        onChange={(attendance) => set({ attendance })}
      />
      <AnswerSelect
        label="중그룹"
        value={filters.middleGroup}
        options={options.middleGroup}
        onChange={(middleGroup) => set({ middleGroup })}
      />
      <AnswerSelect label="셀" value={filters.cell} options={options.cell} onChange={(cell) => set({ cell })} />
      <AnswerSelect label="새가족" value={filters.newcomer} options={options.newcomer} onChange={(newcomer) => set({ newcomer })} />
      {active ? (
        <Button type="button" variant="tertiary" size={40} onClick={() => onChange(EMPTY_FILTERS)}>
          초기화
        </Button>
      ) : null}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="event-groups__field">
      <span className="event-groups__field-label">{label}</span>
      <Select className="event-groups__select" value={value} options={options} onChange={onChange} />
    </label>
  );
}

function AnswerSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string) => void;
}) {
  return (
    <FilterSelect
      label={label}
      value={value}
      options={[{ value: ANY, label: "전체" }, ...options.map((option) => ({ value: option.value, label: `${option.label} (${option.count})` }))]}
      onChange={onChange}
    />
  );
}

/** "94 김하늘" on a tint of the GENDER answer; the gender is also in words for screen readers and the title. */
/**
 * `link`: the name opens 신청 상세 (I6 #348). A selectable 미배정 card leaves it off: there pressing the name
 * picks the person ("이름을 눌러 고른 뒤 조로 보내요").
 */
function NamePill({
  person,
  compact = false,
  link = true,
  showNewcomer = true,
  fit = false,
}: {
  person: BoardParticipant;
  compact?: boolean;
  link?: boolean;
  /** 조 카드 줄: the name stays on one line and uncut; a name wider than the shared name column shrinks to fit. */
  fit?: boolean;
  /** 미배정 카드는 새가족 배지를 이름 칸 밖(맨 아랫줄 오른쪽)에 따로 둔다. */
  showNewcomer?: boolean;
}) {
  const tone = person.gender?.optionId === "opt_male" ? "male" : person.gender?.optionId === "opt_female" ? "female" : "none";
  const label = participantLabel(person);
  return (
    <PersonName
      label={label}
      applicationId={link ? person.applicationId : null}
      tone={tone}
      genderLabel={person.gender?.label}
      leader={person.leader}
      fit={fit}
      title={compact ? label : undefined}
    >
      {person.newcomer && showNewcomer ? (
        compact ? (
          <span className="event-groups__newcomer" title="새가족">
            새<span className="event-groups__visually-hidden">가족</span>
          </span>
        ) : (
          <span className="event-groups__newcomer">새가족</span>
        )
      ) : null}
    </PersonName>
  );
}

/** 조장 · 부조장 (DEC-112): a fixed badge, set only in 조장 정하기. Nothing for other members. */
/** `compact` (조 카드 줄): one letter, 장 or 부, so the name keeps its room; the whole word stays for screen readers and the tooltip. */
/** The role badge, then the holder-only 같은 조 피하기 mark (DEC-125), which renders nothing for anyone else. */
function RoleBadge(props: { person: BoardParticipant; compact?: boolean }) {
  return (
    <>
      <Role {...props} />
      <SeparationMark participantId={props.person.participantId} />
    </>
  );
}

function Role({ person, compact = false }: { person: BoardParticipant; compact?: boolean }) {
  if (!person.leader && !person.deputy) return null;
  const word = person.leader ? "조장" : "부조장";
  const className = `event-groups__role${person.leader ? " event-groups__role--leader" : ""}${compact ? " event-groups__role--compact" : ""}`;
  if (!compact) return <span className={className}>{word}</span>;
  // The letter is drawn by CSS (data-short); the word stays one text node for screen readers and the tooltip.
  return (
    <span className={className} title={word} data-short={person.leader ? "장" : "부"}>
      <span className="event-groups__visually-hidden">{word}</span>
    </span>
  );
}

/** Drag handle: touch and pen drag only from here; it is a button so the keyboard can reach it. */
function Grip({
  label,
  hint,
  onStart,
  onKeyDown,
}: {
  label: string;
  hint?: string;
  onStart: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown?: (key: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className="event-groups__grip"
      aria-label={label}
      title={hint ? `${label} · ${hint}` : label}
      onPointerDown={(event) => {
        event.stopPropagation();
        onStart(event);
      }}
      onClick={(click) => click.preventDefault()}
      onKeyDown={onKeyDown}
    >
      <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" focusable="false">
        {[3, 8, 13].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.5" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.5" />])}
      </svg>
    </button>
  );
}

function dragAnnouncement(item: DragItem, over: DragOver, board: GroupBoard): string {
  const what = `${withJosa(item.label, "을/를")} 옮기는 중`;
  if (!over) return `${what}. 놓을 곳 위에서 손을 떼세요. Esc를 누르면 취소돼요.`;
  if (over.kind === "page") return `${what}. ${over.dir < 0 ? "이전" : "다음"} 조로 넘어가요.`;
  if (over.kind === "pool") return `${what}. 여기에 놓으면 미배정이 돼요.`;
  if (over.kind === "group-slot") {
    return `${what}. ${over.beforeGroupId ? `${groupName(board.groups, over.beforeGroupId)} 앞` : "맨 뒤"}에 놓여요.`;
  }
  const before = over.beforeId ? board.participants.find((person) => person.participantId === over.beforeId) : null;
  return `${what}. ${groupName(board.groups, over.groupId)} ${before ? `${participantLabel(before)} 앞` : "맨 뒤"}에 놓여요.`;
}

/** `quiet`: 글씨는 화면 읽기용으로만 남기고 눈에는 보이지 않는다(참석은 막대 색으로 읽는다). */
function AttendanceTag({ person, quiet = false }: { person: BoardParticipant; quiet?: boolean }) {
  return (
    <span className={`event-groups__tag event-groups__tag--${person.attendance.toLowerCase()}${quiet ? " event-groups__visually-hidden" : ""}`}>
      {ATTENDANCE_LABEL[person.attendance]}
    </span>
  );
}

/**
 * One card in the 미배정 grid: 명함 비율 카드에 이름·참석 배지, 참석 막대, 소속 순서로 둔다(#496의 행 목록을 카드로
 * 되돌림 — 이름이 잘리지 않고 한눈에 훑기 쉽다). Pressing the card picks the person; the grip drags on touch.
 */
function PoolCard({
  person,
  slots,
  groups,
  showGroup,
  selectable,
  checked,
  dragging,
  onToggle,
  onStart,
}: {
  person: BoardParticipant;
  slots: AttendanceSlot[] | null;
  groups: Group[];
  showGroup: boolean;
  selectable: boolean;
  checked: boolean;
  dragging: boolean;
  onToggle: () => void;
  onStart: (event: ReactPointerEvent<HTMLElement>, fromGrip: boolean) => void;
}) {
  const label = participantLabel(person);
  const metaParts = [person.gender?.label, person.middleGroup, person.cell, showGroup ? groupName(groups, person.groupId) : null].filter(
    (part): part is string => Boolean(part),
  );
  // 새가족은 이름 칸 배지 대신 맨 아랫줄의 '새가족' 글씨를 살짝 강조해 보인다. 판정은 배지와 같은 person.newcomer이고,
  // 신청서 답이 "새가족"이라고 적히지 않았어도 새가족이면 '새가족' 조각을 성별 뒤에 끼워 강조한다.
  const meta = metaParts.map((text) => ({ text, strong: person.newcomer && text.includes("새가족") }));
  if (person.newcomer && !meta.some((part) => part.strong)) meta.splice(person.gender ? 1 : 0, 0, { text: "새가족", strong: true });
  // 참석 막대가 있으면 막대 색이 전체/부분을 말하니 글씨는 화면 읽기용으로만 둔다. 막대 색이 없으면(참석 칸 정보 없음·참석 칸 모름) 글씨가 유일한 표시다.
  const barShown = slots !== null && slots.length > 0 && person.slotIds !== null;
  const body = (
    <>
      <span className="event-groups__card-name">
        {selectable ? (
          <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`${label} 고르기`} />
        ) : null}
        <NamePill person={person} link={!selectable} showNewcomer={false} fit />
        <span className="event-groups__card-tools">
          {barShown ? <AttendanceTag person={person} quiet /> : null}
          {selectable ? <ApplicantDetailLink applicationId={person.applicationId} label={label} /> : null}
          {selectable ? <Grip label={`${label} 끌어서 옮기기`} onStart={(event) => onStart(event, true)} /> : null}
        </span>
      </span>
      {/* 막대가 없으면 막대 자리에 한 줄로 '참석 칸 모름 · 부분 참석'(또는 참석 글씨만) — 카드 높이가 다른 카드와 같다. */}
      <span className="event-groups__pool-slots">
        <AttendanceBar slots={slots} person={person} />
        {barShown ? null : (
          <>
            {slots !== null && slots.length > 0 ? <span className="event-groups__pool-slots-sep" aria-hidden="true">·</span> : null}
            <AttendanceTag person={person} />
          </>
        )}
      </span>
      <span className="event-groups__pool-meta">
        {meta.length > 0 ? (
          <span className="event-groups__meta">
            {meta.map((part, index) => (
              <Fragment key={index}>
                {index > 0 ? " · " : null}
                {part.strong ? <strong className="event-groups__pool-newcomer">{part.text}</strong> : part.text}
              </Fragment>
            ))}
          </span>
        ) : null}
      </span>
    </>
  );
  if (!selectable) return <div className="event-groups__pool-card event-groups__pool-card--card">{body}</div>;
  return (
    <label
      className={`event-groups__pool-card event-groups__pool-card--card event-groups__pool-card--selectable scene-press scene-press--row${checked ? " event-groups__pool-card--checked" : ""}${dragging ? " event-groups__pool-card--dragging" : ""}`}
      onPointerDown={(event) => onStart(event, false)}
    >
      {body}
    </label>
  );
}

/**
 * 조 크게 보기: 카드가 좁아 잘리는 이름·소속과 날짜별 참석 막대, 시간대별 인원을 한 창에 넓게 보여 준다.
 * 보기만 한다. 옮기기는 편성판, 조장·부조장은 조장 정하기에서 한다.
 */
function GroupDetailDialog({
  group,
  slots,
  members,
  genderOrder,
  onClose,
}: {
  group: Group;
  slots: AttendanceSlot[] | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  onClose: () => void;
}) {
  const gender = genderSummary(members, genderOrder);
  const attendance = attendanceCounts(members);
  return (
    <ConfirmDialog title={group.name} dismiss="닫기" onClose={onClose} scroll portrait>
      <div className="event-groups__detail">
        <SeparationGroupChip groupId={group.groupId} />
        <p className="event-groups__card-gender">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</p>
        {attendance.length > 0 ? (
          <div className="event-groups__card-pills">
            {attendance.map((item) => (
              <span key={item.value} className={`event-groups__pill event-groups__pill--${item.value.toLowerCase()}`}>
                {item.label} {item.count}
              </span>
            ))}
          </div>
        ) : null}
        {members.length === 0 ? (
          <p className="event-groups__card-empty">아직 조원이 없어요.</p>
        ) : (
          <div className="event-groups__detail-table">
            <SlotHeader slots={slots} />
            <ul className="event-groups__members" aria-label={`${group.name} 조원`}>
              {members.map((person) => {
                const meta = [person.gender?.label, person.cohort, person.middleGroup, person.cell].filter(Boolean);
                return (
                  <li key={person.participantId} className={`event-groups__member${person.leader ? " event-groups__member--leader" : ""}`}>
                    <span className="event-groups__member-lead event-groups__detail-lead">
                      {/* 배지 칸은 조장·부조장이 아니어도 비워 둔다: 모든 이름이 같은 세로줄에서 시작한다. */}
                      <span className="event-groups__detail-heart">
                        <RoleBadge person={person} />
                      </span>
                      <span className="event-groups__detail-name">
                        <NamePill person={person} compact />
                        {meta.length > 0 ? <span className="event-groups__meta">{meta.join(" · ")}</span> : null}
                      </span>
                    </span>
                    {slots && slots.length > 0 ? <AttendanceBar slots={slots} person={person} /> : <AttendanceTag person={person} />}
                  </li>
                );
              })}
            </ul>
            <SlotHeadcount slots={slots} members={members} />
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}

/**
 * 간단히 보기 (#942, #956)의 조 한 칸: 흰 카드에 조 이름(굵게)과 인원·성별(회색), 그 아래 조원 한 줄씩.
 * 조장·부조장은 맨 위에 둔다(보여 주는 순서만 바꾸고 저장된 순서는 그대로). 참석 막대·시간대별 인원·
 * 또래·크게 보기는 조별 카드에서 본다. 마우스로 이름을 끌어 다른 조나 같은 조의 다른 자리에 놓고, 조 이름
 * 줄을 끌어 조 순서를 바꾼다 (조별 카드와 같은 drop 규칙). 끌지 않고 누르면 인적사항이 뜬다.
 */
function OverviewCard({
  group,
  nextGroupId,
  members,
  genderOrder,
  editable,
  drag,
  over,
  onStartPerson,
  onStartGroup,
  onOpenPerson,
}: {
  group: Group;
  nextGroupId: string | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  editable: boolean;
  drag: DragItem | null;
  over: DragOver;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
  onStartGroup: (event: ReactPointerEvent<HTMLElement>) => void;
  onOpenPerson: (person: BoardParticipant, anchor: HTMLElement) => void;
}) {
  const headingId = `overview-${group.groupId}`;
  const gender = genderSummary(members, genderOrder);
  const shown = leadersFirst(members);
  const overHere = over?.kind === "group" && over.groupId === group.groupId;
  const groupSlot = drag?.kind === "group" && over?.kind === "group-slot" ? over.beforeGroupId : undefined;
  const cardClass = [
    "event-groups__overview-card",
    drag?.kind === "people" ? "event-groups__card--target" : "",
    overHere ? "event-groups__card--over" : "",
    drag?.kind === "group" && drag.groupId === group.groupId ? "event-groups__card--dragging" : "",
    groupSlot === group.groupId ? "event-groups__card--slot-before" : "",
    groupSlot === null && nextGroupId === null ? "event-groups__card--slot-after" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article
      className={cardClass}
      aria-labelledby={headingId}
      data-drop="group"
      data-group-card=""
      data-group-id={group.groupId}
      data-next-group-id={nextGroupId ?? ""}
    >
      <header
        className={`event-groups__overview-head${editable ? " event-groups__overview-head--drag" : ""}`}
        onPointerDown={editable ? onStartGroup : undefined}
      >
        <h3 id={headingId} className="event-groups__overview-title">
          {group.name}
        </h3>
        <SeparationGroupChip groupId={group.groupId} />
        <span className="event-groups__overview-size">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</span>
      </header>
      {shown.length > 0 ? (
        <ul className="event-groups__overview-members" aria-label={`${group.name} 조원`}>
          {shown.map((person, index) => {
            const moving = drag?.kind === "people" && drag.ids.includes(person.participantId);
            const dropBefore = overHere && over.beforeId === person.participantId;
            return (
              <li
                key={person.participantId}
                className={`event-groups__overview-member${moving ? " event-groups__member--dragging" : ""}${dropBefore ? " event-groups__member--drop-before" : ""}`}
                data-drop="member"
                data-group-id={group.groupId}
                data-participant-id={person.participantId}
                data-next-id={shown[index + 1]?.participantId ?? ""}
                onPointerDown={editable ? (event) => onStartPerson(event, person, false) : undefined}
              >
                <SimplePerson person={person} onOpen={onOpenPerson} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="event-groups__overview-empty">조원 없음</p>
      )}
    </article>
  );
}

/** 조장, 부조장, 나머지 순. 같은 무리 안에서는 저장된 순서를 지킨다. */
function leadersFirst(members: BoardParticipant[]): BoardParticipant[] {
  const rank = (person: BoardParticipant) => (person.leader ? 0 : person.deputy ? 1 : 2);
  return members.map((person, index) => ({ person, index })).sort((a, b) => rank(a.person) - rank(b.person) || a.index - b.index).map((item) => item.person);
}

/**
 * 간단히 보기의 사람 한 줄: 조장·부조장 배지, 이름(앞 점이 성별 색), 새가족 '새', 전체 참석이 아니면 작은 참석 pill.
 * 누르면(Enter·Space도) 인적사항이 뜬다. 진짜 button이 아니라 role=button인 것은, 마우스로 끌기가 button
 * 위에서는 시작되지 않기 때문이다(useBoardDrag). 끌고 난 뒤의 click은 끌기가 삼킨다.
 */
function SimplePerson({ person, onOpen }: { person: BoardParticipant; onOpen: (person: BoardParticipant, anchor: HTMLElement) => void }) {
  return (
    <span
      className="event-groups__simple-person scene-press scene-press--row"
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      onClick={(event) => onOpen(person, event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(person, event.currentTarget);
      }}
    >
      <RoleBadge person={person} />
      <NamePill person={person} compact link={false} />
      {person.attendance !== "FULL" ? (
        <span className={`event-groups__pill event-groups__pill--${person.attendance.toLowerCase()} event-groups__simple-attendance`}>
          {person.attendance === "WORSHIP_ONLY" ? "집회만" : "부분"}
          <span className="event-groups__visually-hidden"> 참석</span>
        </span>
      ) : null}
    </span>
  );
}

/** 간단히 보기의 미배정 참가자 (#956, Figma 272:1153 "미배정 참가자 N명"): 이름만 늘어놓는다. 0명이면 없다. */
function SimplePool({ people, onOpenPerson }: { people: BoardParticipant[]; onOpenPerson: (person: BoardParticipant, anchor: HTMLElement) => void }) {
  if (people.length === 0) return null;
  return (
    <section className="event-groups__simple-pool" aria-labelledby="groups-simple-pool-title">
      <h2 id="groups-simple-pool-title" className="event-groups__simple-pool-title">
        미배정 참가자 <span className="event-groups__simple-pool-count">{people.length.toLocaleString("ko-KR")}명</span>
      </h2>
      <ul className="event-groups__simple-pool-list" aria-label="미배정 참가자">
        {people.map((person) => (
          <li key={person.participantId} className="event-groups__simple-pool-item">
            <SimplePerson person={person} onOpen={onOpenPerson} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * 간단히 보기에서 누른 사람의 인적사항 (#956). Figma 참가자 상세 Drawer(272:953)의 머리(이름 굵게, 또래·성별
 * 한 줄, 상태 pill)와 라벨·값 줄을 작게 줄였다. 편성판이 가진 것에 더해 연락처만 창을 열 때 그 한 사람 것을
 * 묻는다(편성판은 전화를 싣지 않는다). 연락처를 볼 권한이 없으면 묻지 않고 줄도 없다. 불러오는 중에는 그 줄만
 * "…", 실패하거나 번호가 없으면 줄을 뺀다. 누른 이름 옆에 뜨고, Esc·바깥 누르기·닫기로 닫히며 닫으면 누른 이름으로 돌아간다.
 */
function PersonPopover({
  eventId,
  mayReadContact,
  person,
  groups,
  slots,
  anchor,
  onClose,
}: {
  eventId: string;
  mayReadContact: boolean;
  person: BoardParticipant;
  groups: Group[];
  slots: AttendanceSlot[] | null;
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const contact = useQuery({
    queryKey: queryKeys.groupContact(eventId, person.participantId),
    queryFn: ({ signal }) => getGroupContact(eventId, person.participantId, signal),
    enabled: mayReadContact,
    retry: false,
    // 같은 사람을 다시 열 때마다 서버가 감사 기록을 남기지 않게 잠시 그대로 쓴다.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const phone = contact.data?.phone ?? null;
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const gap = 8;
    const room = document.documentElement.clientWidth;
    // 휴대폰 하단 메뉴 막대: 창이 그 위로 겹치지 않게 아래쪽 한계를 올린다.
    const navSpace = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--operator-bottom-nav-space")) || 0;
    const floor = window.innerHeight - navSpace - gap;
    let left = rect.right + gap;
    let top = Math.max(gap, Math.min(rect.top, floor - height));
    if (left + width > room - gap) {
      left = rect.left - width - gap;
      if (left < gap) {
        // 옆에 둘 자리가 없으면(휴대폰) 이름 아래, 모자라면 위에 띄워 이름이 가려지지 않게 한다.
        left = Math.max(gap, Math.min(rect.left, room - width - gap));
        if (rect.bottom + gap + height <= floor) top = rect.bottom + gap;
        else top = Math.max(gap, rect.top - gap - height);
      }
    }
    setPlace({ left: left + window.scrollX, top: top + window.scrollY });
  }, [anchor, person.participantId, contact.isPending, phone]);

  useEffect(() => {
    panelRef.current?.focus();
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchor.contains(target)) return;
      onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      if (anchor.isConnected) anchor.focus();
    };
  }, [anchor]);

  const role = person.leader ? "조장" : person.deputy ? "부조장" : null;
  const where = person.groupId === null ? "미배정" : [groupName(groups, person.groupId), role].filter(Boolean).join(" · ");
  const belong = [person.middleGroup, person.cell].filter(Boolean).join(" · ");
  const sub = [person.cohort, person.gender?.label].filter(Boolean).join(" · ");
  const titleId = `person-${person.participantId}`;
  return createPortal(
    <div
      ref={panelRef}
      className="event-groups__person"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
    >
      <div className="event-groups__person-head">
        <h2 id={titleId} className="event-groups__person-name">
          {person.name}
        </h2>
        <button type="button" className="event-groups__toast-close" aria-label="닫기" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      </div>
      {sub ? <p className="event-groups__person-sub">{sub}</p> : null}
      <div className="event-groups__person-pills">
        <span className={`event-groups__pill event-groups__pill--${person.attendance.toLowerCase()}`}>{ATTENDANCE_LABEL[person.attendance]}</span>
        {person.newcomer ? <span className="event-groups__newcomer">새가족</span> : null}
      </div>
      <dl className="event-groups__person-facts">
        <div>
          <dt>조 배정</dt>
          <dd>{where}</dd>
        </div>
        {belong ? (
          <div>
            <dt>소속</dt>
            <dd>{belong}</dd>
          </div>
        ) : null}
        {mayReadContact && (contact.isPending || phone) ? (
          <div>
            <dt>연락처</dt>
            <dd aria-busy={contact.isPending || undefined}>
              {phone ? (
                <a className="event-groups__person-phone" href={`tel:${phone.replace(/[^0-9+]/g, "")}`}>
                  {phone}
                </a>
              ) : (
                <span className="event-groups__person-pending">…</span>
              )}
            </dd>
          </div>
        ) : null}
        {slots && slots.length > 0 ? (
          <div>
            <dt>참석 범위</dt>
            <dd className="event-groups__person-slots">
              <AttendanceBar slots={slots} person={person} />
              {person.attendance !== "FULL" && person.slotIds ? (
                <span className="event-groups__person-runs">{slotRunsText(slots, person.slotIds).replace(/^참석 /, "")}</span>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {person.applicationId ? (
        <p className="event-groups__person-foot">
          <ApplicantLink applicationId={person.applicationId} className="event-groups__person-link">
            신청 보기
          </ApplicantLink>
        </p>
      ) : null}
    </div>,
    document.body,
  );
}

function GroupCard({
  nextGroupId,
  drag,
  over,
  onStartPerson,
  onStartGroup,
  onStep,
  group,
  slots,
  members,
  genderOrder,
  first,
  last,
  editable,
  busy,
  selected,
  chosenCount,
  dim,
  renaming,
  onToggle,
  onSend,
  onRenameStart,
  onRenameCancel,
  onRename,
  onShift,
  onDelete,
  onExpand,
}: {
  group: Group;
  slots: AttendanceSlot[] | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  first: boolean;
  last: boolean;
  editable: boolean;
  busy: boolean;
  selected: ReadonlySet<string>;
  chosenCount: number;
  dim: (person: BoardParticipant) => boolean;
  renaming: boolean;
  onToggle: (participantId: string) => void;
  onSend: () => void;
  onRenameStart: () => void;
  onRenameCancel: () => void;
  onRename: (name: string) => void;
  onShift: (by: -1 | 1) => void;
  onDelete: () => void;
  onExpand: () => void;
  nextGroupId: string | null;
  drag: DragItem | null;
  over: DragOver;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
  onStartGroup: (event: ReactPointerEvent<HTMLElement>, fromGrip: boolean) => void;
  onStep: (person: BoardParticipant, by: -1 | 1) => void;
}) {
  const [draft, setDraft] = useState(group.name);
  const gender = genderSummary(members, genderOrder);
  const cohort = cohortItems(members);
  const cohortMean = cohortAverage(members);
  const attendance = attendanceCounts(members);
  const headingId = `group-${group.groupId}`;
  const peopleDrag = drag?.kind === "people";
  const overHere = over?.kind === "group" && over.groupId === group.groupId;
  const overEnd = overHere && over.beforeId === null;
  const groupSlot = drag?.kind === "group" && over?.kind === "group-slot" ? over.beforeGroupId : undefined;
  const cardClass = [
    "event-groups__card",
    peopleDrag ? "event-groups__card--target" : "",
    overHere ? "event-groups__card--over" : "",
    drag?.kind === "group" && drag.groupId === group.groupId ? "event-groups__card--dragging" : "",
    groupSlot === group.groupId ? "event-groups__card--slot-before" : "",
    groupSlot === null && nextGroupId === null ? "event-groups__card--slot-after" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article
      className={cardClass}
      aria-labelledby={headingId}
      data-drop="group"
      data-group-card=""
      data-group-id={group.groupId}
      data-next-group-id={nextGroupId ?? ""}
    >
      <header className="event-groups__card-head" onPointerDown={(event) => onStartGroup(event, false)}>
        <div className="event-groups__card-title-row">
          {editable ? (
            <Grip
              label={`${group.name} 조 끌어서 순서 바꾸기`}
              onStart={(event) => onStartGroup(event, true)}
              hint="조 순서는 메뉴의 앞으로·뒤로로도 바꿀 수 있어요"
            />
          ) : null}
          <h3 id={headingId} className="event-groups__card-title">
            {group.name}
          </h3>
          <SeparationGroupChip groupId={group.groupId} />
          <button
            type="button"
            className="event-groups__menu-button event-groups__expand-button"
            aria-label={`${group.name} 크게 보기`}
            title="크게 보기"
            onClick={onExpand}
          >
            <ExpandIcon />
          </button>
          {editable && !renaming ? (
            <RowMenu
              label={`${group.name} 조 메뉴`}
              trigger={{ className: "event-groups__menu-button event-groups__menu-button--more", content: "•••", labelled: true, align: "end" }}
              items={[
                {
                  label: "이름 바꾸기",
                  disabled: busy,
                  onSelect: () => {
                    setDraft(group.name);
                    onRenameStart();
                  },
                },
                { label: "앞으로 옮기기", disabled: busy || first, onSelect: () => onShift(-1) },
                { label: "뒤로 옮기기", disabled: busy || last, onSelect: () => onShift(1) },
                { label: "삭제", danger: true, disabled: busy, onSelect: onDelete },
              ]}
            />
          ) : null}
        </div>
        {/* 한 줄 요약: 인원 · 성별, 그 아래 참석 칩과 또래. 카드 머리 높이를 줄여 조원이 먼저 보이게 한다. */}
        <p className="event-groups__card-gender">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</p>
        {attendance.length > 0 ? (
          <div className="event-groups__card-pills">
            {attendance.map((item) => (
              <span key={item.value} className={`event-groups__pill event-groups__pill--${item.value.toLowerCase()}`}>
                {item.label} {item.count}
              </span>
            ))}
          </div>
        ) : null}
        {cohort.length > 0 ? (
          <p className="event-groups__card-dist">
            <span className="event-groups__card-dist-item">{cohortMean ? `평균 또래: ${cohortMean} /` : "또래:"}</span>{" "}
            {cohort.map((item, index) => (
              <span key={item}>
                {index > 0 ? " · " : null}
                <span className="event-groups__card-dist-item">{item}</span>
              </span>
            ))}
          </p>
        ) : null}
        {renaming ? (
          <form
            className="event-groups__rename"
            onSubmit={(submit) => {
              submit.preventDefault();
              onRename(draft);
            }}
          >
            <label className="event-groups__visually-hidden" htmlFor={`${headingId}-name`}>
              {group.name} 새 이름
            </label>
            <input
              id={`${headingId}-name`}
              className="event-groups__input"
              value={draft}
              maxLength={GROUP_NAME_MAX}
              autoFocus
              onChange={(change) => setDraft(change.target.value)}
              onKeyDown={(key) => {
                if (key.key === "Escape") onRenameCancel();
              }}
            />
            <Button type="submit" variant="primary" size={32} disabled={busy}>
              저장
            </Button>
            <Button type="button" variant="tertiary" size={32} onClick={onRenameCancel}>
              취소
            </Button>
          </form>
        ) : null}
      </header>
      {members.length === 0 ? (
        <p className="event-groups__card-empty">아직 조원이 없어요.</p>
      ) : (
        <>
        <div className="event-groups__roster">
        <SlotHeader slots={slots} lead="이름" />
        <ul className="event-groups__members" aria-label={`${group.name} 조원`}>
          {members.map((person, index) => {
            const label = participantLabel(person);
            const checked = selected.has(person.participantId);
            const moving = drag?.kind === "people" && drag.ids.includes(person.participantId);
            const dropBefore = overHere && over.beforeId === person.participantId;
            return (
              <li
                key={person.participantId}
                className={`event-groups__member${dim(person) ? " event-groups__member--dim" : ""}${checked ? " event-groups__member--checked" : ""}${moving ? " event-groups__member--dragging" : ""}${dropBefore ? " event-groups__member--drop-before" : ""}${person.leader ? " event-groups__member--leader" : ""}`}
                data-drop="member"
                data-group-id={group.groupId}
                data-participant-id={person.participantId}
                data-next-id={members[index + 1]?.participantId ?? ""}
                title={`${ATTENDANCE_LABEL[person.attendance]}${person.gender ? ` · ${person.gender.label}` : ""}`}
                onPointerDown={(event) => onStartPerson(event, person, false)}
              >
                <span className="event-groups__member-lead">
                  {editable ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggle(person.participantId)}
                      aria-label={`${label} 고르기`}
                    />
                  ) : null}
                  {editable ? (
                    <Grip
                      label={`${label} 순서 옮기기`}
                      hint="위아래 화살표로 조 안 순서를 바꿔요"
                      onStart={(event) => onStartPerson(event, person, true)}
                      onKeyDown={(key) => {
                        if (key.key === "ArrowUp" || key.key === "ArrowDown") {
                          key.preventDefault();
                          onStep(person, key.key === "ArrowUp" ? -1 : 1);
                        }
                      }}
                    />
                  ) : null}
                  <RoleBadge person={person} compact />
                  <NamePill person={person} compact fit />
                </span>
                {slots && slots.length > 0 ? <AttendanceBar slots={slots} person={person} /> : <AttendanceTag person={person} />}
              </li>
            );
          })}
        </ul>
        </div>
        </>
      )}
      {/* 끌어 놓는 칸과 "고른 사람 보내기"는 같은 자리·같은 높이다. 사람을 고를 때 카드 높이가 바뀌어 화면이 흔들리지 않게 한다. */}
      {editable ? (
        <div
          className={`event-groups__drop-end${peopleDrag ? " event-groups__drop-end--active" : ""}${overEnd ? " event-groups__drop-end--over" : ""}${chosenCount > 0 && !peopleDrag ? " event-groups__drop-end--send" : ""}`}
          data-drop="group"
          data-group-id={group.groupId}
        >
          {chosenCount > 0 && !peopleDrag ? (
            <Button type="button" variant="secondary" size={32} className="event-groups__send" disabled={busy} onClick={onSend}>
              고른 {chosenCount}명 이 조로 보내기
            </Button>
          ) : (
            <span aria-hidden="true">+ 여기로 끌어서 추가</span>
          )}
        </div>
      ) : null}
      <SlotHeadcount slots={slots} members={members} compact />
    </article>
  );
}

/** Figma 1325:5581 shape: title, one line of context, a tinted box of what changes, 취소 · primary. */
function PublishDialog({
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
  const publication = board.publication;
  const first = publication.lastPublishedAt === null;
  const unchanged = !first && !publication.hasUnpublishedChanges;
  const count = (value: number) => value.toLocaleString("ko-KR");
  const unassigned = state.unassigned ?? publication.unassignedCount;
  return (
    <ConfirmDialog
      title={state.unassigned !== null ? `미배정 ${count(unassigned)}명을 두고 공개할까요?` : "참가자에게 조 편성을 공개할까요?"}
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
            `아직 조가 없는 참가자 ${count(unassigned)}명은 내 조 화면에서 “아직 조가 정해지지 않았어요”로 보여요. 나중에 배정하고 다시 공개할 수 있어요.`,
          )}
        </p>
      ) : (
        <p>
          {sentenceLines(
            "참가자는 조 이름과 조장 이름을 볼 수 있어요. “조원 명단 공개”를 켜면 같은 조 사람도 보여요. 조장은 조원의 도착 여부, 신청 답, 연락처를 볼 수 있어요.",
          )}
        </p>
      )}
      <div className="event-groups__publish-box">
        <p className="event-groups__publish-box-title">{first ? "처음 공개" : unchanged ? "바뀐 내용 없음" : "이번에 바뀌는 내용"}</p>
        <ul className="event-groups__publish-list" aria-label="공개되는 내용">
          <li>조가 바뀌는 사람 {count(publication.changedParticipantCount)}명</li>
          <li>바뀐 조 {count(publication.groupChanges)}개</li>
          <li>미배정 {count(unassigned)}명</li>
        </ul>
        {unchanged ? <p className="event-groups__publish-box-note">지금 참가자에게 보이는 조 편성과 같아요.</p> : null}
      </div>
    </ConfirmDialog>
  );
}

/** The one line under the head (#496): unpublished changes first, otherwise when it was last published. */
function publicationHint(board: GroupBoard): string | null {
  const { lastPublishedAt, lastPublishedByDisplayName } = board.publication;
  if (showsUnpublished(board.eventStatus, board.publication)) return "참가자에게 아직 공개하지 않은 변경이 있어요.";
  if (!lastPublishedAt) return null;
  return `마지막 공개 ${formatPublishedAt(lastPublishedAt)}${lastPublishedByDisplayName ? ` · ${lastPublishedByDisplayName}` : ""}.`;
}

function ConflictPanel({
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
  return (
    <div className="event-groups__conflict" role="alert">
      <p className="event-groups__conflict-title">
        {sentenceLines("다른 운영자가 먼저 바꾼 사람이 있어 아무것도 저장하지 않았어요. 최신 편성판을 다시 불러왔어요.")}
      </p>
      <ul className="event-groups__conflict-list" aria-label="먼저 바뀐 사람">
        {report.items.map((item) => (
          <li key={item.participantId}>
            <strong>{item.label}</strong> — 내가 본 조 {item.seenName} → 지금 {groupName(groups, item.currentGroupId)}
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

function blockedReason(status: LifecycleStatus, mayWrite: boolean, permissionsPending: boolean): string | null {
  if (status === "ENDED") return "종료된 행사라 조 편성을 바꿀 수 없어요. 편성판은 볼 수 있어요.";
  if (status === "ARCHIVED") return "보관된 행사라 조 편성을 바꿀 수 없어요. 편성판은 볼 수 있어요.";
  if (permissionsPending) return null;
  if (!mayWrite) return "조 편성 권한이 없어 편성판만 볼 수 있어요. 행사 Owner에게 권한을 요청해 주세요.";
  return null;
}

function commonFailure(error: unknown): string | null {
  if (isApiError(error, "EVENT_ENDED")) return "종료된 행사라 저장하지 않았어요.";
  if (isApiError(error, "EVENT_ARCHIVED")) return "보관된 행사라 저장하지 않았어요.";
  if (isApiError(error, "FORBIDDEN")) return "조 편성 권한이 없어 저장하지 않았어요.";
  if (isApiError(error, "NETWORK_ERROR", "UNEXPECTED") || (isApiError(error) && error.status >= 500)) {
    return "결과를 확인하지 못했어요. 편성판을 다시 불러왔으니 반영됐는지 확인해 주세요.";
  }
  return null;
}

function poolTitle(assignment: AssignmentFilter): string {
  if (assignment === "unassigned") return "미배정 참가자";
  if (assignment === "assigned") return "배정된 참가자";
  return "참가자";
}

function poolEmpty(filters: GroupFilters, total: number): string {
  if (total === 0) return "아직 신청한 참가자가 없어요.";
  if (filters.assignment === "unassigned" && !hasAnswerFilter(filters)) return "모두 조에 배정했어요.";
  return "조건에 맞는 참가자가 없어요.";
}
