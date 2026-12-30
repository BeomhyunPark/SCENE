import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { getEmergencyContacts } from "../api/emergencyContacts";
import type { EventDetail } from "../api/events";
import type { Printout } from "../api/printout";
import { queryKeys } from "../api/queryKeys";
import type { PublishedSchedule } from "../api/schedule";
import { getShareCard, posterUrl } from "../api/shareCard";
import { eventPeriod } from "../components/apply/eventPeriod";
import { Button } from "../components/Button";
import { useSay } from "../components/eventWordsContext";
import { AddressButton } from "../components/ParticipantAddress";
import { SegmentedControl } from "../components/SegmentedControl";
import { useEventFeatures } from "../components/useEventFeatures";
import { BookletPageView, type BookletCover } from "./BookletPageView";
import { buildPages, foldSides, questionsOf, sharingItems, type BookletPage, type BookletSection } from "./bookletPages";
import "./EventBooklet.css";

type Fold = "fold" | "single";
const ALL: readonly BookletSection[] = ["schedule", "groups", "rooms", "sharing", "contacts"];

/**
 * 책자 (DEC-181): 참가자에게 나눠 주는 A5 책자. 공개한 일정·조·숙소와 비상 연락을 그대로 옮기고, 표지는 주소·QR
 * 창의 포스터다. 전화번호·또래·성별은 넣지 않는다. 나눔 질문은 조 모임 일정의 설명이라 따로 적는 칸이 없다.
 */
export function EventBooklet({
  event,
  spaceName,
  printout,
  schedule,
}: {
  event: EventDetail;
  spaceName?: string;
  printout: Printout;
  schedule: PublishedSchedule;
}) {
  const t = useSay();
  const eventId = event.eventId;
  const href = `/events/${eventId}`;
  const features = useEventFeatures(eventId);
  const contacts = useQuery({ queryKey: queryKeys.emergencyContacts(eventId), queryFn: ({ signal }) => getEmergencyContacts(eventId, signal) });
  const card = useQuery({ queryKey: queryKeys.shareCard(eventId), queryFn: ({ signal }) => getShareCard(eventId, signal) });
  const [off, setOff] = useState<ReadonlySet<BookletSection>>(new Set());
  const [fold, setFold] = useState<Fold>("fold");

  const sharing = sharingItems(schedule);
  const ready: Record<BookletSection, boolean> = {
    schedule: schedule.status === "PUBLISHED",
    groups: printout.groups.groups.length > 0,
    rooms: printout.rooms.rooms.length > 0,
    sharing: sharing.some((item) => questionsOf(item).length > 0),
    contacts: (contacts.data?.length ?? 0) > 0,
  };
  const chosen = new Set(ALL.filter((section) => ready[section] && !off.has(section)));
  const pages = buildPages({ printout, schedule, contacts: contacts.data ?? [], leaderWord: t`조장` }, chosen);
  const cover: BookletCover = {
    eventName: event.name,
    period: eventPeriod(event.startDate ?? null, event.endDate ?? null, event.dates),
    place: event.place ?? null,
    spaceName,
    posterUrl: card.data?.posterId ? posterUrl(card.data.posterId) : null,
  };
  const groupTitle = t`조 편성`;
  const view = (index: number) => <BookletPageView page={pages[index]} number={index + 1} cover={cover} groupTitle={groupTitle} />;

  function row(section: BookletSection, label: string, missing: ReactNode) {
    return (
      <li>
        <label className="booklet__choice">
          <input
            type="checkbox"
            disabled={!ready[section]}
            checked={chosen.has(section)}
            onChange={() =>
              setOff((before) => {
                const next = new Set(before);
                if (!next.delete(section)) next.add(section);
                return next;
              })
            }
          />
          {label}
        </label>
        {ready[section] ? <span className="booklet__count">{pageCount(pages, section)}</span> : missing}
      </li>
    );
  }

  return (
    <div className="booklet">
      <div className="booklet__side">
        <ul className="booklet__choices" aria-label="책자에 넣을 것">
          <li>
            <span className="booklet__cover">표지</span>
            {cover.posterUrl ? <span className="booklet__count">포스터</span> : <AddressButton eventId={eventId} size={32} variant="tertiary" label="포스터 넣기" />}
          </li>
          {row("schedule", "일정표", <Link to={`${href}/schedule`}>공개 전</Link>)}
          {features.has("groups") ? row("groups", t`조 편성`, <Link to={`${href}/groups`}>공개 전</Link>) : null}
          {features.has("rooms") ? row("rooms", "숙소", <Link to={`${href}/rooms`}>공개 전</Link>) : null}
          {sharing.length > 0 ? row("sharing", "나눔 질문", null) : null}
          {sharing.length > 0 ? (
            <li className="booklet__sharing">
              <ul>
                {sharing.map((item) => (
                  <li key={item.itemId}>
                    <span>
                      {item.title}
                      <small>
                        {item.day}일차 {item.startTime}
                      </small>
                    </span>
                    <Link to={`${href}/schedule/${item.itemId}`} aria-label={`${item.title} 질문 ${questionsOf(item).length > 0 ? "고치기" : "쓰기"}`}>
                      {questionsOf(item).length > 0 ? "고치기" : "쓰기"}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ) : null}
          {row("contacts", "비상 연락", <Link to={`${href}/settings`}>쓰기</Link>)}
        </ul>
        <div className="booklet__print">
          <SegmentedControl
            label="인쇄 방식"
            value={fold}
            onChange={setFold}
            options={[
              { value: "fold", label: "A4 접어 묶기" },
              { value: "single", label: "A5 한 쪽씩" },
            ]}
          />
          <p>{fold === "fold" ? `${pages.length}쪽 · A4 ${pages.length / 4}장 · 양면, 짧은 쪽 넘김` : `${pages.length}쪽 · A5`}</p>
          <Button variant="primary" size={40} onClick={() => window.print()}>
            인쇄
          </Button>
        </div>
      </div>
      <div className="booklet__preview">
        {spreads(pages.length).map(([left, right]) => (
          <div key={right} className="booklet__spread">
            <div className="booklet__leaf">{view(left)}</div>
            <div className="booklet__leaf">{view(right)}</div>
          </div>
        ))}
      </div>
      {createPortal(
        <div className={`booklet-paper booklet-paper--${fold}`} aria-hidden="true">
          {/* 종이 크기는 고른 방식마다 달라서 CSS 파일이 아니라 여기서 정한다. 이름 붙인 @page로는 크기가 바뀌지 않는다. */}
          <style>{`@page { size: ${fold === "fold" ? "297mm 210mm" : "148mm 210mm"}; margin: 0; }`}</style>
          {fold === "fold"
            ? foldSides(pages.length).map(([left, right]) => (
                <div key={left} className="booklet-paper__sheet">
                  {view(left)}
                  {view(right)}
                </div>
              ))
            : pages.map((_, index) => (
                <div key={index} className="booklet-paper__sheet">
                  {view(index)}
                </div>
              ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

function pageCount(pages: BookletPage[], section: BookletSection): string {
  if (section === "contacts") return "뒤표지";
  const kind = section === "schedule" ? "day" : section;
  return `${pages.filter((page) => page.kind === kind).length}쪽`;
}

/** 펼친 모양: 겉장(뒤표지·표지) 다음에 안쪽을 두 쪽씩. */
function spreads(count: number): [number, number][] {
  const list: [number, number][] = [[count - 1, 0]];
  for (let at = 1; at < count - 1; at += 2) list.push([at, at + 1]);
  return list;
}
