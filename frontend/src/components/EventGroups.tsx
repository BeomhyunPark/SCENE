import {
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { showsUnpublished } from "./boardPublication";
import { withJosa } from "./josa";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import {
  getGroupBoard,
  resetGroups,
  type AutoOptions,
  type BoardParticipant,
  type Group,
  type GroupBoard,
} from "../api/groups";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, LeaderIcon, PlusIcon } from "./Icon";
import { LeadingIconButton } from "./IconButton";
import { useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";
import { Select } from "./Select";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { eventContext } from "./eventFormat";
import { SlotLegend } from "./GroupAttendance";
import {
  EMPTY_FILTERS,
  filterOptions,
  groupName,
  hasAnswerFilter,
  isDefaultGroupName,
  matchesAnswers,
  matchesFilters,
  membersOf,
  type GroupFilters,
} from "./groupBoardView";
import { draggedPeople } from "./groupDrop";
import { GroupRosterSwitch } from "./GroupRosterSwitch";
import { useGroupsView, type GroupsView } from "./groupsView";
import { GroupAutoAssign } from "./GroupAutoAssign";
import { GroupAutoOptionsDialog } from "./GroupAutoOptions";
import { SeparationWarningsProvider } from "./GroupSeparationWarnings";
import { GroupLeaderSheet } from "./GroupLeaderSheet";
import { AssignmentResetDialog, type ResetChoice } from "./AssignmentReset";
import { autoAssignGroups, autoAssignMessage, leadersReady } from "../api/groupAutoAssign";
import { OperatorShell } from "./OperatorShell";
import { useBoardDrag } from "./useBoardDrag";
import { participantLabel } from "./participantLabel";
import "./EventGroups.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { PageHead } from "./BoardParts";
import { blockedReason, poolTitle, publicationHint } from "./boardText";
import { leadersFirst } from "./groupMembers";
import { Filters } from "./GroupFilters";
import { PoolCard } from "./GroupPoolCard";
import { GroupDetailDialog } from "./GroupDetailDialog";
import { OverviewCard, SimplePool } from "./GroupOverview";
import { PersonPopover } from "./GroupPersonPopover";
import { GroupCard } from "./GroupCard";
import { PublishDialog } from "./GroupPublishDialog";
import { ConflictPanel } from "./GroupConflictPanel";
import { WORDS, useGroupBoardWrite } from "./groupBoardWrite";
import { useGroupSelection } from "./groupSelection";
import { useGroupEdits } from "./groupEdits";
import { useGroupPublish } from "./groupPublish";
import { dragAnnouncement, useGroupMoves } from "./groupMoves";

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
            <PageHead label="편성 현황" slot="publish" context={context} chip={null} primary={null} />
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
  const saving = useGroupBoardWrite(eventId);
  const { busy, notice, setNotice, conflict, setConflict, reload, write } = saving;
  const [filters, setFilters] = useState<GroupFilters>(EMPTY_FILTERS);
  const { selected, setSelected, toggle, selectAll } = useGroupSelection();
  const [target, setTarget] = useState<string>("");
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoChoosing, setAutoChoosing] = useState(false);
  const refreshCredits = useRefreshAiCredits(eventId);
  const { renaming, setRenaming, deleting, setDeleting, create, rename, remove, shift } = useGroupEdits({ eventId, board, saving });
  const { publishing, setPublishing, publish } = useGroupPublish({ eventId, board, saving });
  const [resetting, setResetting] = useState(false);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [leaderSheet, setLeaderSheet] = useState(false);
  const [view, setView] = useGroupsView();
  const overview = view === "overview";
  // 간단히 보기에서 이름을 눌러 연 인적사항 (#956). 사람이 편성판에서 사라지면 닫힌다.
  const [personCard, setPersonCard] = useState<{ participantId: string; anchor: HTMLElement } | null>(null);
  const pageSize = usePageSize();

  const blocked = blockedReason(WORDS, board.eventStatus, mayWrite, permissionsPending);
  const editable = !blocked && mayWrite;
  const { move, dropPeople, step, dropGroup } = useGroupMoves({ eventId, board, editable, saving, setSelected });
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
      {/* Figma의 주 버튼 자리("변경 영향 확인")에 공개를 둔다. 영향은 공개 확인 창에서 보여 준다. */}
      <PageHead
        label="편성 현황"
        slot="publish"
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
          ready={leadersReady(board.groups, people)}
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

function poolEmpty(filters: GroupFilters, total: number): string {
  if (total === 0) return "아직 신청한 참가자가 없어요.";
  if (filters.assignment === "unassigned" && !hasAnswerFilter(filters)) return "모두 조에 배정했어요.";
  return "조건에 맞는 참가자가 없어요.";
}
