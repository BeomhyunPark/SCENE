import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { showsUnpublished } from "./boardPublication";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getForm, listForms } from "../api/forms";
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
import { EventScreen } from "./EventScreen";
import { eventContext } from "./eventFormat";
import { SlotLegend } from "./GroupAttendance";
import {
  EMPTY_FILTERS,
  askedFilters,
  type AskedFilters,
  filterOptions,
  groupName,
  hasAnswerFilter,
  matchesAnswers,
  matchesFilters,
  membersOf,
  type GroupFilters,
} from "./groupBoardView";
import { canDeal, dealIn } from "./groupDeal";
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
import { useBoardDrag, useStableHandler } from "./useBoardDrag";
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
import { useGroupPages } from "./groupPages";
import { GroupDeleteDialog } from "./GroupDeleteDialog";
import { useWords } from "./eventWordsContext";
import { josa, sayer, type EventWords } from "../api/eventWords";
import { useSay } from "./eventWordsContext";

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
  const w = useWords();
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const board = useQuery({
    queryKey: queryKeys.groupBoard(eventId),
    queryFn: ({ signal }) => getGroupBoard(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  // 수련회·종류 없는 행사는 묻지 않고, 다른 종류만 신청서 설정을 읽는다.
  const typed = Boolean(event.eventType) && event.eventType !== "RETREAT";
  const forms = useQuery({
    queryKey: queryKeys.forms(eventId, 0),
    queryFn: () => listForms(eventId, { page: 0, size: 20 }),
    enabled: typed,
  });
  const formId = forms.data?.items[0]?.formId ?? "";
  const form = useQuery({
    queryKey: queryKeys.form(eventId, formId),
    queryFn: () => getForm(eventId, formId),
    enabled: typed && Boolean(formId),
  });
  const asked = askedFilters(event.eventType, form.data?.setup);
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
  const context = eventContext(event);

  return (
    <OperatorShell
      title={`${w.group} 편성`}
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
              asked={asked}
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
                {sentenceLines(`${w.group} 편성을 볼 권한이 없어요. 행사 Owner에게 ${w.group} 편성 권한을 요청해 주세요.`)}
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

function Board({
  eventId,
  asked,
  context,
  board,
  fetching,
  mayWrite,
  mayUpdateEvent,
  mayReadContact,
  permissionsPending,
}: {
  eventId: string;
  asked: AskedFilters;
  context: string;
  board: GroupBoard;
  fetching: boolean;
  mayWrite: boolean;
  mayUpdateEvent: boolean;
  mayReadContact: boolean;
  permissionsPending: boolean;
}) {
  const t = useSay();
  const w = useWords();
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
  const [expanded, setExpanded] = useState<string | null>(null);
  const [leaderSheet, setLeaderSheet] = useState(false);
  const [view, setView, showView] = useGroupsView();
  const boardRef = useRef<HTMLElement>(null);
  // 방금 끝난 자동 편성: 그때 미배정이던 사람과 그때의 편성판. 새 편성판이 그려지면 한 번만 날아간다.
  const [deal, setDeal] = useState<{ waiting: ReadonlySet<string>; boardVersion: number } | null>(null);
  const dealtRef = useRef<typeof deal>(null);
  useLayoutEffect(() => {
    if (!deal || dealtRef.current === deal || deal.boardVersion === board.boardVersion || !boardRef.current) return;
    dealtRef.current = deal;
    boardRef.current.scrollIntoView?.({ block: "start", behavior: "instant" });
    void dealIn(boardRef.current, deal.waiting).then(() => showView("cards"));
  }, [deal, board.boardVersion, showView]);
  const overview = view === "overview";
  // 간단히 보기에서 이름을 눌러 연 인적사항 (#956). 사람이 편성판에서 사라지면 닫힌다.
  const [personCard, setPersonCard] = useState<{ participantId: string; anchor: HTMLElement } | null>(null);

  const blocked = blockedReason({ ...WORDS, subject: t(WORDS.subject) }, board.eventStatus, mayWrite, permissionsPending);
  const editable = !blocked && mayWrite;
  const { move, dropPeople, step, dropGroup } = useGroupMoves({ eventId, board, editable, saving, setSelected });
  const people = board.participants;
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const chosen = [...selected].filter((id) => byId.has(id));
  const options = useMemo(() => filterOptions(people, t), [people, t]);
  const pool = people.filter((person) => matchesFilters(person, filters));
  const dimming = hasAnswerFilter(filters);
  const dim = useCallback((person: BoardParticipant) => dimming && !matchesAnswers(person, filters), [dimming, filters]);
  const membersByGroup = useMembersByGroup(people, board.groups);
  const assigned = people.filter((person) => person.groupId !== null).length;
  // 초기화의 "조장·부조장은 남기기"가 남기는 사람 수 (DEC-112).
  const leaderCount = people.filter((person) => (person.leader || person.deputy) && person.groupId !== null).length;

  const { setPage, pageSize, pages, current, shown } = useGroupPages(board.groups);
  const shownIds = new Set(shown.map((group) => group.groupId));
  const hiddenGroups = board.groups.length - shown.length;
  const hiddenAssigned = people.filter((person) => person.groupId !== null && !shownIds.has(person.groupId)).length;

  /** 편성 초기화: empties the working copy in one request; the result is one line in the notice slot. */
  async function reset(choice: ResetChoice) {
    setSelected(new Set());
    await write(
      async () => {
        const result = await resetGroups(eventId, { expectedBoardVersion: board.boardVersion, ...choice });
        if (result.unassigned === 0 && result.deletedGroups === 0) return { tone: "info", text: "비울 것이 없어요." };
        const people = result.unassigned > 0 ? `${result.unassigned.toLocaleString("ko-KR")}명을 미배정으로 뺐어요.` : null;
        const groups = result.deletedGroups > 0 ? `${w.group} ${result.deletedGroups.toLocaleString("ko-KR")}개를 지웠어요.` : null;
        return [people, groups].filter(Boolean).join(" ");
      },
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 먼저 바꿔서 초기화하지 않았어요. 최신 상태를 확인하고 다시 눌러 주세요."
          : "초기화하지 못했어요. 다시 시도해 주세요.",
    );
    setResetting(false);
  }

  /**
   * 자동 편성 (DEC-103): fills the working copy; the operator edits and publishes as before. 모든 조가 보이는 간단히
   * 보기에서 새로 배정된 사람이 한 장씩 자기 조로 날아간 뒤, 보던 조별 카드로 돌아온다(groupDeal). 이 단추는 조별 카드에만 있다.
   */
  async function autoAssign(options: AutoOptions) {
    const waiting = new Set(people.filter((person) => person.groupId === null).map((person) => person.participantId));
    let placed = 0;
    setAutoRunning(true);
    await write(
      async () => {
        const result = await autoAssignGroups(eventId, board.boardVersion, options);
        placed = result.placed;
        return autoAssignMessage(result, sayer(w));
      },
      (error) =>
        isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 편성판을 바꿨어요. 다시 눌러 주세요."
          : isApiError(error, "INVALID_STATE_TRANSITION")
            ? `${w.group}마다 ${josa(w.leader, "을")} 먼저 정해 주세요.`
            : "나누지 못했어요. 다시 시도해 주세요.",
    );
    if (placed > 0) setSelected(new Set());
    if (placed > 0 && canDeal()) {
      showView("overview");
      setDeal({ waiting, boardVersion: board.boardVersion });
    }
    setAutoRunning(false);
    setAutoChoosing(false);
    refreshCredits();
  }

  const { drag, start, ghostRef } = useBoardDrag({
    onDropPeople: dropPeople,
    onDropGroup: dropGroup,
    onPage: (dir) => setPage((value) => Math.min(Math.max(value + dir, 0), pages - 1)),
  });
  const over = drag?.over ?? null;

  // 카드와 줄은 memo다(#1169). 넘기는 콜백은 한 번만 만들고, 부를 때 지금 값을 읽는다.
  const startPerson = useStableHandler((event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => {
    if (!editable || busy) return;
    const ids = draggedPeople(person.participantId, selected, people);
    const label = ids.length === 1 ? participantLabel(person) : `${participantLabel(person)} 외 ${ids.length - 1}명`;
    start(event, { kind: "people", ids, label }, fromGrip);
  });
  const startGroup = useStableHandler((event: ReactPointerEvent<HTMLElement>, group: Group, fromGrip: boolean) => {
    if (!editable || busy) return;
    start(event, { kind: "group", groupId: group.groupId, label: group.name }, fromGrip);
  });
  const onToggle = useStableHandler(toggle);
  const onStep = useStableHandler(step);
  const onSend = useStableHandler((group: Group) => void move(group.groupId, chosen));
  const onRenameStart = useStableHandler((group: Group) => setRenaming(group));
  const onRenameCancel = useStableHandler(() => setRenaming(null));
  const onRename = useStableHandler((group: Group, name: string) => rename(renaming?.groupId === group.groupId ? renaming : group, name));
  const onShift = useStableHandler((group: Group, by: -1 | 1) => {
    shift(group, by);
    const moved = board.groups.indexOf(group) + by;
    if (Math.floor(moved / pageSize) !== current) setPage(Math.floor(moved / pageSize));
  });
  const onDelete = useStableHandler((group: Group) => setDeleting(group));
  const onExpand = useStableHandler((group: Group) => setExpanded(group.groupId));

  /** 끌기 상태 중 카드 하나에 닿는 것만. 포인터가 다른 카드 위를 지날 때 이 값은 그대로라 카드가 다시 그려지지 않는다. */
  const dragItem = drag?.item ?? null;
  const movingIds = dragItem?.kind === "people" ? dragItem.ids : null;
  const groupSlot = dragItem?.kind === "group" && over?.kind === "group-slot" ? over.beforeGroupId : undefined;
  const cardDrag = (group: Group, nextGroupId: string | null) => ({
    peopleDrag: dragItem?.kind === "people",
    movingIds,
    cardDragging: dragItem?.kind === "group" && dragItem.groupId === group.groupId,
    dropBefore: over?.kind === "group" && over.groupId === group.groupId ? over.beforeId : undefined,
    slotBefore: groupSlot === group.groupId,
    slotAfter: groupSlot === null && nextGroupId === null,
  });

  const hint = publicationHint(board);
  const targetId = target && board.groups.some((group) => group.groupId === target) ? target : "";
  const rangeText =
    board.groups.length === 0
      ? `아직 ${josa(w.group, "가")} 없어요`
      : overview
        ? `전체 ${board.groups.length}개 ${w.group}`
        : `전체 ${board.groups.length}개 ${w.group} 중 ${
          shown.length === 1 ? current * pageSize + 1 : `${current * pageSize + 1}–${current * pageSize + shown.length}`
        }번째${
          hiddenGroups > 0 ? ` · 나머지 ${hiddenGroups}개 ${w.group}에 ${hiddenAssigned}명 배정` : ""
        }`;

  /** 보기를 바꾸면 고른 사람은 풀어 둔다: 간단히 보기에는 체크 칸이 없어 고른 줄 모르고 함께 끌게 된다. */
  function changeView(next: GroupsView) {
    setDeal(null);
    if (next === view) return;
    setSelected(new Set());
    setView(next);
  }

  /** 같은 사람을 다시 누르면 닫는다. */
  const openPerson = useStableHandler((person: BoardParticipant, anchor: HTMLElement) => {
    setPersonCard((current) => (current?.participantId === person.participantId ? null : { participantId: person.participantId, anchor }));
  });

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
        ref={boardRef}
        className={`event-groups__board${deal ? " event-groups__board--dealt" : ""}`}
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
                  ["cards", `${w.group}별 카드`],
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
              <ButtonGroup label={`${w.group} 도구`}>
                {/* 조장 정하기 (DEC-112): 조장을 여러 명 임명하면 조가 하나씩 생긴다. 조장·부조장은 여기서만 바꾼다. */}
                <LeadingIconButton type="button" icon={<LeaderIcon />} disabled={busy} onClick={() => setLeaderSheet(true)}>
                  {t`조장 정하기`}
                </LeadingIconButton>
                {/* 조 추가는 맨 뒤 자리 번호의 조를 바로 만든다. 이름은 조 메뉴의 이름 바꾸기로 고친다 (#890, #1098). */}
                <LeadingIconButton type="button" icon={<PlusIcon />} aria-label={`${w.group} 추가`} disabled={busy} onClick={create}>
                  {t`조 추가`}
                </LeadingIconButton>
              </ButtonGroup>
            ) : null}
          </div>
        </div>
        {board.groups.length > 0 && !overview ? <SlotLegend slots={board.slots} /> : null}
        {board.groups.length === 0 ? (
          <p className="event-groups__empty">
            {editable ? `'${w.leader} 정하기'에서 ${josa(w.leader, "을")} 임명하면 ${josa(w.group, "를")} 만들어요.` : `아직 만든 ${josa(w.group, "가")} 없어요.`}
          </p>
        ) : overview ? (
          <ol className="event-groups__overview" aria-label={`모든 ${w.group}`}>
            {board.groups.map((group, index) => {
              const nextGroupId = board.groups[index + 1]?.groupId ?? null;
              return (
                <li key={group.groupId}>
                  <OverviewCard
                    group={group}
                    nextGroupId={nextGroupId}
                    members={membersByGroup.get(group.groupId)!.stored}
                    genderOrder={options.gender}
                    editable={editable}
                    {...cardDrag(group, nextGroupId)}
                    onStartPerson={startPerson}
                    onStartGroup={startGroup}
                    onOpenPerson={openPerson}
                  />
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="event-groups__grid-wrap">
          {/* 조 넘기기는 카드 양옆에 뜬 화살표로 한다(다른 편성 앱처럼). 끌고 있을 때는 그 자리가 넘김 칸이 된다. */}
          {board.groups.length > pageSize && !drag ? (
            <div className="event-groups__pager" role="group" aria-label={`${w.group} 넘겨 보기`}>
              <button
                type="button"
                className="event-groups__side-arrow event-groups__side-arrow--prev"
                aria-label={`이전 ${w.group}`}
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                className="event-groups__side-arrow event-groups__side-arrow--next"
                aria-label={`다음 ${w.group}`}
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRightIcon />
              </button>
            </div>
          ) : null}
          {drag && current > 0 ? (
            <div className="event-groups__page-zone event-groups__page-zone--prev" data-drop="page" data-dir="-1" aria-hidden="true">
              {t`‹ 이전 조`}
            </div>
          ) : null}
          {drag && current < pages - 1 ? (
            <div className="event-groups__page-zone event-groups__page-zone--next" data-drop="page" data-dir="1" aria-hidden="true">
              {t`다음 조 ›`}
            </div>
          ) : null}
          <ol className="event-groups__grid" style={{ ["--groups-per-page" as string]: pageSize }}>
            {shown.map((group) => {
              const index = board.groups.indexOf(group);
              const nextGroupId = board.groups[index + 1]?.groupId ?? null;
              return (
                <li key={group.groupId}>
                  <GroupCard
                    nextGroupId={nextGroupId}
                    {...cardDrag(group, nextGroupId)}
                    onStartPerson={startPerson}
                    onStartGroup={startGroup}
                    onStep={onStep}
                    group={group}
                    slots={board.slots}
                    members={membersByGroup.get(group.groupId)!.shown}
                    genderOrder={options.gender}
                    first={index === 0}
                    last={index === board.groups.length - 1}
                    editable={editable}
                    busy={busy}
                    selected={selected}
                    chosenCount={chosen.filter((id) => byId.get(id)?.groupId !== group.groupId).length}
                    dim={dim}
                    renaming={renaming?.groupId === group.groupId}
                    onToggle={onToggle}
                    onSend={onSend}
                    onRenameStart={onRenameStart}
                    onRenameCancel={onRenameCancel}
                    onRename={onRename}
                    onShift={onShift}
                    onDelete={onDelete}
                    onExpand={onExpand}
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
                {drag?.item.kind === "people" ? "여기에 놓으면 미배정으로 빠져요" : `${josa(w.group, "로")} 끌어 놓거나, 이름을 눌러 고른 뒤 ${josa(w.group, "로")} 보내요`}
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
          <Filters filters={filters} options={options} asked={asked} onChange={setFilters} />
          {pool.length === 0 ? (
            <p className="event-groups__muted">{poolEmpty(filters, people.length, w)}</p>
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
                    onToggle={onToggle}
                    onStart={startPerson}
                  />
                </li>
              ))}
            </ul>
          )}
          {board.withdrawn.length > 0 ? (
            <div className="event-groups__withdrawn">
              <h3 className="event-groups__subtitle">신청 취소 · 이전 {w.group} {board.withdrawn.length}명</h3>
              <p className="event-groups__muted">{sentenceLines(`신청을 취소해 ${w.group}별 인원에서 빠진 사람이에요. 다른 ${josa(w.group, "로")}는 옮길 수 없어요.`)}</p>
              <ul className="event-groups__withdrawn-list" aria-label="신청 취소">
                {board.withdrawn.map((person) => (
                  <li key={person.participantId} className="event-groups__withdrawn-row">
                    <span>
                      {person.name}
                      <span className="event-groups__meta"> · 이전 {w.group} {groupName(board.groups, person.groupId)}</span>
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
            {t`보낼 조`}
          </label>
          <Select
            id="groups-target"
            className="event-groups__select"
            value={targetId}
            options={[{ value: "", label: `보낼 ${w.group} 고르기` }, ...board.groups.map((group) => ({ value: group.groupId, label: group.name }))]}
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
        {drag ? dragAnnouncement(drag.item, drag.over, board, t) : ""}
      </p>
      {drag ? (
        <div className="event-groups__ghost" ref={ghostRef} aria-hidden="true">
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
        <GroupDeleteDialog deleting={deleting} board={board} busy={busy} onClose={() => setDeleting(null)} onDelete={() => remove(deleting)} />
      ) : null}
    </>
  );
}

/**
 * 조마다 조원(저장된 순서 `stored`, 조장·부조장을 앞에 둔 `shown`). 판을 다시 읽어도 조원이 그대로인 조는 앞의 배열을 그대로
 * 돌려줘, 사람을 옮긴 뒤에는 바뀐 조의 카드만 다시 그려진다(#1169). 사람 객체가 새로 오면(다시 읽기) 새 배열이 된다.
 */
function useMembersByGroup(people: BoardParticipant[], groups: Group[]): Members {
  // 앞 렌더의 값을 state에 두고 입력이 바뀐 렌더에서 고쳐 쓴다(React 문서의 "이전 렌더의 정보 저장" 방식).
  const [cache, setCache] = useState(() => ({ people, groups, members: membersByGroup(people, groups, null) }));
  if (cache.people === people && cache.groups === groups) return cache.members;
  const next = { people, groups, members: membersByGroup(people, groups, cache.members) };
  setCache(next);
  return next.members;
}

type Members = Map<string, { stored: BoardParticipant[]; shown: BoardParticipant[] }>;

function membersByGroup(people: BoardParticipant[], groups: Group[], previous: Members | null): Members {
  const next: Members = new Map();
  for (const group of groups) {
    const stored = membersOf(people, group.groupId);
    const before = previous?.get(group.groupId);
    const same = before !== undefined && before.stored.length === stored.length && before.stored.every((person, index) => person === stored[index]);
    next.set(group.groupId, same ? before : { stored, shown: leadersFirst(stored) });
  }
  return next;
}

function poolEmpty(filters: GroupFilters, total: number, w: EventWords): string {
  if (total === 0) return "아직 신청한 참가자가 없어요.";
  if (filters.assignment === "unassigned" && !hasAnswerFilter(filters)) return `모두 ${w.group}에 배정했어요.`;
  return "조건에 맞는 참가자가 없어요.";
}
