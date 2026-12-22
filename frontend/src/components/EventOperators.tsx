import { withJosa } from "./josa";
import { sentenceLines } from "./sentenceLines";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import { enabledFeatures } from "../api/eventFeatures";
import type { EventDetail, EventType } from "../api/events";
import {
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  type InvitationRole,
  type IssuedInvitation,
  type PendingInvitation,
} from "../api/invitations";
import {
  addOperator,
  changeOperatorRole,
  listOperators,
  removeOperator,
  type AddOperatorRole,
  type EventOperator,
} from "../api/operators";
import { setEventName } from "../api/ownName";
import { getMe } from "../api/session";
import { listSpaceMembers } from "../api/spaceInvitations";
import {
  createTeam,
  deleteTeam,
  listTeams,
  moveOperatorToTeam,
  placementOf,
  renameTeam,
  UNASSIGNED,
  type Placement,
  type Team,
} from "../api/teams";
import type { ItemPage } from "../api/types";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { EditableName } from "./EditableName";
import { CopyButton } from "./CopyButton";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { isInvitableEmail } from "./inviteEmail";
import { EventScreen } from "./EventScreen";
import { formatSubmittedAt, operatorRoleLabel } from "./eventFormat";
import { OperatorPermissionDialog, PermissionSummary } from "./OperatorPermissionEditor";
import { useEventFeatures } from "./useEventFeatures";
import { roleSummary } from "./operatorPermissions";
import { OperatorShell } from "./OperatorShell";
import { RowMenu, type RowMenuItem } from "./RowMenu";
import { Select } from "./Select";
import { useEventOwner } from "./useEventOwner";
import "./EventHome.css";
import { RetryButton } from "./RetryButton";
import { PlusIcon } from "./Icon";
import { ChoiceChips } from "./ChoiceChips";
import { teamSuggestions } from "./teamSuggestions";
import { LastActive } from "./LastActive";
import { useOperatorUpdatesValue } from "./useOperatorUpdates";
import { useSay } from "./eventWordsContext";

/** Operator list refresh when the updates value has not arrived yet (its own fallback is 15s). */
const FALLBACK_POLL_SECONDS = 15;

/**
 * Event operators and, for the event owner, a direct add of organization members (DEC-076) and
 * invitations for outside collaborators. The server mails the invitation link to the invited
 * address; only when mail is off on that server does the link come back once from
 * create or resend (DEC-060 Follow-up 2026-11-16). It lives only in this component's state and is
 * not written to localStorage, sessionStorage, the path, or the query.
 */
export function EventOperators() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <OperatorsBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function OperatorsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const owner = useEventOwner(eventId);
  const queryClient = useQueryClient();
  const updates = useOperatorUpdatesValue(eventId);
  const operators = useQuery({
    queryKey: queryKeys.operators(eventId),
    queryFn: () => listOperators(eventId),
    // Last activity (#955): read again at the operator updates pace (useOperatorUpdatesPolling).
    refetchInterval: (updates?.pollAfterSeconds ?? FALLBACK_POLL_SECONDS) * 1000,
  });
  const archived = event.lifecycleStatus === "ARCHIVED";
  // 팀 (#1273): on only after the OWNER turns it on. A team STAFF reads their own team only.
  const teamsOn = enabledFeatures(event).has("teams");
  const teams = useQuery({
    queryKey: queryKeys.teams(eventId),
    queryFn: ({ signal }) => listTeams(eventId, signal),
    enabled: teamsOn,
  });
  const teamList = teamsOn ? (teams.data?.items ?? []) : [];
  const [adding, setAdding] = useState(false);
  // One status line under the operators: an added member or a row action that finished.
  const [done, setDone] = useState("");
  // The invitation just sent. With mail off this holds the only copy of the link (DEC-060 Follow-up).
  const [issued, setIssued] = useState<IssuedNotice | null>(null);

  return (
    <OperatorShell
      title="운영 멤버"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
    >
      <div className="event-home">
        <section className="event-home__applicants" aria-labelledby="operators-title">
          <div className="event-home__applicants-head">
            <h2 id="operators-title">운영 멤버</h2>
            {operators.data ? <span className="event-home__count">{operators.data.page.totalItems}명</span> : null}
            {owner.isOwner && !archived ? (
              <Button
                type="button"
                variant="primary"
                size={40}
                className="event-home__head-action"
                onClick={() => setAdding(true)}
              >
                <PlusIcon />
                멤버 추가
              </Button>
            ) : null}
          </div>
          {owner.isOwner && archived ? (
            <p>{sentenceLines("보관한 행사에는 운영 멤버를 추가할 수 없어요. 역할은 바꿀 수 없고, 멤버를 빼는 것만 할 수 있어요.")}</p>
          ) : null}
          {operators.isPending ? <p>불러오는 중이에요.</p> : null}
          {operators.isError ? (
            <>
              <p>운영 멤버를 불러오지 못했어요.</p>
              <RetryButton onClick={() => reloadQuery(operators)}>
                다시 시도
              </RetryButton>
            </>
          ) : null}
          {operators.data ? (
            <OperatorRows
              eventId={eventId}
              items={operators.data.items}
              teams={teamList}
              teamsOn={teamsOn}
              manage={owner.isOwner}
              archived={archived}
              done={done}
              onDone={(message) => {
                setIssued(null);
                setDone(message);
              }}
            />
          ) : null}
        </section>
        {owner.isOwner && teamsOn ? <Teams eventId={eventId} eventType={event.eventType} teams={teamList} archived={archived} /> : null}
        {owner.isOwner ? (
          <Invitations eventId={eventId} teams={teamList} archived={archived} issued={issued} onIssued={setIssued} />
        ) : null}
        {adding ? (
          <AddOperatorDialog
            eventId={eventId}
            spaceId={event.spaceId}
            operators={operators.data?.items}
            teams={teamList}
            teamsOn={teamsOn}
            onClose={() => setAdding(false)}
            onAdded={(message) => {
              setAdding(false);
              setIssued(null);
              setDone(message);
            }}
            onInvited={(result) => {
              setAdding(false);
              setDone("");
              setIssued(result);
              void queryClient.invalidateQueries({ queryKey: queryKeys.invitations(eventId) });
            }}
          />
        ) : null}
      </div>
    </OperatorShell>
  );
}

type IssuedNotice = IssuedInvitation & { email: string };

type ManageAction =
  | { kind: "role"; target: EventOperator; role: AddOperatorRole }
  | { kind: "remove"; target: EventOperator }
  | { kind: "permissions"; target: EventOperator }
  | { kind: "team"; target: EventOperator };

/** "Staff · 방송팀" for a team STAFF, 미배정 for one not placed yet, the role alone otherwise. */
function roleText(
  item: { role: string; teamId?: string | null; unassigned?: boolean },
  teams: readonly Team[],
): string {
  if (item.unassigned) return "미배정";
  const team = item.teamId ? teams.find((one) => one.teamId === item.teamId)?.name : undefined;
  return team ? `${operatorRoleLabel(item.role)} · ${team}` : operatorRoleLabel(item.role);
}

/** 팀 바꾸기 choices (#1273): 미배정, the 준비팀 as a Staff or a Manager, then each team. */
function placementOptions(teams: readonly Team[]): { value: Placement; label: string }[] {
  return [
    { value: UNASSIGNED, label: "미배정" },
    { value: "STAFF", label: `준비팀 · ${operatorRoleLabel("STAFF")}` },
    { value: "MANAGER", label: `준비팀 · ${operatorRoleLabel("MANAGER")}` },
    ...teams.map((item) => ({ value: item.teamId, label: item.name })),
  ];
}

function placementLabel(placement: Placement, teams: readonly Team[]): string {
  return placementOptions(teams).find((option) => option.value === placement)?.label ?? "준비팀";
}

/**
 * Operator rows. The event OWNER also gets a role change (MANAGER and STAFF) and a removal on every
 * row except OWNER rows (#371). Both ask first: a role change resets the person's individual
 * permissions, and a removal leaves their tasks without an assignee. An archived event still allows
 * a removal, because the server only blocks changes that widen access there (DEC-029 2026-10-02 보강).
 * The owner also opens each non-owner's permissions to turn individual keys on and off (DEC-079).
 * All three sit in the row's "⋯" menu (SCENE DS Menu 37:47, #494).
 */
function OperatorRows({
  eventId,
  items,
  teams,
  teamsOn,
  manage,
  archived,
  done,
  onDone,
}: {
  eventId: string;
  items: EventOperator[];
  teams: readonly Team[];
  teamsOn: boolean;
  manage: boolean;
  archived: boolean;
  done: string;
  onDone: (message: string) => void;
}) {
  const t = useSay();
  const features = useEventFeatures(eventId);
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const [action, setAction] = useState<ManageAction | null>(null);
  const [alert, setAlert] = useState("");

  function refresh() {
    // Also reloads every permissions query, which sits under the operators key.
    void queryClient.invalidateQueries({ queryKey: queryKeys.operators(eventId) });
  }

  function fail(caught: unknown, target: EventOperator, kind: "role" | "remove") {
    onDone("");
    setAction(null);
    if (isApiError(caught, "EVENT_ARCHIVED")) {
      setAlert("보관한 행사에서는 운영 멤버 역할을 바꿀 수 없어요.");
    } else if (isApiError(caught, "RESOURCE_NOT_FOUND")) {
      setAlert(`${target.displayName}님은 이미 이 행사의 운영 멤버가 아니에요. 목록을 새로 불러왔어요.`);
      refresh();
    } else if (isApiError(caught, "FORBIDDEN") || isApiError(caught, "NOT_A_MEMBER")) {
      setAlert(kind === "role" ? "운영 멤버 역할을 바꿀 권한이 없어요." : "운영 멤버를 뺄 권한이 없어요.");
      refresh();
    } else if (isApiError(caught, "VALIDATION_FAILED")) {
      setAlert("바꿀 수 없는 역할이에요.");
    } else {
      setAlert(kind === "role" ? "역할을 바꾸지 못했어요. 다시 시도해 주세요." : "빼지 못했어요. 다시 시도해 주세요.");
    }
  }

  const change = useMutation({
    mutationFn: (input: { target: EventOperator; role: AddOperatorRole }) =>
      changeOperatorRole(eventId, input.target.userId, input.role),
    onSuccess: (changed, input) => {
      queryClient.setQueryData<ItemPage<EventOperator>>(queryKeys.operators(eventId), (current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) => (item.userId === changed.userId ? { ...item, ...changed } : item)),
            }
          : current,
      );
      refresh();
      setAction(null);
      setAlert("");
      onDone(`${input.target.displayName}님의 역할을 ${withJosa(operatorRoleLabel(changed.role), "으로/로")} 바꿨어요.`);
    },
    onError: (caught, input) => fail(caught, input.target, "role"),
  });
  const remove = useMutation({
    mutationFn: (target: EventOperator) => removeOperator(eventId, target.userId),
    onSuccess: (_, target) => {
      queryClient.setQueryData<ItemPage<EventOperator>>(queryKeys.operators(eventId), (current) =>
        current && current.items.some((item) => item.userId === target.userId)
          ? {
              ...current,
              items: current.items.filter((item) => item.userId !== target.userId),
              page: { ...current.page, totalItems: Math.max(0, current.page.totalItems - 1) },
            }
          : current,
      );
      refresh();
      // The server cleared the assignee on their tasks.
      void queryClient.invalidateQueries({ queryKey: queryKeys.allTasks(eventId) });
      setAction(null);
      setAlert("");
      onDone(`${target.displayName}님을 행사 운영 멤버에서 뺐어요.`);
    },
    onError: (caught, target) => fail(caught, target, "remove"),
  });
  const move = useMutation({
    mutationFn: (input: { target: EventOperator; placement: Placement }) =>
      moveOperatorToTeam(eventId, input.target.userId, input.placement),
    onSuccess: (_, input) => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: queryKeys.teams(eventId) });
      setAction(null);
      setAlert("");
      onDone(`${input.target.displayName}님을 ${withJosa(placementLabel(input.placement, teams), "으로/로")} 옮겼어요.`);
    },
    onError: (caught) => {
      onDone("");
      setAction(null);
      if (isApiError(caught, "VALIDATION_FAILED")) setAlert(t`옮길 수 없는 팀이에요. 목록을 새로 불러왔어요.`);
      else if (isApiError(caught, "FORBIDDEN")) setAlert(t`팀을 바꿀 권한이 없어요.`);
      else setAlert(t`팀을 바꾸지 못했어요. 다시 시도해 주세요.`);
      refresh();
    },
  });
  const pending = change.isPending || remove.isPending || move.isPending;

  /** Each operator names themselves for this event; blank follows the organization name. */
  async function saveName(name: string) {
    await setEventName(eventId, name);
    void queryClient.invalidateQueries();
  }

  function menuItems(item: EventOperator): RowMenuItem[] {
    const other: AddOperatorRole = item.role === "MANAGER" ? "STAFF" : "MANAGER";
    // 팀 (#1273): with 팀 on, 팀 바꾸기 also sets the 준비팀 role, and 미배정 has no permissions to open.
    const placing = !archived && (teamsOn || item.unassigned === true);
    return [
      ...(item.unassigned
        ? []
        : [
            {
              label: "권한",
              onSelect: () => {
                setAlert("");
                onDone("");
                setAction({ kind: "permissions", target: item });
              },
            },
          ]),
      // An archived event allows no role change, only a removal (DEC-029 2026-10-02 보강).
      ...(archived || placing
        ? []
        : [
            {
              label: `${withJosa(operatorRoleLabel(other), "으로/로")} 변경`,
              onSelect: () => setAction({ kind: "role", target: item, role: other }),
            },
          ]),
      ...(placing ? [{ label: t`팀 바꾸기`, onSelect: () => setAction({ kind: "team", target: item }) }] : []),
      { label: "빼기", danger: true, onSelect: () => setAction({ kind: "remove", target: item }) },
    ];
  }

  return (
    <>
      {/* One line per person with fixed columns, so role and menu line up on every row (#1111). */}
      <ul
        className={`event-home__member-rows event-home__operator-rows${manage ? " event-home__operator-rows--manage" : ""}${teamsOn ? " event-home__operator-rows--teams" : ""}`}
        aria-labelledby="operators-title"
      >
        {items.map((item) => (
          <li key={item.userId} className="event-home__member">
            <span className="event-home__member-main">
              <span className="event-home__member-name-line">
                {item.userId === me.data?.userId ? (
                  <EditableName className="event-home__applicant-name" name={item.displayName} label="이름" onSave={saveName} />
                ) : (
                  <span className="event-home__applicant-name">{item.displayName}</span>
                )}
                <LastActive at={item.lastActiveAt} />
              </span>
            </span>
            {manage ? (
              item.unassigned ? (
                <span className="operator-permissions__summary">없음</span>
              ) : (
                <PermissionSummary eventId={eventId} userId={item.userId} role={item.role} team={Boolean(item.teamId)} />
              )
            ) : null}
            <span className="event-home__member-role">{roleText(item, teams)}</span>
            {manage ? (
              item.role !== "OWNER" ? (
                <RowMenu label={`${item.displayName} 메뉴`} disabled={pending} items={menuItems(item)} />
              ) : (
                <span className="event-home__member-menu-space" aria-hidden="true" />
              )
            ) : null}
          </li>
        ))}
      </ul>
      {alert ? (
        <p className="event-home__error" role="alert">
          {sentenceLines(alert)}
        </p>
      ) : null}
      {done ? <p role="status">{done}</p> : null}
      {action?.kind === "role" ? (
        <ConfirmDialog
          title={`${action.target.displayName}님을 ${withJosa(operatorRoleLabel(action.role), "으로/로")} 바꿀까요?`}
          onClose={() => {
            if (!change.isPending) setAction(null);
          }}
          dismiss="돌아가기"
          dismissDisabled={change.isPending}
          actions={
            <>
              <DialogAction
                variant="primary"
                loading={change.isPending}
                onClick={() => change.mutate({ target: action.target, role: action.role })}
              >
                역할 바꾸기
              </DialogAction>
            </>
          }
        >
          <p>
            {sentenceLines(
              `${operatorRoleLabel(action.target.role)}에서 ${withJosa(operatorRoleLabel(action.role), "으로/로")} 바꿔요. 따로 준 개별 권한은 모두 지우고 ${operatorRoleLabel(action.role)} 기본 권한만 남겨요.`,
            )}
          </p>
          <p>
            {withJosa(operatorRoleLabel(action.role), "은/는")} {t(roleSummary(action.role, features))}.
          </p>
        </ConfirmDialog>
      ) : null}
      {action?.kind === "team" ? (
        <MoveTeamDialog
          target={action.target}
          teams={teams}
          pending={move.isPending}
          onClose={() => {
            if (!move.isPending) setAction(null);
          }}
          onMove={(placement) => move.mutate({ target: action.target, placement })}
        />
      ) : null}
      {action?.kind === "permissions" ? (
        <OperatorPermissionDialog
          eventId={eventId}
          target={action.target}
          archived={archived}
          onClose={() => setAction(null)}
          onSaved={(message) => {
            setAction(null);
            onDone(message);
          }}
        />
      ) : null}
      {action?.kind === "remove" ? (
        <ConfirmDialog
          title={`${action.target.displayName}님을 행사에서 뺄까요?`}
          onClose={() => {
            if (!remove.isPending) setAction(null);
          }}
          dismiss="돌아가기"
          dismissDisabled={remove.isPending}
          actions={
            <>
              <DialogAction
                variant="danger"
                loading={remove.isPending}
                onClick={() => remove.mutate(action.target)}
              >
                빼기
              </DialogAction>
            </>
          }
        >
          <p>
            {sentenceLines(
              "이 사람이 맡던 할 일은 담당자 없이 남고, 이 행사의 운영 화면에는 더 들어올 수 없어요. 다시 함께하려면 운영 멤버로 다시 추가해 주세요.",
            )}
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

type AddWay = "member" | "email";

/**
 * "운영 멤버 추가" dialog for the event OWNER. One place to bring someone in: an active member of the
 * event's own organization is added directly (POST /operators, DEC-076, #387), and anyone else is
 * invited by email. The role picker and its one-line summary appear once and serve both ways
 * (DEC-079 Follow-up). Errors stay in the dialog; a success closes it and reports on the page.
 */
function AddOperatorDialog({
  eventId,
  spaceId,
  operators,
  teams,
  teamsOn,
  onClose,
  onAdded,
  onInvited,
}: {
  eventId: string;
  spaceId: string;
  operators: EventOperator[] | undefined;
  teams: readonly Team[];
  teamsOn: boolean;
  onClose: () => void;
  onAdded: (message: string) => void;
  onInvited: (result: IssuedNotice) => void;
}) {
  const t = useSay();
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: queryKeys.spaceMembers(spaceId),
    queryFn: ({ signal }) => listSpaceMembers(spaceId, signal),
    enabled: spaceId.length > 0,
  });
  const [way, setWay] = useState<AddWay>("member");
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AddOperatorRole>("STAFF");
  // 팀 (#1273): with 팀 on, one 팀 choice sets where they start, 미배정 unless the owner says otherwise.
  const [placement, setPlacement] = useState<Placement>(UNASSIGNED);
  const chosen = teamsOn ? placement : undefined;
  const [alert, setAlert] = useState("");
  const [fieldError, setFieldError] = useState("");
  // Choosing 외부 협력자 초대 puts the cursor in the email field it reveals (#525).
  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (way === "email") emailRef.current?.focus();
  }, [way]);

  const operatorIds = new Set((operators ?? []).map((item) => item.userId));
  const candidates = operators ? (members.data?.items ?? []).filter((item) => !operatorIds.has(item.userId)) : [];
  const selected = candidates.some((item) => item.userId === userId) ? userId : (candidates[0]?.userId ?? "");

  const add = useMutation({
    mutationFn: (input: { userId: string; role: AddOperatorRole; placement?: Placement }) => addOperator(eventId, input),
    onSuccess: (added) => {
      queryClient.setQueryData<ItemPage<EventOperator>>(queryKeys.operators(eventId), (current) =>
        current && !current.items.some((item) => item.userId === added.userId)
          ? {
              ...current,
              items: [...current.items, added],
              page: { ...current.page, totalItems: current.page.totalItems + 1 },
            }
          : current,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.operators(eventId) });
      if (added.teamId) void queryClient.invalidateQueries({ queryKey: queryKeys.teams(eventId) });
      onAdded(
        teamsOn
          ? `${added.displayName}님을 ${withJosa(placementLabel(placementOf(added), teams), "으로/로")} 추가했어요.`
          : `${added.displayName}님을 ${operatorRoleLabel(added.role)} 역할로 추가했어요.`,
      );
    },
    onError: (caught) => {
      if (isApiError(caught, "VALIDATION_FAILED") && caught.errors?.[0]?.field === "userId") {
        setAlert("이미 이 행사의 운영 멤버예요.");
        void queryClient.invalidateQueries({ queryKey: queryKeys.operators(eventId) });
      } else if (isApiError(caught, "RESOURCE_NOT_FOUND")) {
        setAlert("조직 멤버가 아니라서 추가할 수 없어요. 멤버 목록을 새로 불러왔어요.");
        void queryClient.invalidateQueries({ queryKey: queryKeys.spaceMembers(spaceId) });
      } else if (isApiError(caught, "EVENT_ARCHIVED")) {
        setAlert("보관한 행사에는 운영 멤버를 추가할 수 없어요.");
      } else if (isApiError(caught, "FORBIDDEN") || isApiError(caught, "NOT_A_MEMBER")) {
        setAlert("운영 멤버를 추가할 권한이 없어요.");
      } else {
        setAlert("추가하지 못했어요. 다시 시도해 주세요.");
      }
    },
  });
  const invite = useMutation({
    mutationFn: (input: { email: string; role: InvitationRole; placement?: Placement }) => createInvitation(eventId, input),
    onSuccess: (result, input) => onInvited({ ...result, email: input.email.trim().toLowerCase() }),
    onError: (caught) => {
      if (isApiError(caught, "VALIDATION_FAILED")) {
        if (caught.errors?.[0]?.field === "email") setFieldError("이메일을 확인해 주세요.");
        else setAlert("이미 처리한 초대예요.");
      } else if (isApiError(caught, "EVENT_ARCHIVED")) setAlert("보관한 행사에는 초대할 수 없어요.");
      else if (isApiError(caught, "FORBIDDEN")) setAlert("초대할 권한이 없어요.");
      else if (isApiError(caught, "MAIL_SEND_FAILED")) setAlert("초대 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
      else if (isApiError(caught, "RATE_LIMITED")) setAlert("잠시 후 다시 시도해 주세요.");
      else setAlert("처리하지 못했어요. 다시 시도해 주세요.");
    },
  });
  const pending = add.isPending || invite.isPending;
  const membersReady = members.data !== undefined && operators !== undefined;

  function submit(form?: FormEvent<HTMLFormElement>) {
    form?.preventDefault();
    setAlert("");
    setFieldError("");
    if (way === "member") {
      if (selected) add.mutate({ userId: selected, role, placement: chosen });
      return;
    }
    if (email.trim().length === 0) {
      setFieldError("이메일을 적어 주세요.");
      return;
    }
    if (!isInvitableEmail(email)) {
      setFieldError("이메일을 확인해 주세요.");
      return;
    }
    invite.mutate({ email: email.trim(), role, placement: chosen });
  }

  const canSubmit = way === "email" || selected.length > 0;

  return (
    <ConfirmDialog
      title="운영 멤버 추가"
      scroll
      onClose={() => {
        if (!pending) onClose();
      }}
      dismiss="돌아가기"
      dismissDisabled={pending}
      actions={
        <>
          <DialogAction
            type="submit"
            form="operator-add-form"
            variant="primary"
            loading={pending}
            disabled={pending || !canSubmit}
          >
            {way === "member" ? "운영 멤버로 추가" : "초대 메일 보내기"}
          </DialogAction>
        </>
      }
    >
      <form id="operator-add-form" className="event-home__invite" onSubmit={submit} noValidate>
        <div className="event-home__segments" role="radiogroup" aria-label="추가 방법">
          {(
            [
              ["member", "조직 멤버 추가"],
              ["email", "외부 협력자 초대"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={`event-home__segment scene-press scene-press--chip${way === value ? " event-home__segment--on" : ""}`}>
              <input
                type="radio"
                name="operator-add-way"
                checked={way === value}
                onChange={() => {
                  setWay(value);
                  setAlert("");
                  setFieldError("");
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {way === "member" ? (
          <>
            {!membersReady && !members.isError ? <p>불러오는 중이에요.</p> : null}
            {members.isError ? (
              <div className="event-home__invite-full">
                <p>조직 멤버를 불러오지 못했어요.</p>
                <RetryButton onClick={() => reloadQuery(members)}>
                  다시 시도
                </RetryButton>
              </div>
            ) : null}
            {membersReady && candidates.length === 0 ? (
              <p>{sentenceLines("추가할 수 있는 조직 멤버가 없어요. 모두 이 행사의 운영 멤버예요.")}</p>
            ) : null}
            {candidates.length > 0 ? (
              <>
                <label htmlFor="operator-add-user">조직 멤버</label>
                <Select
                  id="operator-add-user"
                  className="event-home__select"
                  value={selected}
                  options={candidates.map((item) => ({
                    value: item.userId,
                    label: item.email ? `${item.displayName} (${item.email})` : item.displayName,
                  }))}
                  onChange={setUserId}
                />
              </>
            ) : null}
          </>
        ) : (
          <>
            <p className="event-home__invite-full">받은 메일의 링크를 열고 같은 이메일로 로그인하면 운영 멤버가 돼요.</p>
            <label htmlFor="operator-add-email">이메일</label>
            <input
              id="operator-add-email"
              ref={emailRef}
              className="event-home__address"
              type="email"
              autoComplete="off"
              value={email}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? "operator-add-email-error" : undefined}
              onChange={(change) => setEmail(change.target.value)}
            />
            {fieldError ? (
              <p id="operator-add-email-error" className="event-home__error">
                {fieldError}
              </p>
            ) : null}
          </>
        )}
        {(way === "email" || candidates.length > 0) && teamsOn ? (
          <>
            <label htmlFor="operator-add-team">{t`팀`}</label>
            <Select
              id="operator-add-team"
              className="event-home__select"
              value={placement}
              options={placementOptions(teams)}
              onChange={setPlacement}
            />
          </>
        ) : null}
        {(way === "email" || candidates.length > 0) && !teamsOn ? (
          <>
            <label htmlFor="operator-add-role">역할</label>
            <Select
              id="operator-add-role"
              className="event-home__select"
              value={role}
              aria-describedby="operator-add-role-summary"
              options={[
                { value: "STAFF", label: operatorRoleLabel("STAFF") },
                { value: "MANAGER", label: operatorRoleLabel("MANAGER") },
              ]}
              onChange={(value) => setRole(value === "MANAGER" ? "MANAGER" : "STAFF")}
            />
            <RoleSummary id="operator-add-role-summary" eventId={eventId} />
          </>
        ) : null}
        {alert ? (
          <p className="event-home__error event-home__invite-full" role="alert">
            {sentenceLines(alert)}
          </p>
        ) : null}
      </form>
    </ConfirmDialog>
  );
}

/** Pending invitations with resend and revoke, and the notice for the invitation just sent. */
function Invitations({
  eventId,
  teams,
  archived,
  issued,
  onIssued,
}: {
  eventId: string;
  teams: readonly Team[];
  archived: boolean;
  issued: IssuedNotice | null;
  onIssued: (next: IssuedNotice | null) => void;
}) {
  const queryClient = useQueryClient();
  const invitations = useQuery({
    queryKey: queryKeys.invitations(eventId),
    queryFn: ({ signal }) => listInvitations(eventId, signal),
  });
  const [alert, setAlert] = useState("");

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.invitations(eventId) });
  }

  function fail(caught: unknown) {
    if (isApiError(caught, "VALIDATION_FAILED")) {
      setAlert("이미 처리한 초대예요.");
      refresh();
    } else if (isApiError(caught, "EVENT_ARCHIVED")) setAlert("보관한 행사에는 초대할 수 없어요.");
    else if (isApiError(caught, "FORBIDDEN")) setAlert("초대할 권한이 없어요.");
    else if (isApiError(caught, "RESOURCE_NOT_FOUND")) {
      setAlert("초대를 찾을 수 없어요.");
      refresh();
    } else if (isApiError(caught, "MAIL_SEND_FAILED")) setAlert("초대 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
    else if (isApiError(caught, "RATE_LIMITED")) setAlert("잠시 후 다시 시도해 주세요.");
    else setAlert("처리하지 못했어요. 다시 시도해 주세요.");
  }

  const resend = useMutation({
    mutationFn: (target: { id: string; email: string }) => resendInvitation(eventId, target.id),
    onSuccess: (result, target) => {
      // The old row is SUPERSEDED now. Swap it before the refetch so a quick click cannot hit it.
      queryClient.setQueryData<ItemPage<PendingInvitation>>(queryKeys.invitations(eventId), (current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === target.id ? { ...item, id: result.id, expiresAt: result.expiresAt } : item,
              ),
            }
          : current,
      );
      setAlert("");
      onIssued({ ...result, email: target.email });
      refresh();
    },
    onError: fail,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvitation(eventId, id),
    onSuccess: (_, id) => {
      if (issued?.id === id) onIssued(null);
      setAlert("");
      refresh();
    },
    onError: fail,
  });
  const pending = resend.isPending || revoke.isPending;
  const count = invitations.data?.page.totalItems ?? 0;

  return (
    <section className="event-home__apply" aria-labelledby="pending-title">
      <IssuedInvitationNotice issued={issued} />
      <div className="event-home__applicants-head">
        <h2 id="pending-title">대기 중인 초대</h2>
        {count > 0 ? <span className="event-home__count">{count}건</span> : null}
      </div>
      {alert ? (
        <p className="event-home__error" role="alert">
          {sentenceLines(alert)}
        </p>
      ) : null}
      {invitations.isPending ? <p>불러오는 중이에요.</p> : null}
      {invitations.isError ? (
        <>
          <p>초대를 불러오지 못했어요.</p>
          <RetryButton onClick={() => reloadQuery(invitations)}>
            다시 시도
          </RetryButton>
        </>
      ) : null}
      {invitations.data && invitations.data.items.length === 0 ? <p>대기 중인 초대가 없어요.</p> : null}
      {invitations.data && invitations.data.items.length > 0 ? (
        <ul className="event-home__member-rows" aria-labelledby="pending-title">
          {invitations.data.items.map((item) => {
            const expired = Date.parse(item.expiresAt) <= invitations.dataUpdatedAt;
            return (
              <li key={item.id} className="event-home__member">
                <span className="event-home__member-main">
                  <span className="event-home__applicant-name">{item.email}</span>
                  <span className="event-home__member-sub">
                    {expired ? "만료됨" : `${formatSubmittedAt(item.expiresAt)}까지`}
                  </span>
                </span>
                <span className="event-home__member-role">{roleText(item, teams)}</span>
                {archived ? null : (
                  <span className="event-home__member-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      size={40}
                      disabled={pending}
                      aria-label={`${item.email} 다시 보내기`}
                      onClick={() => resend.mutate({ id: item.id, email: item.email })}
                    >
                      다시 보내기
                    </Button>
                    <Button
                      type="button"
                      variant="danger-outline"
                      size={40}
                      disabled={pending}
                      aria-label={`${item.email} 초대 취소`}
                      onClick={() => revoke.mutate(item.id)}
                    >
                      초대 취소
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Result of the invitation just sent or resent. With mail on, one line; with mail off on the
 * server, the link shown once with a copy button (DEC-060 Follow-up 2026-11-16).
 */
export function IssuedInvitationNotice({ issued }: { issued: IssuedNotice | null }) {
  if (!issued) return null;
  if (issued.delivery === "EMAIL") {
    return (
      <div className="event-home__issued" role="status">
        <p>
          {sentenceLines(`${issued.email}에게 초대 메일을 보냈어요. 링크는 ${formatSubmittedAt(issued.expiresAt)}까지 쓸 수 있어요.`)}
        </p>
      </div>
    );
  }
  const address = issued.link ? `${window.location.origin}${issued.link}` : "";
  return (
    <div className="event-home__issued" role="status">
      <p>
        {sentenceLines(
          `메일 발송이 꺼져 있어요. 아래 링크를 ${issued.email}에게 직접 전달해 주세요. 이 화면을 벗어나면 다시 볼 수 없어요.`,
        )}
      </p>
      <input className="event-home__address" readOnly aria-label="초대 링크" value={address} />
      <CopyButton key={issued.id} label="복사" aria-label="초대 링크 복사" copy={address} />
    </div>
  );
}

/** One line on what MANAGER and STAFF do by default, under the role picker (DEC-079 Follow-up). */
function RoleSummary({ id, eventId }: { id: string; eventId: string }) {
  const t = useSay();
  const features = useEventFeatures(eventId);
  return (
    <p id={id} className="event-home__role-summary">
      {operatorRoleLabel("MANAGER")}: {t(roleSummary("MANAGER", features))}
      <br />
      {operatorRoleLabel("STAFF")}: {t(roleSummary("STAFF", features))}
    </p>
  );
}

/** Where the operator stands (#1273): 미배정, the 준비팀 as a Staff or a Manager, or one of the teams. */
function MoveTeamDialog({
  target,
  teams,
  pending,
  onClose,
  onMove,
}: {
  target: EventOperator;
  teams: readonly Team[];
  pending: boolean;
  onClose: () => void;
  onMove: (placement: Placement) => void;
}) {
  const t = useSay();
  const current = placementOf(target);
  const [placement, setPlacement] = useState<Placement>(current);
  return (
    <ConfirmDialog
      title={t`${target.displayName}님 팀`}
      onClose={onClose}
      dismiss="돌아가기"
      dismissDisabled={pending}
      actions={
        <DialogAction
          variant="primary"
          loading={pending}
          disabled={pending || placement === current}
          onClick={() => onMove(placement)}
        >
          {t`팀 바꾸기`}
        </DialogAction>
      }
    >
      <div className="event-home__invite">
        <label htmlFor="operator-move-team">{t`팀`}</label>
        <Select
          id="operator-move-team"
          className="event-home__select"
          value={placement}
          options={placementOptions(teams)}
          onChange={setPlacement}
        />
      </div>
    </ConfirmDialog>
  );
}

type TeamEdit = { teamId: string | null; name: string };

/**
 * The event OWNER's teams (#1273): add, rename, and delete a team nobody is in. No team is made for
 * the OWNER; 팀 추가 only offers names to tap (teamSuggestions).
 */
function Teams({
  eventId,
  eventType,
  teams,
  archived,
}: {
  eventId: string;
  eventType: EventType | null;
  teams: readonly Team[];
  archived: boolean;
}) {
  const t = useSay();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<TeamEdit | null>(null);
  const [removing, setRemoving] = useState<Team | null>(null);
  const [fieldError, setFieldError] = useState("");
  const [alert, setAlert] = useState("");

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.teams(eventId) });
  }

  const save = useMutation({
    mutationFn: (input: TeamEdit) =>
      input.teamId ? renameTeam(eventId, input.teamId, input.name.trim()) : createTeam(eventId, input.name.trim()),
    onSuccess: () => {
      refresh();
      setEditing(null);
      setAlert("");
    },
    onError: (caught) => {
      if (isApiError(caught, "CONFLICT")) setFieldError(t`이미 있는 팀 이름이에요.`);
      else if (isApiError(caught, "VALIDATION_FAILED")) setFieldError(t`팀 이름을 확인해 주세요.`);
      else if (isApiError(caught, "EVENT_ARCHIVED")) setFieldError(t`보관한 행사에서는 팀을 바꿀 수 없어요.`);
      else setFieldError("저장하지 못했어요. 다시 시도해 주세요.");
    },
  });
  const remove = useMutation({
    mutationFn: (team: Team) => deleteTeam(eventId, team.teamId),
    onSuccess: () => {
      refresh();
      // The team's tasks are 준비팀 tasks now.
      void queryClient.invalidateQueries({ queryKey: queryKeys.allTasks(eventId) });
      setRemoving(null);
      setAlert("");
    },
    onError: (caught) => {
      setRemoving(null);
      if (isApiError(caught, "CONFLICT")) setAlert(t`팀에 사람이 있어서 지울 수 없어요.`);
      else setAlert("지우지 못했어요. 다시 시도해 주세요.");
      refresh();
    },
  });

  const suggestions = teamSuggestions(
    eventType,
    teams.map((team) => team.name),
  );

  function open(next: TeamEdit) {
    setFieldError("");
    setAlert("");
    setEditing(next);
  }

  return (
    <section className="event-home__applicants" aria-labelledby="teams-title">
      <div className="event-home__applicants-head">
        <h2 id="teams-title">{t`팀`}</h2>
        {teams.length > 0 ? <span className="event-home__count">{teams.length}개</span> : null}
        {archived ? null : (
          <Button
            type="button"
            variant="secondary"
            size={40}
            className="event-home__head-action"
            onClick={() => open({ teamId: null, name: "" })}
          >
            <PlusIcon />
            {t`팀 추가`}
          </Button>
        )}
      </div>
      {alert ? (
        <p className="event-home__error" role="alert">
          {alert}
        </p>
      ) : null}
      {teams.length === 0 ? <p>{t`아직 팀이 없어요.`}</p> : null}
      {teams.length > 0 ? (
        <ul className="event-home__member-rows event-home__operator-rows event-home__team-rows" aria-labelledby="teams-title">
          {teams.map((team) => (
            <li key={team.teamId} className="event-home__member">
              <span className="event-home__member-main">
                <span className="event-home__applicant-name">{team.name}</span>
              </span>
              <span className="event-home__member-role">{team.members}명</span>
              {archived ? null : (
                <RowMenu
                  label={`${team.name} 메뉴`}
                  disabled={save.isPending || remove.isPending}
                  items={[
                    { label: "이름 바꾸기", onSelect: () => open({ teamId: team.teamId, name: team.name }) },
                    ...(team.members === 0
                      ? [{ label: "지우기", danger: true, onSelect: () => setRemoving(team) }]
                      : []),
                  ]}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {editing ? (
        <ConfirmDialog
          title={editing.teamId ? t`팀 이름 바꾸기` : t`팀 추가`}
          onClose={() => {
            if (!save.isPending) setEditing(null);
          }}
          dismiss="돌아가기"
          dismissDisabled={save.isPending}
          actions={
            <DialogAction
              type="submit"
              form="team-edit-form"
              variant="primary"
              loading={save.isPending}
              disabled={save.isPending || editing.name.trim().length === 0}
            >
              {editing.teamId ? "저장" : "추가"}
            </DialogAction>
          }
        >
          <form
            id="team-edit-form"
            className="event-home__invite"
            noValidate
            onSubmit={(form) => {
              form.preventDefault();
              setFieldError("");
              if (editing.name.trim().length > 0) save.mutate(editing);
            }}
          >
            <label htmlFor="team-edit-name">{t`팀 이름`}</label>
            <input
              id="team-edit-name"
              className="event-home__address"
              autoFocus
              maxLength={30}
              value={editing.name}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? "team-edit-name-error" : undefined}
              onChange={(change) => setEditing({ ...editing, name: change.target.value })}
            />
            {fieldError ? (
              <p id="team-edit-name-error" className="event-home__error">
                {fieldError}
              </p>
            ) : null}
            {editing.teamId === null && suggestions.length > 0 ? (
              <ChoiceChips
                aria-label={t`팀 이름 제안`}
                options={suggestions.map((name) => ({ value: name, label: name }))}
                value={editing.name.trim()}
                onChange={(name) => {
                  setFieldError("");
                  setEditing({ ...editing, name });
                }}
              />
            ) : null}
          </form>
        </ConfirmDialog>
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`${withJosa(removing.name, "을/를")} 지울까요?`}
          onClose={() => {
            if (!remove.isPending) setRemoving(null);
          }}
          dismiss="돌아가기"
          dismissDisabled={remove.isPending}
          actions={
            <DialogAction variant="danger" loading={remove.isPending} onClick={() => remove.mutate(removing)}>
              지우기
            </DialogAction>
          }
        >
          <p>팀 할 일은 준비팀 할 일이 돼요.</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
