import { Fragment, memo, type PointerEvent as ReactPointerEvent } from "react";
import type { AttendanceSlot, BoardParticipant, Group } from "../api/groups";
import { ApplicantDetailLink } from "./ApplicantLink";
import { Grip } from "./BoardParts";
import { AttendanceBar } from "./GroupAttendance";
import { groupName } from "./groupBoardView";
import { AttendanceTag, NamePill, STAFF_WORD } from "./GroupPerson";
import { participantLabel } from "./participantLabel";

/**
 * One card in the 미배정 grid: 명함 비율 카드에 이름·참석 배지, 참석 막대, 소속 순서로 둔다(#496의 행 목록을 카드로
 * 되돌림 — 이름이 잘리지 않고 한눈에 훑기 쉽다). Pressing the card picks the person; the grip drags on touch.
 * 이 카드의 값(고름, 끌리는 중)이 바뀔 때만 다시 그린다(#1169): 콜백은 판이 한 번만 만든 것을 받는다.
 */
export const PoolCard = memo(function PoolCard({
  person,
  slots,
  groups,
  showGroup,
  selectable,
  checked,
  dragging,
  onToggle,
  onStart,
}: {
  person: BoardParticipant;
  slots: AttendanceSlot[] | null;
  groups: Group[];
  showGroup: boolean;
  selectable: boolean;
  checked: boolean;
  dragging: boolean;
  onToggle: (participantId: string) => void;
  onStart: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
}) {
  const label = participantLabel(person);
  const metaParts = [person.staff ? STAFF_WORD : null, person.gender?.label, person.middleGroup, person.cell, showGroup ? groupName(groups, person.groupId) : null].filter(
    (part): part is string => Boolean(part),
  );
  // 새가족은 이름 칸 배지 대신 맨 아랫줄의 '새가족' 글씨를 살짝 강조해 보인다. 판정은 배지와 같은 person.newcomer이고,
  // 신청서 답이 "새가족"이라고 적히지 않았어도 새가족이면 '새가족' 조각을 성별 뒤에 끼워 강조한다.
  const meta = metaParts.map((text) => ({ text, strong: person.newcomer && text.includes("새가족") }));
  if (person.newcomer && !meta.some((part) => part.strong)) meta.splice((person.staff ? 1 : 0) + (person.gender ? 1 : 0), 0, { text: "새가족", strong: true });
  // 참석 막대가 있으면 막대 색이 전체/부분을 말하니 글씨는 화면 읽기용으로만 둔다. 막대 색이 없으면(참석 칸 정보 없음·참석 칸 모름) 글씨가 유일한 표시다.
  const barShown = slots !== null && slots.length > 0 && person.slotIds !== null;
  const body = (
    <>
      <span className="event-groups__card-name">
        {selectable ? (
          <input type="checkbox" checked={checked} onChange={() => onToggle(person.participantId)} aria-label={`${label} 고르기`} />
        ) : null}
        <NamePill person={person} link={!selectable} showNewcomer={false} fit />
        <span className="event-groups__card-tools">
          {barShown ? <AttendanceTag person={person} quiet /> : null}
          {selectable ? <ApplicantDetailLink applicationId={person.applicationId} label={label} /> : null}
          {selectable ? <Grip label={`${label} 끌어서 옮기기`} onStart={(event) => onStart(event, person, true)} /> : null}
        </span>
      </span>
      {/* 막대가 없으면 막대 자리에 한 줄로 '참석 칸 모름 · 부분 참석'(또는 참석 글씨만) — 카드 높이가 다른 카드와 같다. */}
      <span className="event-groups__pool-slots">
        <AttendanceBar slots={slots} person={person} />
        {barShown ? null : (
          <>
            {slots !== null && slots.length > 0 ? <span className="event-groups__pool-slots-sep" aria-hidden="true">·</span> : null}
            <AttendanceTag person={person} />
          </>
        )}
      </span>
      <span className="event-groups__pool-meta">
        {meta.length > 0 ? (
          <span className="event-groups__meta">
            {meta.map((part, index) => (
              <Fragment key={index}>
                {index > 0 ? " · " : null}
                {part.strong ? <strong className="event-groups__pool-newcomer">{part.text}</strong> : part.text}
              </Fragment>
            ))}
          </span>
        ) : null}
      </span>
    </>
  );
  if (!selectable) return <div className="event-groups__pool-card event-groups__pool-card--card">{body}</div>;
  return (
    <label
      className={`event-groups__pool-card event-groups__pool-card--card event-groups__pool-card--selectable scene-press scene-press--row${checked ? " event-groups__pool-card--checked" : ""}${dragging ? " event-groups__pool-card--dragging" : ""}`}
      onPointerDown={(event) => onStart(event, person, false)}
    >
      {body}
    </label>
  );
});
