import { memo, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { AttendanceSlot } from "../api/groups";
import type { Room, RoomFields, RoomParticipant } from "../api/rooms";
import { Grip } from "./BoardParts";
import { Button } from "./Button";
import { AttendanceBar, SlotHeader } from "./GroupAttendance";
import { ATTENDANCE_LABEL } from "./groupBoardView";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icon";
import { IconButton, IconButtonGroup } from "./IconButton";
import { participantLabel } from "./participantLabel";
import { PersonName } from "./PersonName";
import { genderTone, nightsText, warningText, type GenderOption } from "./roomBoardView";
import { RoomForm } from "./RoomForm";
import { seatsLeft, seatsShort } from "./rideBoardView";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/**
 * 방 카드 하나. memo라 이 방의 값(방, 사람, 고름, 끌어 놓을 자리)이 바뀔 때만 다시 그린다(#1169). 콜백은 판이 한 번만 만든
 * 것을 받고, 사람 줄도 따로 memo라 체크 하나에 방 안 모든 줄이 다시 그려지지 않는다.
 */
export const RoomCard = memo(function RoomCard({
  room,
  slots,
  members,
  genderOptions,
  first,
  last,
  editable,
  busy,
  editing,
  selected,
  chosenCount,
  dim,
  dragging,
  over,
  sendShort,
  dragShort,
  onToggle,
  onSend,
  onEdit,
  onEditCancel,
  onSave,
  onShift,
  onDelete,
  onStartPerson,
}: {
  room: Room;
  slots: AttendanceSlot[] | null;
  members: RoomParticipant[];
  genderOptions: GenderOption[];
  first: boolean;
  last: boolean;
  editable: boolean;
  busy: boolean;
  /** The room as 수정하기 opened it, or null when not editing. */
  editing: Room | null;
  selected: ReadonlySet<string>;
  chosenCount: number;
  dim: (person: RoomParticipant) => boolean;
  dragging: boolean;
  over: boolean;
  /** The picked people, or the people being dragged, are more than the places left (DEC-167). */
  sendShort: boolean;
  dragShort: boolean;
  onToggle: (participantId: string) => void;
  onSend: (room: Room) => void;
  onEdit: (room: Room) => void;
  onEditCancel: () => void;
  onSave: (room: Room, fields: RoomFields) => Promise<boolean>;
  onShift: (room: Room, by: -1 | 1) => void;
  onDelete: (room: Room) => void;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: RoomParticipant, fromGrip: boolean) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const headingId = `room-${room.roomId}`;
  const full = room.capacity !== null && room.memberCount > room.capacity;
  const left = seatsLeft(room);
  const warned = room.warnings.length > 0;
  const flagged = new Set(room.warnings.flatMap((warning) => warning.participantIds ?? []));
  const cardClass = [
    "event-groups__card",
    "event-rooms__card",
    warned ? "event-rooms__card--warned" : "",
    dragging ? "event-groups__card--target" : "",
    over ? (dragShort ? "event-rooms__card--no-room" : "event-groups__card--over") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article className={cardClass} aria-labelledby={headingId} data-drop="group" data-group-id={room.roomId}>
      <header className="event-groups__card-head">
        <div className="event-groups__card-title-row">
          <h3 id={headingId} className="event-groups__card-title">
            {room.name}
          </h3>
          <span className={`event-groups__card-size${full ? " event-rooms__size--full" : ""}`}>
            {room.memberCount}
            {room.capacity !== null ? `/${room.capacity}` : ""}명
          </span>
          {editable && !editing ? (
            <button
              type="button"
              className="event-groups__menu-button"
              aria-label={`${room.name} 방 메뉴`}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              •••
            </button>
          ) : null}
        </div>
        <p className="event-groups__card-gender">
          {room.gender ? `${room.gender.label ?? "알 수 없는 보기"} 방` : "성별 구분 없음"}
          {room.capacity === null ? " · 정원 없음" : ""}
        </p>
        {room.locationNote ? <p className="event-rooms__location">{room.locationNote}</p> : null}
        {warned ? (
          <ul className="event-rooms__warnings" aria-label={`${room.name} 경고`}>
            {room.warnings.map((warning) => (
              <li key={warning.code} className={`event-rooms__warning event-rooms__warning--${warning.code.toLowerCase()}`}>
                {warningText(warning)}
              </li>
            ))}
          </ul>
        ) : null}
        {editing ? (
          <RoomForm
            key={editing.version}
            idPrefix={headingId}
            label={`${room.name} 수정하기`}
            initial={editing}
            genderOptions={genderOptions}
            busy={busy}
            submitLabel="저장"
            onSubmit={(fields) => onSave(room, fields)}
            onCancel={onEditCancel}
          />
        ) : null}
        {editable && menuOpen && !editing ? (
          <div className="event-groups__card-actions" role="group" aria-label={`${room.name} 방 관리`}>
            <Button
              type="button"
              variant="tertiary"
              size={32}
              disabled={busy}
              aria-label={`${room.name} 수정하기`}
              onClick={() => {
                setMenuOpen(false);
                onEdit(room);
              }}
            >
              수정하기
            </Button>
            <Button
              type="button"
              variant="danger-text"
              size={32}
              disabled={busy}
              aria-label={`${room.name} 지우기`}
              onClick={() => {
                setMenuOpen(false);
                onDelete(room);
              }}
            >
              삭제
            </Button>
            <IconButtonGroup label={`${room.name} 순서`} end>
              <IconButton variant="tertiary" label={`${room.name} 앞으로`} icon={<ChevronLeftIcon />} disabled={busy || first} onClick={() => onShift(room, -1)} />
              <IconButton variant="tertiary" label={`${room.name} 뒤로`} icon={<ChevronRightIcon />} disabled={busy || last} onClick={() => onShift(room, 1)} />
            </IconButtonGroup>
          </div>
        ) : null}
      </header>
      {members.length === 0 ? (
        // 끌어 넣는 자리가 있으면 그 안의 한 줄이 안내를 맡는다. 빈 박스를 둘 겹치지 않는다 (#485).
        editable ? null : <p className="event-groups__card-empty">아직 아무도 없어요.</p>
      ) : (
        <>
        <SlotHeader slots={slots} axis />
        <ul className="event-rooms__members" aria-label={`${room.name} 사람`}>
          {members.map((person) => (
            <MemberRow
              key={person.participantId}
              person={person}
              slots={slots}
              genderOptions={genderOptions}
              editable={editable}
              checked={selected.has(person.participantId)}
              dimmed={dim(person)}
              flagged={flagged.has(person.participantId)}
              onToggle={onToggle}
              onStartPerson={onStartPerson}
            />
          ))}
        </ul>
        </>
      )}
      {/* 끌어 놓는 칸과 "고른 사람 보내기"는 같은 자리·같은 높이다(조 편성과 같다). 카드 높이가 바뀌면 아래 명단이 밀린다. */}
      {editable ? (
        <div
          className={`event-groups__drop-end${dragging && !dragShort ? " event-groups__drop-end--active" : ""}${over && !dragShort ? " event-groups__drop-end--over" : ""}${chosenCount > 0 && !dragging ? " event-groups__drop-end--send" : ""}`}
        >
          {chosenCount > 0 && !dragging ? (
            <Button type="button" variant="secondary" size={40} className="event-groups__send" disabled={busy || sendShort} onClick={() => onSend(room)}>
              {sendShort ? seatsShort(left) : `고른 ${chosenCount}명 이 방으로 보내기`}
            </Button>
          ) : (
            <span aria-hidden="true">
              {dragShort || left === 0 ? seatsShort(left) : members.length === 0 ? sentenceLines("아직 아무도 없어요. + 여기로 끌어서 넣기") : "+ 여기로 끌어서 넣기"}
            </span>
          )}
        </div>
      ) : null}
    </article>
  );
});

/** 방 사람 한 줄. 이 줄의 값(고름, 흐림, 경고 표시)이 바뀔 때만 다시 그린다(#1169). */
const MemberRow = memo(function MemberRow({
  person,
  slots,
  genderOptions,
  editable,
  checked,
  dimmed,
  flagged,
  onToggle,
  onStartPerson,
}: {
  person: RoomParticipant;
  slots: AttendanceSlot[] | null;
  genderOptions: GenderOption[];
  editable: boolean;
  checked: boolean;
  dimmed: boolean;
  flagged: boolean;
  onToggle: (participantId: string) => void;
  onStartPerson: (event: ReactPointerEvent<HTMLElement>, person: RoomParticipant, fromGrip: boolean) => void;
}) {
  const t = useSay();
  const label = participantLabel(person);
  return (
    <li
      className={`event-rooms__member${dimmed ? " event-groups__member--dim" : ""}${checked ? " event-groups__member--checked" : ""}${flagged ? " event-rooms__member--flagged" : ""}`}
      title={`${t(ATTENDANCE_LABEL[person.attendance])} · ${nightsText(person)}${person.gender ? ` · ${person.gender.label}` : ""}`}
      onPointerDown={(event) => onStartPerson(event, person, false)}
    >
      {editable ? <input type="checkbox" checked={checked} onChange={() => onToggle(person.participantId)} aria-label={`${label} 고르기`} /> : null}
      {editable ? <Grip label={`${label} 끌어서 옮기기`} onStart={(event) => onStartPerson(event, person, true)} /> : null}
      <NamePill person={person} genderOptions={genderOptions} />
      <span className="event-rooms__member-meta">
        {person.review ? (
          <span className="event-rooms__flag" title="다시 볼 것">
            ⚑<span className="event-groups__visually-hidden"> 다시 볼 것</span>
          </span>
        ) : null}
        {person.lodging === "NOT_LODGING" ? <span className="event-rooms__tag event-rooms__tag--not-lodging">숙박 안 함</span> : null}
        {person.group ? <span className="event-groups__meta">{person.group.name}</span> : null}
      </span>
      <AttendanceBar slots={slots} person={person} />
    </li>
  );
});

/** `link`: the name opens 신청 상세 (I6 #348); off on a pickable 미배정 card, where pressing the name picks the person. */
export function NamePill({ person, genderOptions, link = true }: { person: RoomParticipant; genderOptions: GenderOption[]; link?: boolean }) {
  return (
    <PersonName
      label={participantLabel(person)}
      applicationId={link ? person.applicationId : null}
      tone={genderTone(person.gender?.optionId, genderOptions)}
      genderLabel={person.gender?.label}
      fit
    />
  );
}
