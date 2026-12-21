import { useId } from "react";
import type { RosterItem } from "../api/checkIns";
import { ApplicantLink } from "./ApplicantLink";
import { Button } from "./Button";
import { FieldRoomLine } from "./FieldRoomLine";
import { checkInRecord, departureRecord } from "./fieldCheckInRecord";
import { participantLabel } from "./participantLabel";
import type { PendingRequest } from "./useCheckInQueue";
import { expectedWhen, fieldState, leavingWhen, type DeskMode, type FieldState } from "./fieldState";

/**
 * One participant card of 현장 운영 (#285), shared by the 전체 list and the 조별 view (#288). Follows
 * `SCENE / Field / Participant Item` (Figma 616:3971, used in OM01 622:7 and TL01 620:7): name, meta and the
 * check-in record on the left, the status chip on the right. The check-in button stays on
 * the card so one tap still checks a person in. On desktop (TL01) the name area also selects the card for
 * the detail panel, and the row's button turns quiet (a text button) so the panel's is the one main
 * button on screen (#485). Rows are list rows split by hairlines, not boxes (EventField.css).
 */
export function FieldRosterRow({
  item,
  disabled,
  request,
  onCheckIn,
  onCancel,
  onRetry,
  note,
  selected,
  onSelect,
  mode = "arrival",
  pick,
}: {
  item: RosterItem;
  /**
   * 여러 명 (DEC-135): the select mode. The card is one check box (the name does not open 신청 상세) and the
   * row's own button gives way to it.
   */
  pick?: RowPick;
  /** 귀가 (#964): the row's button records or cancels a departure instead of the arrival. */
  mode?: DeskMode;
  /** Extra words on the meta line, before phone last 4 ("2조", "조장"). */
  note?: string;
  disabled: boolean;
  /** A check-in or cancel for this participant whose result is not known yet. */
  request: PendingRequest | undefined;
  onCheckIn: () => void;
  onCancel: () => void;
  onRetry: () => void;
  /** Desktop only: this card is the one in the detail panel. */
  selected?: boolean;
  /** Desktop only: show this card in the detail panel. */
  onSelect?: () => void;
}) {
  const busy = request?.phase === "sending";
  const unknown = request !== undefined && !busy;
  const done = item.checkIn?.status === "CHECKED_IN";
  // 또래 is in the title ("94 김하늘"), so the line below keeps only phone last 4.
  const label = participantLabel(item);
  // A 도착 예정 person also says when they come ("2일차 저녁"); the badge says 도착 예정, so it is not repeated.
  // In 귀가 an early leaver says when they leave ("1일차 집회까지").
  const when = mode === "departure" ? leavingWhen(item) : expectedWhen(item);
  const meta = [note, when ?? "", item.phoneLast4 ? `끝자리 ${item.phoneLast4}` : ""].filter(Boolean).join(" · ");
  const record = departureRecord(item) ?? checkInRecord(item);
  const labelId = useId();
  const boxId = useId();
  // Spans only: on desktop this sits inside a <button>. Room (G5 #460) under the name.
  const identity = (
    <>
      {/* On desktop the name is inside the select button, so the detail panel's name opens 신청 상세 (I6). */}
      {onSelect || pick ? (
        <span className="event-field__name" id={labelId}>
          {label}
        </span>
      ) : (
        <ApplicantLink applicationId={item.applicationId} className="event-field__name" id={labelId}>
          {label}
        </ApplicantLink>
      )}
      <FieldRoomLine room={item.room} lodging={item.lodging} />
      {meta ? <span className="event-field__meta">{meta}</span> : null}
      {item.allergy ? (
        <span className="event-field__meta event-field__allergy">
          {item.allergy.includes("알레르기") ? item.allergy : `알레르기 ${item.allergy}`}
        </span>
      ) : null}
      {record ? <span className="event-field__meta event-field__record">{record}</span> : null}
    </>
  );
  if (pick) {
    return (
      <li
        className={`event-field__row event-field__row--pick${pick.checked ? " event-field__row--picked" : ""}`}
        aria-labelledby={labelId}
      >
        <label className="event-field__row-main event-field__pick" htmlFor={boxId}>
          <input
            id={boxId}
            type="checkbox"
            className="event-field__pick-box"
            checked={pick.checked}
            disabled={pick.disabled}
            aria-labelledby={labelId}
            onChange={pick.onToggle}
          />
          <span className="event-field__pick-text">{identity}</span>
        </label>
        <div className="event-field__row-side">
          <StatusChip state={fieldState(item)} unknown={unknown} item={item} mode={mode} />
        </div>
      </li>
    );
  }
  return (
    <li
      className={selected ? "event-field__row event-field__row--selected" : "event-field__row"}
      aria-labelledby={labelId}
    >
      {onSelect ? (
        <button type="button" className="event-field__row-main scene-press" aria-pressed={selected} onClick={onSelect}>
          {identity}
        </button>
      ) : (
        <div className="event-field__row-main">{identity}</div>
      )}
      <div className="event-field__row-side">
        <StatusChip state={fieldState(item)} unknown={unknown} item={item} mode={mode} />
        <div className="event-field__row-action">
          <RowAction
            mode={mode}
            item={item}
            label={label}
            quiet={onSelect !== undefined}
            done={done}
            busy={busy}
            request={unknown ? request : undefined}
            disabled={disabled}
            onCheckIn={onCheckIn}
            onCancel={onCancel}
            onRetry={onRetry}
          />
        </div>
      </div>
    </li>
  );
}

/** A roster row in the select mode (DEC-135). */
export type RowPick = { checked: boolean; disabled: boolean; onToggle: () => void };

/**
 * Pill chip of the participant item: a check for 도착, an empty circle for 미도착, and a quieter pill with no
 * mark for 도착 예정 (not late yet). Checked in is always 도착, early or not (user decision 2026-11-26).
 */
export function StatusChip({
  state,
  unknown,
  item,
  mode = "arrival",
}: {
  state: FieldState;
  unknown: boolean;
  /** 귀가 (#964): a recorded departure reads 귀가 in both modes; 귀가 예정 only in the 귀가 mode. */
  item?: RosterItem;
  mode?: DeskMode;
}) {
  if (unknown) return <span className="event-field__badge event-field__badge--unknown">확인 안 됨</span>;
  if (state === "arrived" && item?.departure?.status === "DEPARTED") {
    return <span className="event-field__badge event-field__badge--departed">귀가</span>;
  }
  if (state === "arrived" && mode === "departure" && item?.departure?.status === "DUE") {
    return <span className="event-field__badge event-field__badge--due">귀가 예정</span>;
  }
  if (state === "arrived") {
    return (
      <span className="event-field__badge event-field__badge--done">
        <span className="event-field__badge-check" aria-hidden="true" />
        도착
      </span>
    );
  }
  if (state === "expected") return <span className="event-field__badge event-field__badge--expected">도착 예정</span>;
  return (
    <span className="event-field__badge">
      <span className="event-field__badge-dot" aria-hidden="true" />
      미도착
    </span>
  );
}

/** The check-in, cancel or retry button for one participant. Its name always carries the person's label. */
export function RowAction({
  mode = "arrival",
  item,
  label,
  quiet = false,
  done,
  busy,
  request,
  disabled,
  onCheckIn,
  onCancel,
  onRetry,
}: {
  mode?: DeskMode;
  /** For the 귀가 mode's state; the arrival mode reads `done`. */
  item?: RosterItem;
  label: string;
  /**
   * A text button at 32, for a row whose person also shows in the detail panel beside it. 체크인 취소 is a
   * text button everywhere: it is the rarer action, so it does not get an outline beside each name (#485).
   */
  quiet?: boolean;
  done: boolean;
  busy: boolean;
  /** A request whose result is unknown; shown as "다시 시도". */
  request: PendingRequest | undefined;
  disabled: boolean;
  onCheckIn: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  if (request) {
    return (
      <Button
        type="button"
        variant="secondary"
        size={40}
        disabled={disabled || request.phase === "offline"}
        aria-label={`${label} ${ACTION_WORDS[request.action.kind]} 다시 시도`}
        onClick={onRetry}
      >
        다시 시도
      </Button>
    );
  }
  if (mode === "departure") {
    // Only someone who arrived can leave (DEC-117); the others have no button in this mode.
    if (!done) return null;
    const left = item?.departure?.status === "DEPARTED";
    return (
      <Button
        type="button"
        variant={left ? "danger-text" : quiet ? "tertiary" : "primary"}
        size={quiet ? 32 : 40}
        disabled={disabled || busy}
        loading={busy}
        aria-describedby={disabled ? "field-blocked" : undefined}
        aria-label={`${label} ${left ? "귀가 취소" : "귀가"}`}
        onClick={left ? onCancel : onCheckIn}
      >
        {left ? "귀가 취소" : "귀가"}
      </Button>
    );
  }
  if (done) {
    return (
      <Button
        type="button"
        variant="danger-text"
        size={quiet ? 32 : 40}
        disabled={disabled || busy || item?.departure?.status === "DEPARTED"}
        loading={busy}
        title={item?.departure?.status === "DEPARTED" ? "귀가를 먼저 취소해 주세요." : undefined}
        aria-describedby={disabled ? "field-blocked" : undefined}
        aria-label={`${label} 체크인 취소`}
        onClick={onCancel}
      >
        체크인 취소
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant={quiet ? "tertiary" : "primary"}
      size={quiet ? 32 : 40}
      disabled={disabled}
      loading={busy}
      aria-describedby={disabled ? "field-blocked" : undefined}
      aria-label={`${label} 체크인`}
      onClick={onCheckIn}
    >
      체크인
    </Button>
  );
}

const ACTION_WORDS = {
  "check-in-batch": "체크인",
  "depart-batch": "귀가",
  "check-in": "체크인",
  cancel: "체크인 취소",
  depart: "귀가",
  "cancel-departure": "귀가 취소",
} as const;
