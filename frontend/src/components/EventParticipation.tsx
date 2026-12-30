import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import calendarCheck from "../assets/event-home/calendar-check.svg";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { FormIcon, PersonIcon, PlusIcon, PrintIcon } from "./Icon";
import { OperatorShell } from "./OperatorShell";
import { getApplicationTable, type TableRow } from "../api/applications";
import { listForms } from "../api/forms";
import { isApiError } from "../api/errors";
import type { LifecycleStatus } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { getMe } from "../api/session";
import { OperationDrawer } from "./OperationDrawer";
import { WithdrawnList } from "./ApplicationWithdraw";
import { statusChangeBlocked } from "./applicationStatus";
import { AddressButton } from "./ParticipantAddress";
import { ApplicantTable } from "./applicantTable/ApplicantTable";
import { AttendanceCheckBar, AttendanceCheckDialog, daysBefore, eventToday, useAttendanceCheck } from "./AttendanceCheckBar";
import { CapacityBar, WaitingList } from "./CapacityRoster";
import type { EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { EventScreen } from "./EventScreen";
import { EventSettingsLink } from "./EventSettingsLink";
import { eventContext } from "./eventFormat";
import "./EventHome.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

export function EventParticipation() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <ParticipationBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function Applicants({
  event,
  eventId,
  eventStatus,
  empty,
}: {
  event: EventDetail;
  eventId: string;
  eventStatus: LifecycleStatus;
  empty: ReactNode;
}) {
  const table = useQuery({
    queryKey: queryKeys.applicationTable(eventId),
    queryFn: ({ signal }) => getApplicationTable(eventId, signal),
    enabled: eventId.length > 0,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  // DEC-180: once the event is over its line and column have nothing left to say.
  const loadedCheck = useAttendanceCheck(eventId).data ?? null;
  const check = eventStatus === "ENDED" || eventStatus === "ARCHIVED" ? null : loadedCheck;
  // 지금 할 일 opens this screen with the dialog up.
  const [params, setParams] = useSearchParams();
  const [starting, setStarting] = useState(params.get("check") === "start");
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (table.isPending) {
    return (
      <section className="event-home__applicants">
        <p>불러오는 중이에요.</p>
      </section>
    );
  }
  if (table.isError && isApiError(table.error) && table.error.status === 403) {
    // #1033: the table carries the answers, so it needs PARTICIPANT_READ like the name tags and print sheets.
    return (
      <section className="event-home__applicants">
        <p role="alert">{sentenceLines("참가자 명단을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}</p>
      </section>
    );
  }
  if (table.isError) {
    return (
      <section className="event-home__applicants">
        <p>신청자를 불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(table)}>
          다시 시도
        </RetryButton>
      </section>
    );
  }
  const total = table.data.rows.length;
  if (total === 0 && table.data.withdrawn.length === 0 && table.data.waiting.length === 0) {
    return <>{empty}</>;
  }
  // 수정 (#337) shows for anyone who can change something in the drawer: the memo or the group.
  const effective = permissions.data?.effective ?? [];
  const mayEdit =
    effective.includes("PARTICIPANT_WRITE") || (table.data.groupVisible && effective.includes("GROUP_WRITE"));
  const mayWrite = effective.includes("PARTICIPANT_WRITE") && eventStatus !== "ENDED" && eventStatus !== "ARCHIVED";
  const editRow = editing ? table.data.rows.find((row) => row.applicationId === editing) : undefined;
  return (
    <>
      {notice ? (
        <p className="withdrawn__notice" role="status">
          {sentenceLines(notice)}
        </p>
      ) : null}
      <ApplicantTable
        eventId={eventId}
        table={table.data}
        mayWrite={mayWrite}
        check={check}
        checkBar={(selected, onSelect) =>
          check ? <AttendanceCheckBar event={event} check={check} mayWrite={mayWrite} selected={selected} onSelect={onSelect} /> : null
        }
        capacityBar={<CapacityBar eventId={eventId} mayWrite={mayWrite} />}
        waitingPanel={<WaitingList eventId={eventId} waiting={table.data.waiting} mayWrite={mayWrite} />}
        exportXlsx={effective.includes("DATA_EXPORT")}
        onEdit={mayEdit ? (row: TableRow) => setEditing(row.applicationId) : undefined}
        withdrawnPanel={
          <WithdrawnList
            eventId={eventId}
            withdrawn={table.data.withdrawn}
            blocked={statusChangeBlocked(eventStatus, effective.includes("PARTICIPANT_WRITE"), permissions.isPending)}
          />
        }
        actions={
          <>
            {/* 신청서 설정 (#497): the way to open/close applications and edit questions, in sight on the toolbar.
                The tools sit in one bundle (#913 A-3) so the add action beside it still stands out (#890). */}
            <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/participants/setup`}>
              <FormIcon />
              신청서 설정
            </ButtonLink>
            {/* 신청 주소·참가자 주소와 QR (#497): behind one button instead of under the roster. */}
            <AddressButton eventId={eventId} variant="secondary" />
            {/* 참석 확인 (DEC-180): until it starts; after that its line over the table is the way in. */}
            {mayWrite && check && !check.closesOn && nearStart(event) ? (
              <Button type="button" variant="secondary" size={40} onClick={() => setStarting(true)}>
                <PersonIcon />
                참석 확인
              </Button>
            ) : null}
            {/* 명찰 (#963, #990, DEC-119): the editor previews real names, so it needs PARTICIPANT_READ. */}
            {effective.includes("PARTICIPANT_READ") ? (
              <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/participants/name-tags`}>
                <PrintIcon />
                명찰 만들기
              </ButtonLink>
            ) : null}
          </>
        }
        addAction={
          // 참가자 직접 추가 (DEC-088 §3): also after applications close and at the 현장 desk.
          effective.includes("PARTICIPANT_WRITE") && eventStatus !== "ENDED" && eventStatus !== "ARCHIVED" ? (
            <ButtonLink variant="secondary" size={40} className="roster__add" to={`/events/${eventId}/participants/new`}>
              <PlusIcon />
              참가자 추가
            </ButtonLink>
          ) : null
        }
      />
      {starting && mayWrite && check && !check.closesOn && beforeStart(event) ? (
        <AttendanceCheckDialog
          event={event}
          check={check}
          mode="start"
          waiting={total}
          onClose={() => {
            setStarting(false);
            setParams((before) => {
              before.delete("check");
              return before;
            }, { replace: true });
          }}
        />
      ) : null}
      {editRow ? (
        <OperationDrawer
          eventId={eventId}
          eventStatus={eventStatus}
          table={table.data}
          row={editRow}
          onClose={() => setEditing(null)}
          onWithdrawn={setNotice}
        />
      ) : null}
    </>
  );
}

/** 참석 확인 is offered from two weeks before the first day until it. */
function nearStart(event: EventDetail): boolean {
  return beforeStart(event) && eventToday(event) >= daysBefore(event.startDate, 14);
}

function beforeStart(event: EventDetail): boolean {
  return Boolean(event.startDate) && eventToday(event) < event.startDate!;
}

function ParticipationBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  // Open with nobody yet (#1440): the address is what to send, so it leads the empty state.
  const forms = useQuery({
    queryKey: queryKeys.forms(eventId, 0),
    queryFn: () => listForms(eventId, { page: 0, size: 50 }),
  });
  const registrationOpen = forms.data?.items[0]?.registration === "OPEN";
  const setupPath = `/events/${eventId}/participants/setup`;
  const title = event.name;
  const context = eventContext(event);

  return (
    <OperatorShell
      title="참가 현황"
      spaceName={spaceName}
      eventName={title}
      eventHref={eventId ? `/events/${eventId}` : undefined}
      framed
      wide
      action={
        <EventSettingsLink eventId={eventId} />
      }
    >
      <div className="event-home">
        {context ? (
          <div className="event-home__context">
            <p className="event-home__facts">{context}</p>
          </div>
        ) : null}
        {/* Only while nobody has applied (#497). With applicants the table toolbar carries 신청서 설정 and 주소·QR.
            The "참가자를 받는 방법" cards are gone (#656): they all led to the same 신청서 설정. */}
        <Applicants
          event={event}
          eventId={eventId}
          eventStatus={event.lifecycleStatus}
          empty={
            <>
              <section className="event-home__welcome">
                <span className="event-home__mark" aria-hidden="true">
                  <img src={calendarCheck} alt="" />
                </span>
                <div className="event-home__welcome-copy">
                  <h2>{registrationOpen ? "아직 신청한 사람이 없어요." : "아직 참가자가 없어요."}</h2>
                  <p>
                    {registrationOpen
                      ? "참가 주소를 보내 주세요."
                      : sentenceLines("신청을 열거나 운영자가 직접 추가할 수 있어요. 참가자는 SCENE 계정 없이 링크나 QR로 신청해요.")}
                  </p>
                </div>
                <div className="event-home__welcome-actions">
                  {registrationOpen ? (
                    <>
                      <ButtonLink variant="secondary" size={40} to={setupPath}>
                        신청서 설정
                      </ButtonLink>
                      <AddressButton eventId={eventId} variant="primary" />
                    </>
                  ) : (
                    <>
                      <AddressButton eventId={eventId} />
                      <ButtonLink variant="primary" size={40} to={setupPath}>
                        참가 신청 준비
                      </ButtonLink>
                    </>
                  )}
                </div>
              </section>
            </>
          }
        />
      </div>
    </OperatorShell>
  );
}
