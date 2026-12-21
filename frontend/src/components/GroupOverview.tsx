import { memo, type PointerEvent as ReactPointerEvent } from "react";
import type { BoardParticipant, Group } from "../api/groups";
import { genderSummary } from "./groupBoardView";
import { leadersFirst } from "./groupMembers";
import { NamePill, RoleBadge } from "./GroupPerson";
import { SeparationGroupChip } from "./GroupSeparationWarnings";
import "./GroupOverview.css";
import { useSay } from "./eventWordsContext";

/**
 * 간단히 보기 (#942, #956)의 조 한 칸: 흰 카드에 조 이름(굵게)과 인원·성별(회색), 그 아래 조원 한 줄씩.
 * 조장·부조장은 맨 위에 둔다(보여 주는 순서만 바꾸고 저장된 순서는 그대로). 참석 막대·시간대별 인원·
 * 또래·크게 보기는 조별 카드에서 본다. 마우스로 이름을 끌어 다른 조나 같은 조의 다른 자리에 놓고, 조 이름
 * 줄을 끌어 조 순서를 바꾼다 (조별 카드와 같은 drop 규칙). 끌지 않고 누르면 인적사항이 뜬다.
 * 끌기 상태는 이 카드에 닿는 것만 받아, 포인터가 다른 카드 위를 지날 때는 다시 그리지 않는다(#1169, GroupCard와 같다).
 */
export const OverviewCard = memo(function OverviewCard({
  group,
  nextGroupId,
  members,
  genderOrder,
  editable,
  peopleDrag,
  movingIds,
  cardDragging,
  dropBefore,
  slotBefore,
  slotAfter,
  onStartPerson,
  onStartGroup,
  onOpenPerson,
}: {
  group: Group;
  nextGroupId: string | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  editable: boolean;
  peopleDrag: boolean;
  movingIds: readonly string[] | null;
  cardDragging: boolean;
  /** GroupCard와 같다: 이 카드 위에 놓일 자리(그 사람 앞 id, 맨 끝 null), 이 카드 위가 아니면 undefined. */
  dropBefore: string | null | undefined;
  slotBefore: boolean;
  slotAfter: boolean;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
  onStartGroup: (event: ReactPointerEvent<HTMLElement>, group: Group, fromGrip: boolean) => void;
  onOpenPerson: (person: BoardParticipant, anchor: HTMLElement) => void;
}) {
  const t = useSay();
  const headingId = `overview-${group.groupId}`;
  const gender = genderSummary(members, genderOrder);
  const shown = leadersFirst(members);
  const cardClass = [
    "event-groups__overview-card",
    peopleDrag ? "event-groups__card--target" : "",
    dropBefore !== undefined ? "event-groups__card--over" : "",
    cardDragging ? "event-groups__card--dragging" : "",
    slotBefore ? "event-groups__card--slot-before" : "",
    slotAfter ? "event-groups__card--slot-after" : "",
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
        onPointerDown={editable ? (event) => onStartGroup(event, group, false) : undefined}
      >
        <h3 id={headingId} className="event-groups__overview-title">
          {group.name}
        </h3>
        <SeparationGroupChip groupId={group.groupId} />
        <span className="event-groups__overview-size">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</span>
      </header>
      {shown.length > 0 ? (
        <ul className="event-groups__overview-members" aria-label={t`${group.name} 조원`}>
          {shown.map((person, index) => {
            const moving = movingIds !== null && movingIds.includes(person.participantId);
            const before = dropBefore === person.participantId;
            return (
              <li
                key={person.participantId}
                className={`event-groups__overview-member${moving ? " event-groups__member--dragging" : ""}${before ? " event-groups__member--drop-before" : ""}`}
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
        <p className="event-groups__overview-empty">{t`조원 없음`}</p>
      )}
    </article>
  );
});

/**
 * 간단히 보기의 사람 한 줄: 조장·부조장 배지, 이름(앞 점이 성별 색), 새가족 '새', 전체 참석이 아니면 작은 참석 pill.
 * 누르면(Enter·Space도) 인적사항이 뜬다. 진짜 button이 아니라 role=button인 것은, 마우스로 끌기가 button
 * 위에서는 시작되지 않기 때문이다(useBoardDrag). 끌고 난 뒤의 click은 끌기가 삼킨다.
 */
export function SimplePerson({ person, onOpen }: { person: BoardParticipant; onOpen: (person: BoardParticipant, anchor: HTMLElement) => void }) {
  const t = useSay();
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
          {person.attendance === "WORSHIP_ONLY" ? t`집회만` : "부분"}
          <span className="event-groups__visually-hidden"> 참석</span>
        </span>
      ) : null}
    </span>
  );
}

/** 간단히 보기의 미배정 참가자 (#956, Figma 272:1153 "미배정 참가자 N명"): 이름만 늘어놓는다. 0명이면 없다. */
export function SimplePool({ people, onOpenPerson }: { people: BoardParticipant[]; onOpenPerson: (person: BoardParticipant, anchor: HTMLElement) => void }) {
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
