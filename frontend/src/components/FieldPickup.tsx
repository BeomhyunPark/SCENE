import { useId, useState } from "react";
import { PICKED_UP_BY_MAX, type RosterItem } from "../api/checkIns";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { participantLabel } from "./participantLabel";

/** One tap for the usual answers; a name can be typed after it ("할머니 김영희"). */
const PICKUP_CHOICES = ["엄마", "아빠", "할머니", "할아버지"] as const;

/**
 * 데려간 사람 (#1229, DEC-133): the label, a short text box and the usual answers as chips. Optional:
 * an empty box records the departure without it. Used by the row's 귀가 dialog and the 귀가 QR scan.
 */
export function PickupInput({
  value,
  onChange,
  onSubmit,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Enter in the box: the dialog records at once. */
  onSubmit?: () => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const typed = value.trim();
  return (
    <div className="event-field__pickup">
      <label className="event-field__pickup-label" htmlFor={id}>
        데려간 사람
      </label>
      <input
        id={id}
        className="event-field__pickup-input"
        type="text"
        value={value}
        maxLength={PICKED_UP_BY_MAX}
        autoComplete="off"
        enterKeyHint="done"
        data-autofocus={autoFocus || undefined}
        onChange={(change) => onChange(change.target.value)}
        onKeyDown={(key) => {
          if (key.key === "Enter" && onSubmit && !key.nativeEvent.isComposing) {
            key.preventDefault();
            onSubmit();
          }
        }}
      />
      <div className="event-field__pickup-choices" role="group" aria-label="데려간 사람 고르기">
        {PICKUP_CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            className="event-field__filter scene-press scene-press--chip"
            aria-pressed={typed === choice}
            onClick={() => onChange(typed === choice ? "" : choice)}
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The row's 귀가 on 성경학교·캠프 (#1229): asks 데려간 사람, then records. */
export function PickupDialog({
  item,
  onClose,
  onConfirm,
}: {
  item: RosterItem;
  onClose: () => void;
  onConfirm: (pickedUpBy: string) => void;
}) {
  return (
    <AskPickup
      title={`${participantLabel(item)} 님 귀가`}
      guardian={item.guardian}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

/** "n명 귀가" on 성경학교·캠프 (DEC-135): one 데려간 사람 for everyone picked. */
export function BatchPickupDialog({
  count,
  onClose,
  onConfirm,
}: {
  count: number;
  onClose: () => void;
  onConfirm: (pickedUpBy: string) => void;
}) {
  return <AskPickup title={`${count.toLocaleString("ko-KR")}명 귀가`} onClose={onClose} onConfirm={onConfirm} />;
}

function AskPickup({
  title,
  guardian = null,
  onClose,
  onConfirm,
}: {
  title: string;
  /** The 보호자 이름 the form named, to match the person picking up against (user 2026-12-21). */
  guardian?: string | null;
  onClose: () => void;
  onConfirm: (pickedUpBy: string) => void;
}) {
  const [value, setValue] = useState("");
  const confirm = () => onConfirm(value.trim());
  return (
    <ConfirmDialog
      title={title}
      onClose={onClose}
      dismiss="돌아가기"
      touch
      actions={
        <DialogAction variant="primary" onClick={confirm}>
          귀가 기록
        </DialogAction>
      }
    >
      {guardian ? <p className="event-field__pickup-guardian">보호자 {guardian}</p> : null}
      <PickupInput value={value} onChange={setValue} onSubmit={confirm} autoFocus />
    </ConfirmDialog>
  );
}
