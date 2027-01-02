import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getPrintout, type PrintGroup, type PrintRoom } from "../api/printout";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { AUDIENCE_LABEL, getPublishedSchedule, type PublishedSchedule } from "../api/schedule";
import { EventBooklet } from "../booklet/EventBooklet";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { SegmentedControl } from "./SegmentedControl";
import "./EventHome.css";
import "./EventPrint.css";
import "./printSheets.css";
import { EventSigns } from "../signs/EventSigns";
import { KINDS } from "../signs/signSettings";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";
import { useBack } from "./useBack";

const SHEETS = ["groups", "rooms", "schedule", "booklet", "signs"] as const;
export type PrintSheet = (typeof SHEETS)[number];

/**
 * 전날 인쇄본 (J11 #960): the published groups, rooms and schedule on paper, for the front desk and the group
 * leaders if the server stops on the day. One sheet at a time; 인쇄 opens the browser's print dialog. Only the
 * latest publications are read, never the working copy. No Figma frame (제품 UI 파일 80. REFERENCES에 인쇄 화면이
 * 없다): existing tokens and the table look of 식수 현황. Print rules are in printSheets.css.
 */
export function EventPrint() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <PrintBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function PrintBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const t = useSay();
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const back = useBack({ to: `${eventHref}/field`, label: "현장 운영" });
  // 디자인 화면의 "열기"는 그 종류로 바로 연다.
  const [params] = useSearchParams();
  const [sheet, setSheet] = useState<PrintSheet>(() => SHEETS.find((one) => one === params.get("sheet")) ?? "groups");
  const printout = useQuery({ queryKey: queryKeys.printout(eventId), queryFn: ({ signal }) => getPrintout(eventId, signal) });
  const schedule = useQuery({
    queryKey: queryKeys.publishedSchedulePrint(eventId),
    queryFn: ({ signal }) => getPublishedSchedule(eventId, signal),
  });
  const current = sheet === "schedule" || sheet === "booklet" ? schedule : printout;

  return (
    <OperatorShell
      title="인쇄본"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
      wide
      leading={<BackLink {...back} />}
    >
      <div className="print-sheets event-home">
        <div className="print-sheets__bar">
          <SegmentedControl
            label="인쇄본 종류"
            value={sheet}
            onChange={setSheet}
            options={[
              { value: "groups", label: t`조별` },
              { value: "rooms", label: "방별" },
              { value: "schedule", label: "일정표" },
              { value: "booklet", label: "책자" },
              { value: "signs", label: "안내 표지" },
            ]}
          />
          {sheet === "booklet" || sheet === "signs" ? null : (
            <Button variant="primary" size={40} disabled={!current.data} onClick={() => window.print()}>
              인쇄
            </Button>
          )}
        </div>
        {current.isPending ? <p role="status">불러오는 중이에요.</p> : null}
        {current.isError ? (
          isApiError(current.error) && current.error.status === 403 ? (
            <p role="alert">{sentenceLines("인쇄본을 볼 권한이 없어요. 행사 Owner에게 요청해 주세요.")}</p>
          ) : (
            <div className="print-sheets__error">
              <p role="alert">불러오지 못했어요.</p>
              <RetryButton onClick={() => reloadQuery(current)}>다시 시도</RetryButton>
            </div>
          )
        ) : null}
        {sheet === "groups" && printout.data ? (
          printout.data.groups.groups.length === 0 ? (
            <p role="status">{t`공개한 조가 없어요.`}</p>
          ) : (
            <GroupSheets groups={printout.data.groups.groups} contact={printout.data.groups.contactIncluded} />
          )
        ) : null}
        {sheet === "rooms" && printout.data ? (
          printout.data.rooms.rooms.length === 0 ? (
            <p role="status">공개한 방이 없어요.</p>
          ) : (
            <RoomSheets rooms={printout.data.rooms.rooms} />
          )
        ) : null}
        {sheet === "booklet" && schedule.data ? (
          <EventBooklet event={event} spaceName={spaceName} schedule={schedule.data} />
        ) : null}
        {sheet === "signs" && printout.data ? (
          <EventSigns event={event} kind={KINDS.find((one) => one === params.get("kind"))} spaceName={spaceName ?? event.spaceName} printout={printout.data} schedule={schedule.data} />
        ) : null}
        {sheet === "schedule" && schedule.data ? <ScheduleSheets schedule={schedule.data} /> : null}
      </div>
    </OperatorShell>
  );
}

function GroupSheets({ groups, contact }: { groups: PrintGroup[]; contact: boolean }) {
  const t = useSay();
  return (
    <div className="print-sheets__list">
      {groups.map((group) => {
        const leaders = group.members.filter((member) => member.leader).map((member) => member.name);
        return (
          <section key={group.groupId} className="print-block" aria-label={group.name}>
            <h2>
              {group.name}
              {leaders.length > 0 ? <span className="print-block__sub"> {t`· 조장`} {leaders.join(", ")}</span> : null}
            </h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">이름</th>
                  <th scope="col">{t`또래`}</th>
                  <th scope="col">성별</th>
                  <th scope="col">방</th>
                  {contact ? <th scope="col">전화</th> : null}
                  <th scope="col" className="print-block__check">
                    확인
                  </th>
                </tr>
              </thead>
              <tbody>
                {group.members.map((member) => (
                  <tr key={member.participantId}>
                    <td>{member.name}</td>
                    <td>{member.cohort ?? ""}</td>
                    <td>{member.gender ?? ""}</td>
                    <td>{member.room ?? ""}</td>
                    {contact ? <td>{member.phoneLast4 ?? ""}</td> : null}
                    <td className="print-block__check">
                      <span className="print-box" aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

function RoomSheets({ rooms }: { rooms: PrintRoom[] }) {
  const t = useSay();
  return (
    <div className="print-sheets__list">
      {rooms.map((room) => (
        <section key={room.roomId} className="print-block" aria-label={room.name}>
          <h2>
            {room.name}
            {room.locationNote ? <span className="print-block__sub"> · {room.locationNote}</span> : null}
          </h2>
          <table>
            <thead>
              <tr>
                <th scope="col">이름</th>
                <th scope="col">{t`조`}</th>
              </tr>
            </thead>
            <tbody>
              {room.members.map((member) => (
                <tr key={member.participantId}>
                  <td>{member.name}</td>
                  <td>{member.group ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function ScheduleSheets({ schedule }: { schedule: PublishedSchedule }) {
  const t = useSay();
  if (schedule.status === "NOT_PUBLISHED") return <p role="status">공개한 일정표가 없어요.</p>;
  return (
    <div className="print-sheets__list">
      {schedule.days.map((day) => {
        // 이 종이는 조장·안내데스크에 나눠 준다: 운영진 전용 일정은 빼고, 조장 전용은 표시해 남긴다.
        const items = schedule.items.filter((item) => item.day === day.day && item.audience !== "STAFF");
        if (items.length === 0) return null;
        return (
          <section key={day.day} className="print-block print-block--day" aria-label={`${day.day}일차`}>
            <h2>
              {day.day}일차<span className="print-block__sub"> · {day.dayLabel}</span>
            </h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">시간</th>
                  <th scope="col">일정</th>
                  <th scope="col">장소</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.itemId}>
                    <td className="print-block__time">
                      {item.startTime}
                      {item.endTime ? `–${item.endTime}` : ""}
                    </td>
                    <td>
                      {item.title}
                      {item.audience === "LEADERS" ? <span className="print-block__sub"> · {t(AUDIENCE_LABEL.LEADERS)}만</span> : null}
                    </td>
                    <td>{item.place ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
