import { memo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { GROUP_NAME_MAX, type AttendanceSlot, type BoardParticipant, type Group } from "../api/groups";
import { Grip } from "./BoardParts";
import { Button } from "./Button";
import { AttendanceBar, SlotHeadcount, SlotHeader } from "./GroupAttendance";
import { ATTENDANCE_LABEL, attendanceCounts, cohortAverage, cohortItems, genderSummary } from "./groupBoardView";
import { AttendanceTag, NamePill, RoleBadge } from "./GroupPerson";
import { SeparationGroupChip } from "./GroupSeparationWarnings";
import { ExpandIcon } from "./Icon";
import { participantLabel } from "./participantLabel";
import { RowMenu } from "./RowMenu";
import { useSay } from "./eventWordsContext";

/**
 * 조 카드 하나. 끌기 상태는 이 카드에 닿는 것만 받는다(#1169): 끌리는 사람, 이 카드 위에 놓일 자리, 조 순서 끌기의 자리.
 * 그래서 포인터가 다른 카드 위를 지나는 동안 이 카드는 다시 그려지지 않는다. 콜백은 판이 한 번만 만든 것을 받는다.
 */
export const GroupCard = memo(function GroupCard({
  nextGroupId,
  peopleDrag,
  movingIds,
  cardDragging,
  dropBefore,
  slotBefore,
  slotAfter,
  onStartPerson,
  onStartGroup,
  onStep,
  group,
  slots,
  members,
  genderOrder,
  first,
  last,
  editable,
  busy,
  selected,
  chosenCount,
  dim,
  renaming,
  onToggle,
  onSend,
  onRenameStart,
  onRenameCancel,
  onRename,
  onShift,
  onDelete,
  onExpand,
}: {
  group: Group;
  slots: AttendanceSlot[] | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  first: boolean;
  last: boolean;
  editable: boolean;
  busy: boolean;
  selected: ReadonlySet<string>;
  chosenCount: number;
  dim: (person: BoardParticipant) => boolean;
  renaming: boolean;
  onToggle: (participantId: string) => void;
  onSend: (group: Group) => void;
  onRenameStart: (group: Group) => void;
  onRenameCancel: () => void;
  onRename: (group: Group, name: string) => void;
  onShift: (group: Group, by: -1 | 1) => void;
  onDelete: (group: Group) => void;
  onExpand: (group: Group) => void;
  nextGroupId: string | null;
  /** 사람을 끄는 중이다(어느 카드든 놓을 수 있다). */
  peopleDrag: boolean;
  /** 끌리는 사람들. 사람을 끄는 중이 아니면 null. */
  movingIds: readonly string[] | null;
  /** 이 조 카드를 끄는 중이다. */
  cardDragging: boolean;
  /** 사람을 이 카드 위에 놓으면 들어갈 자리: 그 사람 앞(id), 맨 끝(null). 이 카드 위가 아니면 undefined. */
  dropBefore: string | null | undefined;
  /** 조 순서 끌기에서 이 카드 앞(뒤)에 놓인다. */
  slotBefore: boolean;
  slotAfter: boolean;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
  onStartGroup: (event: ReactPointerEvent<HTMLElement>, group: Group, fromGrip: boolean) => void;
  onStep: (person: BoardParticipant, by: -1 | 1) => void;
}) {
  const t = useSay();
  const [draft, setDraft] = useState(group.name);
  const gender = genderSummary(members, genderOrder);
  const cohort = cohortItems(members);
  const cohortMean = cohortAverage(members);
  const attendance = attendanceCounts(members, t);
  const headingId = `group-${group.groupId}`;
  const overHere = dropBefore !== undefined;
  const overEnd = dropBefore === null;
  const cardClass = [
    "event-groups__card",
    peopleDrag ? "event-groups__card--target" : "",
    overHere ? "event-groups__card--over" : "",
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
      <header className="event-groups__card-head" onPointerDown={(event) => onStartGroup(event, group, false)}>
        <div className="event-groups__card-title-row">
          {editable ? (
            <Grip
              label={t`${group.name} 조 끌어서 순서 바꾸기`}
              onStart={(event) => onStartGroup(event, group, true)}
              hint={t`조 순서는 메뉴의 '앞으로'·'뒤로'로도 바꿀 수 있어요`}
            />
          ) : null}
          <h3 id={headingId} className="event-groups__card-title">
            {group.name}
          </h3>
          <SeparationGroupChip groupId={group.groupId} />
          <button
            type="button"
            className="event-groups__menu-button event-groups__expand-button"
            aria-label={`${group.name} 크게 보기`}
            title="크게 보기"
            onClick={() => onExpand(group)}
          >
            <ExpandIcon />
          </button>
          {editable && !renaming ? (
            <RowMenu
              label={t`${group.name} 조 메뉴`}
              trigger={{ className: "event-groups__menu-button event-groups__menu-button--more", content: "•••", labelled: true, align: "end" }}
              items={[
                {
                  label: "이름 바꾸기",
                  disabled: busy,
                  onSelect: () => {
                    setDraft(group.name);
                    onRenameStart(group);
                  },
                },
                { label: "앞으로 옮기기", disabled: busy || first, onSelect: () => onShift(group, -1) },
                { label: "뒤로 옮기기", disabled: busy || last, onSelect: () => onShift(group, 1) },
                { label: "삭제", danger: true, disabled: busy, onSelect: () => onDelete(group) },
              ]}
            />
          ) : null}
        </div>
        {/* 한 줄 요약: 인원 · 성별, 그 아래 참석 칩과 또래. 카드 머리 높이를 줄여 조원이 먼저 보이게 한다. */}
        <p className="event-groups__card-gender">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</p>
        {attendance.length > 0 ? (
          <div className="event-groups__card-pills">
            {attendance.map((item) => (
              <span key={item.value} className={`event-groups__pill event-groups__pill--${item.value.toLowerCase()}`}>
                {item.label} {item.count}
              </span>
            ))}
          </div>
        ) : null}
        {cohort.length > 0 ? (
          <p className="event-groups__card-dist">
            <span className="event-groups__card-dist-item">{cohortMean ? t`평균 또래: ${cohortMean} /` : t`또래:`}</span>{" "}
            {cohort.map((item, index) => (
              <span key={item}>
                {index > 0 ? " · " : null}
                <span className="event-groups__card-dist-item">{item}</span>
              </span>
            ))}
          </p>
        ) : null}
        {renaming ? (
          <form
            className="event-groups__rename"
            onSubmit={(submit) => {
              submit.preventDefault();
              onRename(group, draft);
            }}
          >
            <label className="event-groups__visually-hidden" htmlFor={`${headingId}-name`}>
              {group.name} 새 이름
            </label>
            <input
              id={`${headingId}-name`}
              className="event-groups__input"
              value={draft}
              maxLength={GROUP_NAME_MAX}
              autoFocus
              onChange={(change) => setDraft(change.target.value)}
              onKeyDown={(key) => {
                if (key.key === "Escape") onRenameCancel();
              }}
            />
            <Button type="submit" variant="primary" size={32} disabled={busy}>
              저장
            </Button>
            <Button type="button" variant="tertiary" size={32} onClick={onRenameCancel}>
              취소
            </Button>
          </form>
        ) : null}
      </header>
      {members.length === 0 ? (
        <p className="event-groups__card-empty">{t`아직 조원이 없어요.`}</p>
      ) : (
        <>
        <div className="event-groups__roster">
        <SlotHeader slots={slots} lead="이름" />
        <ul className="event-groups__members" aria-label={t`${group.name} 조원`}>
          {members.map((person, index) => (
            <MemberRow
              key={person.participantId}
              person={person}
              groupId={group.groupId}
              nextId={members[index + 1]?.participantId ?? ""}
              slots={slots}
              editable={editable}
              checked={selected.has(person.participantId)}
              dimmed={dim(person)}
              moving={movingIds !== null && movingIds.includes(person.participantId)}
              dropBefore={dropBefore === person.participantId}
              onToggle={onToggle}
              onStartPerson={onStartPerson}
              onStep={onStep}
            />
          ))}
        </ul>
        </div>
        </>
      )}
      {/* 끌어 놓는 칸과 "고른 사람 보내기"는 같은 자리·같은 높이다. 사람을 고를 때 카드 높이가 바뀌어 화면이 흔들리지 않게 한다. */}
      {editable ? (
        <div
          className={`event-groups__drop-end${peopleDrag ? " event-groups__drop-end--active" : ""}${overEnd ? " event-groups__drop-end--over" : ""}${chosenCount > 0 && !peopleDrag ? " event-groups__drop-end--send" : ""}`}
          data-drop="group"
          data-group-id={group.groupId}
        >
          {chosenCount > 0 && !peopleDrag ? (
            <Button type="button" variant="secondary" size={32} className="event-groups__send" disabled={busy} onClick={() => onSend(group)}>
              고른 {chosenCount}{t`명 이 조로 보내기`}
            </Button>
          ) : (
            <span aria-hidden="true">+ 여기로 끌어서 추가</span>
          )}
        </div>
      ) : null}
      <SlotHeadcount slots={slots} members={members} compact />
    </article>
  );
});

/** 조원 한 줄. 이 줄의 값(고름, 흐림, 끌리는 중, 앞에 놓일 자리)이 바뀔 때만 다시 그린다(#1169). */
const MemberRow = memo(function MemberRow({
  person,
  groupId,
  nextId,
  slots,
  editable,
  checked,
  dimmed,
  moving,
  dropBefore,
  onToggle,
  onStartPerson,
  onStep,
}: {
  person: BoardParticipant;
  groupId: string;
  nextId: string;
  slots: AttendanceSlot[] | null;
  editable: boolean;
  checked: boolean;
  dimmed: boolean;
  moving: boolean;
  dropBefore: boolean;
  onToggle: (participantId: string) => void;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: BoardParticipant, fromGrip: boolean) => void;
  onStep: (person: BoardParticipant, by: -1 | 1) => void;
}) {
  const t = useSay();
  const label = participantLabel(person);
  return (
    <li
      className={`event-groups__member${dimmed ? " event-groups__member--dim" : ""}${checked ? " event-groups__member--checked" : ""}${moving ? " event-groups__member--dragging" : ""}${dropBefore ? " event-groups__member--drop-before" : ""}${person.leader ? " event-groups__member--leader" : ""}`}
      data-drop="member"
      data-group-id={groupId}
      data-participant-id={person.participantId}
      data-next-id={nextId}
      title={`${t(ATTENDANCE_LABEL[person.attendance])}${person.gender ? ` · ${person.gender.label}` : ""}`}
      onPointerDown={(event) => onStartPerson(event, person, false)}
    >
      <span className="event-groups__member-lead">
        {editable ? (
          <input type="checkbox" checked={checked} onChange={() => onToggle(person.participantId)} aria-label={`${label} 고르기`} />
        ) : null}
        {editable ? (
          <Grip
            label={`${label} 순서 옮기기`}
            hint={t`위아래 화살표로 조 안 순서를 바꿔요`}
            onStart={(event) => onStartPerson(event, person, true)}
            onKeyDown={(key) => {
              if (key.key === "ArrowUp" || key.key === "ArrowDown") {
                key.preventDefault();
                onStep(person, key.key === "ArrowUp" ? -1 : 1);
              }
            }}
          />
        ) : null}
        <RoleBadge person={person} compact />
        <NamePill person={person} compact fit />
      </span>
      {slots && slots.length > 0 ? <AttendanceBar slots={slots} person={person} /> : <AttendanceTag person={person} />}
    </li>
  );
});
