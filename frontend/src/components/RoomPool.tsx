import { memo, type PointerEvent as ReactPointerEvent } from "react";
import type { AttendanceSlot } from "../api/groups";
import type { Room, RoomParticipant } from "../api/rooms";
import { ApplicantDetailLink } from "./ApplicantLink";
import { AnswerSelect, FilterSelect, Grip } from "./BoardParts";
import { Button } from "./Button";
import { AttendanceBar } from "./GroupAttendance";
import { participantLabel } from "./participantLabel";
import { NamePill } from "./RoomCard";
import {
  ANY,
  EMPTY_ROOM_FILTERS,
  LODGING_LABEL,
  filterOptions,
  hasAnswerFilter,
  nightsText,
  roomName,
  type GenderOption,
  type RoomAssignmentFilter,
  type RoomFilters,
} from "./roomBoardView";
import { useSay, useWords } from "./eventWordsContext";
import { nameSearchExample } from "../api/eventWords";

export function Filters({
  filters,
  options,
  onChange,
}: {
  filters: RoomFilters;
  options: ReturnType<typeof filterOptions>;
  onChange: (filters: RoomFilters) => void;
}) {
  const t = useSay();
  const words = useWords();
  const set = (patch: Partial<RoomFilters>) => onChange({ ...filters, ...patch });
  const active = hasAnswerFilter(filters) || filters.assignment !== "unassigned";
  return (
    <div className="event-groups__filters" role="group" aria-label="참가자 거르기">
      <label className="event-groups__field event-groups__field--search">
        <span className="event-groups__field-label">이름 검색</span>
        <input
          className="event-groups__input"
          type="search"
          value={filters.q}
          placeholder={nameSearchExample(words)}
          autoComplete="off"
          onChange={(change) => set({ q: change.target.value })}
        />
      </label>
      <FilterSelect
        label="배정 상태"
        value={filters.assignment}
        options={[
          { value: "unassigned", label: "미배정" },
          { value: "assigned", label: "배정됨" },
          { value: "review", label: "다시 볼 것" },
          { value: "all", label: "전체" },
        ]}
        onChange={(value) => set({ assignment: value as RoomAssignmentFilter })}
      />
      <AnswerSelect label="성별" value={filters.gender} options={options.gender} onChange={(gender) => set({ gender })} />
      <AnswerSelect label={t`또래`} value={filters.cohort} options={options.cohort} onChange={(cohort) => set({ cohort })} />
      <FilterSelect
        label="참석 방식"
        value={filters.attendance}
        options={[
          { value: ANY, label: "전체" },
          { value: "FULL", label: "전체 참석" },
          { value: "PARTIAL", label: "부분 참석" },
          { value: "WORSHIP_ONLY", label: t`집회만` },
        ]}
        onChange={(attendance) => set({ attendance })}
      />
      <AnswerSelect label="숙박" value={filters.lodging} options={options.lodging} onChange={(lodging) => set({ lodging })} />
      {options.group.length > 0 ? <AnswerSelect label={t`조`} value={filters.group} options={options.group} onChange={(group) => set({ group })} /> : null}
      {active ? (
        <Button type="button" variant="tertiary" size={40} onClick={() => onChange(EMPTY_ROOM_FILTERS)}>
          초기화
        </Button>
      ) : null}
    </div>
  );
}

/** 미배정 카드 하나. memo라 이 카드의 값(고름, 끌리는 중)이 바뀔 때만 다시 그린다(#1169). */
export const PoolCard = memo(function PoolCard({
  person,
  slots,
  rooms,
  genderOptions,
  showRoom,
  selectable,
  checked,
  dragging,
  onToggle,
  onStart,
}: {
  person: RoomParticipant;
  slots: AttendanceSlot[] | null;
  rooms: Room[];
  genderOptions: GenderOption[];
  showRoom: boolean;
  selectable: boolean;
  checked: boolean;
  dragging: boolean;
  onToggle: (participantId: string) => void;
  onStart: (event: ReactPointerEvent<HTMLElement>, person: RoomParticipant, fromGrip: boolean) => void;
}) {
  const label = participantLabel(person);
  const blockedHere = person.lodging === "NOT_LODGING" && person.roomId === null;
  const canPick = selectable && !blockedHere;
  const meta = [person.gender?.label, person.group?.name, showRoom ? roomName(rooms, person.roomId) : null].filter(Boolean);
  const body = (
    <>
      <span className="event-groups__card-name">
        {canPick ? <input type="checkbox" checked={checked} onChange={() => onToggle(person.participantId)} aria-label={`${label} 고르기`} /> : null}
        <NamePill person={person} genderOptions={genderOptions} link={!canPick} />
        {canPick ? <ApplicantDetailLink applicationId={person.applicationId} label={label} /> : null}
        {person.review ? (
          <span className="event-rooms__flag" title="다시 볼 것">
            ⚑<span className="event-groups__visually-hidden"> 다시 볼 것</span>
          </span>
        ) : null}
        {canPick ? <Grip label={`${label} 끌어서 옮기기`} onStart={(event) => onStart(event, person, true)} /> : null}
      </span>
      <span className="event-groups__pool-slots">
        <AttendanceBar slots={slots} person={person} />
      </span>
      <span className="event-groups__pool-meta">
        <span className={`event-rooms__tag event-rooms__tag--${person.lodging.toLowerCase().replace("_", "-")}`}>
          {person.lodging === "LODGING" ? nightsText(person) : LODGING_LABEL[person.lodging]}
        </span>
        {meta.length > 0 ? <span className="event-groups__meta">{meta.join(" · ")}</span> : null}
      </span>
      {blockedHere && selectable ? <span className="event-rooms__blocked-note">방에 넣을 수 없어요</span> : null}
    </>
  );
  if (!canPick) return <div className={`event-groups__pool-card${blockedHere ? " event-rooms__pool-card--blocked" : ""}`}>{body}</div>;
  return (
    <label
      className={`event-groups__pool-card event-groups__pool-card--selectable scene-press scene-press--row${checked ? " event-groups__pool-card--checked" : ""}${dragging ? " event-groups__pool-card--dragging" : ""}`}
      onPointerDown={(event) => onStart(event, person, false)}
    >
      {body}
    </label>
  );
});
