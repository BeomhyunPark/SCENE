import { useId, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import calendarPlus from "../assets/event-nav/calendar-plus.svg";
import {
  listEvents,
  listOperatedEvents,
  OPERATED_PAGE_SIZE,
  listTrashedEvents,
  restoreEvent,
  trashEvent,
  type EventSort,
  type OperatedEventItem,
  type TrashedEvent,
} from "../api/events";
import { mayCreateEvents, mayRegisterSpace, type SpaceRole } from "../api/spaces";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { prototypeScreensEnabled } from "../prototypeScreens";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { INVITE_ONLY_LINES, signOutFailed, useInviteOnlySignOut } from "./inviteOnly";
import { PlusIcon, RestoreIcon, SortableIcon, SortDirectionIcon } from "./Icon";
import { pickJosa } from "./josa";
import { Pagination } from "./Pagination";
import { eventDateRange, lifecycleClosed, trashDaysLeft, lifecycleLabel, lifecycleTone, operatorRoleLabel, spaceRoleLabel } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import "./EventList.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { RowMenu } from "./RowMenu";

const PAGE_SIZE = 50;

const COLUMNS: { id: EventSort["id"]; label: string }[] = [
  { id: "name", label: "행사" },
  { id: "startDate", label: "기간" },
  { id: "place", label: "장소" },
  { id: "lifecycleStatus", label: "상태" },
];

/** The picked column, in the address so coming back from an event keeps it. */
function useEventSort() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("sort") ?? "";
  const [id, dir] = raw.split(",");
  const column = COLUMNS.find((item) => item.id === id);
  const sort: EventSort | null = column && (dir === "asc" || dir === "desc") ? { id: column.id, dir } : null;
  /** One press ascending, the next descending, the third back to the nearest first, like 참가 현황. */
  const press = (next: EventSort["id"]) =>
    setParams(
      (current) => {
        const to = new URLSearchParams(current);
        if (sort?.id !== next) to.set("sort", `${next},asc`);
        else if (sort.dir === "asc") to.set("sort", `${next},desc`);
        else to.delete("sort");
        return to;
      },
      { replace: true },
    );
  return { sort, key: sort ? `${sort.id},${sort.dir}` : "", press };
}

/**
 * The event list. A member sees their organization's events; anyone also sees "협력 중인 행사", the
 * events they operate in an organization they are not shown here for (#387): an event-only
 * collaborator (DEC-039, DEC-060), someone who left the organization but kept or was invited back
 * to an event, and a member who helps on another organization's event.
 */
export function EventList() {
  const spaces = useCurrentSpace();
  const [operatedPage, setOperatedPage] = useState(0);
  const sorting = useEventSort();
  const operated = useQuery({
    queryKey: queryKeys.operatedEvents(operatedPage, sorting.key),
    queryFn: ({ signal }) => listOperatedEvents({ page: operatedPage, size: OPERATED_PAGE_SIZE, sort: sorting.sort }, signal),
    placeholderData: keepPreviousData,
  });

  if (spaces.isPending || (!spaces.space && operated.isPending)) {
    return <OperatorStatus busy message="불러오는 중이에요." />;
  }
  if (spaces.isError || (!spaces.space && operated.isError)) {
    return (
      <OperatorStatus
        message="불러오지 못했어요."
        action={
          <RetryButton onClick={() => (spaces.isError ? reloadQuery(spaces) : reloadQuery(operated))}>
            다시 시도
          </RetryButton>
        }
      />
    );
  }
  const collaborations = (
    <Collaborations
      items={(operated.data?.items ?? []).filter((item) => item.spaceId !== spaces.space?.spaceId)}
      totalPages={operated.data?.page.totalPages ?? 0}
      page={operatedPage}
      onPage={setOperatedPage}
      failed={operated.isError}
      onRetry={() => reloadQuery(operated)}
      lead={!spaces.space}
      sort={sorting.sort}
      onSort={(id) => {
        setOperatedPage(0);
        sorting.press(id);
      }}
    />
  );
  if (!spaces.space && (operated.data?.page.totalItems ?? 0) > 0) {
    // No organization of their own, only events they help on: they may still register one
    // (DEC-097), under 내 조직 like a member of another organization (DEC-172).
    return (
      <OperatorShell title="행사" framed>
        <div className="event-list__body">
          {collaborations}
          <OwnOrganization />
        </div>
      </OperatorShell>
    );
  }
  if (!spaces.space) {
    return <NoOrganization />;
  }

  return (
    <EventRows
      spaceId={spaces.space.spaceId}
      spaceName={spaces.space.name}
      role={spaces.space.role}
      mayRegister={mayRegisterSpace(spaces.data?.items ?? [])}
      showSpaceName={(spaces.data?.items.length ?? 0) > 1}
      extra={collaborations}
    />
  );
}

/** Apart from the other organization's events: someone who owns no organization registers one here (DEC-172). */
function OwnOrganization() {
  return (
    <section className="event-list__collab" aria-labelledby="own-organization-title">
      <h2 id="own-organization-title" className="event-list__collab-title">
        내 조직
      </h2>
      <Link className="event-list__register scene-press scene-press--row" to="/register-organization">
        <PlusIcon size={16} />
        <span>새 교회·단체 등록</span>
        <span className="scene-chevron" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * No organization and no event: come in by an invitation link, or register one (DEC-097). Same
 * lines and buttons as the invitation notice on /find-organization.
 */
function NoOrganization() {
  const signingOut = useInviteOnlySignOut();
  return (
    <OperatorShell title="행사" framed>
      <div className="event-list__body">
        <section className="event-list__empty">
          <h3 className="event-list__empty-title">아직 들어간 조직이 없어요</h3>
          {prototypeScreensEnabled() ? (
            <Link to="/find-organization">조직 찾기</Link>
          ) : (
            <p className="event-list__empty-copy event-list__empty-copy--lines">{INVITE_ONLY_LINES.join("\n")}</p>
          )}
          {signOutFailed(signingOut) ? <p role="alert">{sentenceLines("로그아웃하지 못했어요. 다시 시도해 주세요.")}</p> : null}
          <div className="event-list__empty-actions">
            {/* Registering is what someone signing in for the first time came for (#1440). */}
            <Button type="button" variant="secondary" size={40} disabled={signingOut.isPending} onClick={() => signingOut.mutate()}>
              로그아웃
            </Button>
            <ButtonLink variant="primary" size={40} to="/register-organization">
              새 교회·단체 등록
            </ButtonLink>
          </div>
        </section>
      </div>
    </OperatorShell>
  );
}

/**
 * "협력 중인 행사": events I operate outside the organization shown above, each with its
 * organization and my role. Without an organization this is the whole list (`lead`).
 */
function Collaborations({
  items,
  totalPages,
  page,
  onPage,
  failed,
  onRetry,
  lead,
  sort,
  onSort,
}: {
  items: OperatedEventItem[];
  totalPages: number;
  page: number;
  onPage: (page: number) => void;
  failed: boolean;
  onRetry: () => void;
  lead: boolean;
  sort: EventSort | null;
  onSort: (id: EventSort["id"]) => void;
}) {
  if (failed) {
    return (
      <section className="event-list__collab" aria-labelledby="collab-title">
        <h2 id="collab-title" className="event-list__collab-title">
          협력 중인 행사
        </h2>
        <p className="event-list__support">협력 중인 행사를 불러오지 못했어요.</p>
        <RetryButton onClick={onRetry}>
          다시 시도
        </RetryButton>
      </section>
    );
  }
  if (items.length === 0 && page === 0) return null;
  return (
    <section
      className={lead ? "event-list__collab event-list__collab--lead" : "event-list__collab"}
      aria-labelledby="collab-title"
    >
      <div className="event-list__intro">
        <div>
          <h2 id="collab-title" className={lead ? "event-list__title" : "event-list__collab-title"}>
            협력 중인 행사
          </h2>
          {/* 조직 아래에 붙을 때는 제목과 행의 조직 이름으로 충분해 설명을 두지 않는다(#483). */}
          {lead ? <p className="event-list__support">조직 멤버가 아니어도, 운영자로 함께하는 행사는 여기서 열 수 있어요.</p> : null}
        </div>
      </div>
      <GroupedRows
        items={items}
        sort={sort}
        onSort={onSort}
        row={(event) => <EventRow event={event} org={`${event.spaceName} · ${operatorRoleLabel(event.eventRole)}`} />}
      />
      <Pagination className="event-list__pages" page={page} totalPages={totalPages} onPage={onPage} />
    </section>
  );
}

/**
 * Running and preparing events as one bound list, then ended ones as a second list under a small title. The server sends
 * them in that order (#610); grouping here keeps a page that holds both kinds split the same way.
 */
function GroupedRows<T extends { eventId: string; lifecycleStatus: string; name: string }>({
  items,
  sort,
  onSort,
  row,
  onDelete,
}: {
  items: T[];
  sort: EventSort | null;
  onSort: (id: EventSort["id"]) => void;
  row: (event: T) => ReactNode;
  /** Organization admins only (#888): a "⋯" menu with 삭제 on each row that is not running: preparing (#905), ended or archived. */
  onDelete?: (event: T) => void;
}) {
  const open = items.filter((event) => !lifecycleClosed(event.lifecycleStatus));
  const closed = items.filter((event) => lifecycleClosed(event.lifecycleStatus));
  const titleId = useId();
  const renderRows = (group: T[], labelledBy?: string) => (
    <ul className="event-list__rows" aria-labelledby={labelledBy}>
      {group.map((event) => (
        <li key={event.eventId} className="event-list__item">
          {row(event)}
          {onDelete && event.lifecycleStatus !== "ACTIVE" ? (
            <span className="event-list__row-menu">
              <RowMenu label={`${event.name} 메뉴`} items={[{ label: "삭제", danger: true, onSelect: () => onDelete(event) }]} />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={onDelete ? "event-list__table event-list__table--menu" : "event-list__table"}>
      {/* Venture Companies 머리줄(Figma 20:6821). 누르면 그 열로 정렬하고, 종료한 행사 묶음도 같은 열과 정렬을 따른다(#888, #1534). */}
      <div className="event-list__head" role="group" aria-label="정렬">
        {COLUMNS.map((column) => {
          const dir = sort?.id === column.id ? sort.dir : null;
          return (
            <button
              key={column.id}
              type="button"
              className="event-list__sort scene-press scene-press--text"
              aria-pressed={dir !== null}
              aria-label={dir ? `${column.label} ${dir === "asc" ? "오름차순" : "내림차순"}` : column.label}
              onClick={() => onSort(column.id)}
            >
              {column.label}
              {dir ? <SortDirectionIcon dir={dir} /> : <SortableIcon />}
            </button>
          );
        })}
      </div>
      {open.length > 0 ? renderRows(open) : null}
      {closed.length > 0 ? (
        <section className="event-list__closed">
          <h3 id={`${titleId}-closed`} className="event-list__group-title">
            종료한 행사
          </h3>
          {renderRows(closed, `${titleId}-closed`)}
        </section>
      ) : null}
    </div>
  );
}

/**
 * One event row, laid out like the Venture Companies list (Figma 20:6821): name, dates and place in
 * columns, then a status badge with a dot. Ended events are quieter so the live and preparing ones
 * stand out. Below 1024px the dates and place fold under the name.
 */
function EventRow({
  event,
  org,
}: {
  event: {
    eventId: string;
    name: string;
    lifecycleStatus: string;
    startDate?: string | null;
    endDate?: string | null;
    place?: string | null;
  };
  org?: string;
}) {
  const ended = lifecycleClosed(event.lifecycleStatus);
  return (
    <Link
      className={`event-list__row scene-press scene-press--row${ended ? " event-list__row--ended" : ""}`}
      to={`/events/${event.eventId}`}
    >
      <span className="event-list__row-main">
        <span className="event-list__row-name">{event.name}</span>
        {org ? <span className="event-list__row-org">{org}</span> : null}
      </span>
      <span className="event-list__row-facts">
        <span className="event-list__row-date">{eventDateRange(event)}</span>
        <span className="event-list__row-place">{event.place ?? ""}</span>
      </span>
      <span className={`event-list__status event-list__status--${lifecycleTone(event.lifecycleStatus)}`}>
        <span className="event-list__status-dot" aria-hidden="true" />
        {lifecycleLabel(event.lifecycleStatus)}
      </span>
      <span className="scene-chevron" aria-hidden="true" />
    </Link>
  );
}

function EventRows({
  spaceId,
  spaceName,
  role,
  mayRegister,
  showSpaceName,
  extra,
}: {
  spaceId: string;
  spaceName: string;
  role: SpaceRole;
  /** Owns no organization yet (DEC-172). */
  mayRegister: boolean;
  /** Belongs to two or more organizations (#656). */
  showSpaceName: boolean;
  extra?: ReactNode;
}) {
  const mayCreate = mayCreateEvents(role);
  // Someone else's organization is always named, with my role in it, so its events do not read as mine (DEC-172).
  const others = role !== "OWNER";
  const [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState<{ eventId: string; name: string } | null>(null);
  const queryClient = useQueryClient();
  const sorting = useEventSort();
  const events = useQuery({
    queryKey: queryKeys.events(spaceId, page, sorting.key),
    queryFn: () => listEvents(spaceId, { page, size: PAGE_SIZE, sort: sorting.sort }),
    // Rows of the same organization stay while the new order loads.
    placeholderData: (previous, query) => (query?.queryKey[1] === spaceId ? previous : undefined),
  });
  // Only an organization owner or admin, who may create events, may trash and restore them (#888).
  const trash = useQuery({
    queryKey: queryKeys.eventTrash(spaceId),
    queryFn: ({ signal }) => listTrashedEvents(spaceId, signal),
    enabled: mayCreate,
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["spaces", spaceId] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.allOperatedEvents }),
    ]);
  const remove = useMutation({
    mutationFn: (eventId: string) => trashEvent(eventId),
    onSuccess: async () => {
      setDeleting(null);
      await refresh();
    },
  });
  const restore = useMutation({ mutationFn: (eventId: string) => restoreEvent(eventId), onSuccess: refresh });

  return (
    <OperatorShell
      title="행사"
      spaceName={spaceName}
      framed
      action={
        mayCreate ? (
          <ButtonLink variant="primary" size={40} className="event-list__new" to="/events/new">
            <PlusIcon size={16} />새 행사
          </ButtonLink>
        ) : undefined
      }
    >
      <div className="event-list__body">
        {/* 머리 "행사"를 되풀이하던 설명 줄은 뺐다(#483). 개수는 목록이 보여 주고, 조직 이름은 조직을 오갈 수 있거나 내가 대표가 아닌 조직일 때만 남긴다(#656, DEC-172). */}
        {showSpaceName || others ? (
          <div className="event-list__intro event-list__intro--named">
            <h2 className="event-list__title">{spaceName}의 행사</h2>
            {others ? <span className="event-list__status event-list__status--neutral">{spaceRoleLabel(role)}</span> : null}
          </div>
        ) : null}
        {events.isPending ? <p className="event-list__support">불러오는 중이에요.</p> : null}
        {events.isError ? (
          <>
            <p className="event-list__support">불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(events)}>
              다시 시도
            </RetryButton>
          </>
        ) : null}
        {events.data && events.data.page.totalItems === 0 ? (
          <section className="event-list__empty">
            <span className="event-list__mark" aria-hidden="true">
              <img src={calendarPlus} alt="" />
            </span>
            {mayCreate ? (
              <>
                <h3 className="event-list__empty-title">아직 만든 행사가 없어요</h3>
                <p className="event-list__empty-copy">
                  행사부터 만들어 두고, 참가자·할 일·일정은 필요할 때 시작하세요.
                </p>
                <ButtonLink variant="primary" size={40} to="/events/new">
                  첫 행사 만들기
                </ButtonLink>
              </>
            ) : (
              <>
                <h3 className="event-list__empty-title">아직 운영하는 행사가 없어요</h3>
                <p className="event-list__empty-copy">관리자가 만든 행사에 운영 멤버로 추가되면 여기에 보여요.</p>
              </>
            )}
          </section>
        ) : null}
        {events.data && events.data.items.length > 0 ? (
          <GroupedRows
            items={events.data.items}
            sort={sorting.sort}
            onSort={(id) => {
              setPage(0);
              sorting.press(id);
            }}
            row={(event) => <EventRow event={event} />}
            onDelete={mayCreate ? (event) => setDeleting({ eventId: event.eventId, name: event.name }) : undefined}
          />
        ) : null}
        {events.data ? (
          <Pagination className="event-list__pages" page={page} totalPages={events.data.page.totalPages} onPage={setPage} />
        ) : null}
        {trash.data && trash.data.items.length > 0 ? (
          <Trash items={trash.data.items} restoring={restore.isPending ? restore.variables : undefined} onRestore={(id) => restore.mutate(id)} />
        ) : null}
        {extra}
        {mayRegister ? <OwnOrganization /> : null}
      </div>
      {deleting ? (
        <ConfirmDialog
          title={`‘${deleting.name}’${pickJosa(deleting.name, "을/를")} 삭제할까요?`}
          dismiss="취소"
          dismissDisabled={remove.isPending}
          onClose={() => {
            if (!remove.isPending) {
              remove.reset();
              setDeleting(null);
            }
          }}
          actions={
            <DialogAction variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting.eventId)}>
              삭제
            </DialogAction>
          }
        >
          <p className="event-list__dialog-copy">{sentenceLines("30일 동안 휴지통에 보관한 뒤 완전히 지워요. 그 전에는 되살릴 수 있어요.")}</p>
          {remove.isError ? <p className="event-list__dialog-error" role="alert">{sentenceLines("삭제하지 못했어요. 다시 시도해 주세요.")}</p> : null}
        </ConfirmDialog>
      ) : null}
    </OperatorShell>
  );
}

/** "휴지통 (N)" under the list (#888): each trashed event, the days left, and 되살리기. Hidden while empty. */
function Trash({
  items,
  restoring,
  onRestore,
}: {
  items: TrashedEvent[];
  restoring?: string;
  onRestore: (eventId: string) => void;
}) {
  // Whole days only, so the moment the list opened is close enough. An event trashed after that
  // counts from its own deletion, so it reads the full retention like the delete dialog says.
  const [now] = useState(() => Date.now());
  return (
    <details className="event-list__trash">
      <summary className="event-list__group-title event-list__trash-title">휴지통 ({items.length})</summary>
      <ul className="event-list__trash-rows">
        {items.map((item) => (
          <li key={item.eventId} className="event-list__trash-row">
            <span className="event-list__trash-name">{item.name}</span>
            <span className="event-list__trash-days">
              {trashDaysLeft(item, now)}일 뒤 삭제
            </span>
            <Button
              variant="secondary"
              size={32}
              className="event-list__restore"
              loading={restoring === item.eventId}
              disabled={restoring != null && restoring !== item.eventId}
              onClick={() => onRestore(item.eventId)}
            >
              <RestoreIcon />
              되살리기
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
