import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import calendarPlus from "../assets/event-nav/calendar-plus.svg";
import plus from "../assets/event-nav/plus.svg";
import { listEvents, listOperatedEvents, type OperatedEventItem } from "../api/events";
import { mayCreateEvents } from "../api/spaces";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { prototypeScreensEnabled } from "../prototypeScreens";
import { ButtonLink } from "./ButtonLink";
import { Pagination } from "./Pagination";
import { eventDateRange, lifecycleClosed, lifecycleLabel, lifecycleTone, operatorRoleLabel } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import "./EventList.css";
import { RetryButton } from "./RetryButton";

const PAGE_SIZE = 50;
const OPERATED_PAGE_SIZE = 100;

/**
 * The event list. A member sees their organization's events; anyone also sees "협력 중인 행사", the
 * events they operate in an organization they are not shown here for (#387): an event-only
 * collaborator (DEC-039, DEC-060), someone who left the organization but kept or was invited back
 * to an event, and a member who helps on another organization's event.
 */
export function EventList() {
  const spaces = useCurrentSpace();
  const [operatedPage, setOperatedPage] = useState(0);
  const operated = useQuery({
    queryKey: queryKeys.operatedEvents(operatedPage),
    queryFn: ({ signal }) => listOperatedEvents({ page: operatedPage, size: OPERATED_PAGE_SIZE }, signal),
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
    />
  );
  if (!spaces.space && (operated.data?.page.totalItems ?? 0) > 0) {
    // No organization of their own, only events they help on: they may still register one
    // (DEC-097), from a quiet line under the list.
    return (
      <OperatorShell title="행사" framed>
        <div className="event-list__body">
          {collaborations}
          <Link className="event-list__register scene-press scene-press--text" to="/register-organization">
            새 교회·단체 등록
          </Link>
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
      mayCreate={mayCreateEvents(spaces.space.role)}
      showSpaceName={(spaces.data?.items.length ?? 0) > 1}
      extra={collaborations}
    />
  );
}

/** No organization and no event: come in by an invitation link, or register one (DEC-097). */
function NoOrganization() {
  return (
    <OperatorShell title="행사" framed>
      <div className="event-list__body">
        <section className="event-list__empty">
          <h3 className="event-list__empty-title">아직 들어간 조직이 없어요</h3>
          {prototypeScreensEnabled() ? (
            <Link to="/find-organization">조직 찾기</Link>
          ) : (
            <p className="event-list__empty-copy">운영진에게 받은 초대 링크로 들어와 주세요.</p>
          )}
          <ButtonLink variant="primary" size={40} to="/register-organization">
            새 교회·단체 등록
          </ButtonLink>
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
}: {
  items: OperatedEventItem[];
  totalPages: number;
  page: number;
  onPage: (page: number) => void;
  failed: boolean;
  onRetry: () => void;
  lead: boolean;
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
function GroupedRows<T extends { eventId: string; lifecycleStatus: string }>({
  items,
  row,
}: {
  items: T[];
  row: (event: T) => ReactNode;
}) {
  const open = items.filter((event) => !lifecycleClosed(event.lifecycleStatus));
  const closed = items.filter((event) => lifecycleClosed(event.lifecycleStatus));
  const titleId = useId();
  const renderRows = (group: T[], labelledBy?: string) => (
    <ul className="event-list__rows" aria-labelledby={labelledBy}>
      {group.map((event) => (
        <li key={event.eventId}>{row(event)}</li>
      ))}
    </ul>
  );
  return (
    <>
      {open.length > 0 ? renderRows(open) : null}
      {closed.length > 0 ? (
        <section className="event-list__closed">
          <h3 id={`${titleId}-closed`} className="event-list__group-title">
            종료된 행사
          </h3>
          {renderRows(closed, `${titleId}-closed`)}
        </section>
      ) : null}
    </>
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
  mayCreate,
  showSpaceName,
  extra,
}: {
  spaceId: string;
  spaceName: string;
  mayCreate: boolean;
  /** "OO의 행사" only when the operator belongs to two or more organizations (#656). */
  showSpaceName: boolean;
  extra?: ReactNode;
}) {
  const [page, setPage] = useState(0);
  const events = useQuery({
    queryKey: queryKeys.events(spaceId, page),
    queryFn: () => listEvents(spaceId, { page, size: PAGE_SIZE }),
  });

  return (
    <OperatorShell
      title="행사"
      spaceName={spaceName}
      framed
      action={
        mayCreate ? (
          <ButtonLink variant="secondary" size={40} className="event-list__new" to="/events/new">
            <img src={plus} alt="" />새 행사
          </ButtonLink>
        ) : undefined
      }
    >
      <div className="event-list__body">
        {/* 머리 "행사"를 되풀이하던 설명 줄은 뺐다(#483). 개수는 목록이 보여 주고, 조직 이름은 조직을 오갈 수 있을 때만 남긴다(#656). */}
        {showSpaceName ? (
          <div className="event-list__intro">
            <h2 className="event-list__title">{spaceName}의 행사</h2>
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
                  행사를 먼저 만들고 참가자, 준비 업무와 일정은 필요할 때 시작해요.
                </p>
                <ButtonLink variant="primary" size={40} to="/events/new">
                  첫 행사 만들기
                </ButtonLink>
              </>
            ) : (
              <>
                <h3 className="event-list__empty-title">아직 운영하는 행사가 없어요</h3>
                <p className="event-list__empty-copy">관리자가 만든 행사에 운영자로 추가되면 여기에 보여요.</p>
              </>
            )}
          </section>
        ) : null}
        {events.data && events.data.items.length > 0 ? (
          <GroupedRows items={events.data.items} row={(event) => <EventRow event={event} />} />
        ) : null}
        {events.data ? (
          <Pagination className="event-list__pages" page={page} totalPages={events.data.page.totalPages} onPage={setPage} />
        ) : null}
        {extra}
      </div>
    </OperatorShell>
  );
}
