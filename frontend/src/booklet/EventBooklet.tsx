import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { getEmergencyContacts } from "../api/emergencyContacts";
import { getEventDesign } from "../api/eventDesigns";
import type { EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { PublishedSchedule } from "../api/schedule";
import { getShareCard, posterUrl } from "../api/shareCard";
import { eventPeriod } from "../components/apply/eventPeriod";
import { Button } from "../components/Button";
import { AddressButton } from "../components/ParticipantAddress";
import { RetryButton } from "../components/RetryButton";
import { SegmentedControl } from "../components/SegmentedControl";
import { BookletPageView, type BookletCover } from "./BookletPageView";
import { buildPages, foldSides, questionsOf, sharingItems, type BookletPage, type BookletSection } from "./bookletPages";
import { BACK_KIND, readBookletBack } from "./bookletBack";
import { coverArt } from "./coverArt";
import "./EventBooklet.css";

type Fold = "fold" | "single";
const ALL: readonly BookletSection[] = ["schedule", "sharing", "contacts"];

/**
 * 책자 (DEC-181): 참가자에게 나눠 주는 A5 책자. 공개한 일정과 비상 연락을 그대로 옮기고, 표지는 주소·QR 창의
 * 포스터다. 조와 숙소는 넣지 않는다(사용자 결정 2026-12-30: 휴대폰에 나오고 막판에 바뀐다).
 * 나눔 질문은 조 모임 일정의 설명이라 따로 적는 칸이 없다.
 */
export function EventBooklet({
  event,
  spaceName,
  schedule,
}: {
  event: EventDetail;
  spaceName?: string;
  schedule: PublishedSchedule;
}) {
  const eventId = event.eventId;
  const href = `/events/${eventId}`;
  const contacts = useQuery({ queryKey: queryKeys.emergencyContacts(eventId), queryFn: ({ signal }) => getEmergencyContacts(eventId, signal) });
  const card = useQuery({ queryKey: queryKeys.shareCard(eventId), queryFn: ({ signal }) => getShareCard(eventId, signal) });
  const posterId = card.data?.posterId ?? null;
  // 뒤표지를 읽지 못해도 책자는 찍을 수 있다.
  const made = useQuery({ queryKey: queryKeys.eventDesign(eventId, BACK_KIND), queryFn: ({ signal }) => getEventDesign(eventId, BACK_KIND, readBookletBack, signal), retry: false });
  const back = made.data?.document?.poster === posterId ? made.data.document.back : null;
  const art = useQuery({
    queryKey: [...queryKeys.shareCard(eventId), "booklet-cover", posterId, back ? made.data?.version : 0],
    queryFn: () => coverArt(posterUrl(posterId!), back),
    enabled: posterId !== null && !made.isPending,
    staleTime: Infinity,
  });
  const [off, setOff] = useState<ReadonlySet<BookletSection>>(new Set());
  const [fold, setFold] = useState<Fold>("fold");

  const parts = [contacts, card, ...(posterId ? [art] : [])];
  const failed = parts.filter((part) => part.isError);
  const loaded = parts.every((part) => part.isSuccess);

  const sharing = sharingItems(schedule);
  const ready: Record<BookletSection, boolean> = {
    schedule: schedule.status === "PUBLISHED",
    sharing: sharing.some((item) => questionsOf(item).length > 0),
    contacts: (contacts.data?.length ?? 0) > 0,
  };
  const chosen = new Set(ALL.filter((section) => ready[section] && !off.has(section)));
  const pages = buildPages({ schedule, contacts: contacts.data ?? [] }, chosen);
  const cover: BookletCover = {
    eventName: event.name,
    period: eventPeriod(event.startDate ?? null, event.endDate ?? null, event.dates),
    place: event.place ?? null,
    spaceName,
    art: art.data ?? null,
  };
  const view = (index: number) => <BookletPageView page={pages[index]} number={index + 1} cover={cover} />;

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

  const preview = (
    <>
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
    </>
  );

  return (
    <div className="booklet">
      <div className="booklet__side">
        <ul className="booklet__choices" aria-label="책자에 넣을 것">
          <li>
            <span className="booklet__cover">표지</span>
            {card.data?.canEdit && !posterId ? (
              <AddressButton eventId={eventId} size={32} variant="tertiary" label="포스터 넣기" />
            ) : (
              <span className="booklet__count">{posterId ? "포스터" : "행사 이름"}</span>
            )}
          </li>
          {row("schedule", "일정표", <Link to={`${href}/schedule`}>공개 전</Link>)}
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
                    <Link to={`${href}/schedule/${item.itemId}`} aria-label={`${item.title} 질문 ${questionsOf(item).length > 0 ? "수정하기" : "쓰기"}`}>
                      {questionsOf(item).length > 0 ? "수정하기" : "쓰기"}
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
          <Button variant="primary" size={40} disabled={!loaded} onClick={() => window.print()}>
            인쇄
          </Button>
        </div>
      </div>
      {failed.length > 0 ? (
        <div className="print-sheets__error">
          <p role="alert">불러오지 못했어요.</p>
          <RetryButton onClick={() => failed.forEach((part) => reloadQuery(part))}>다시 시도</RetryButton>
        </div>
      ) : null}
      {failed.length === 0 && !loaded ? <p role="status">불러오는 중이에요.</p> : null}
      {loaded ? preview : null}
    </div>
  );
}

function pageCount(pages: BookletPage[], section: BookletSection): string {
  const kind = section === "schedule" ? "day" : section;
  return `${pages.filter((page) => page.kind === kind).length}쪽`;
}

/** 펼친 모양: 겉장(뒤표지·표지) 다음에 안쪽을 두 쪽씩. */
function spreads(count: number): [number, number][] {
  const list: [number, number][] = [[count - 1, 0]];
  for (let at = 1; at < count - 1; at += 2) list.push([at, at + 1]);
  return list;
}
