import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CHECK_LABELS,
  checkDay,
  getAttendanceCheck,
  remindAttendanceCheck,
  startAttendanceCheck,
  type AttendanceCheck,
  type CheckState,
} from "../api/attendanceCheck";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { CopyButton } from "./CopyButton";
import { dateIn } from "./koreaClock";
import { useEntryAddress } from "./useEntryAddress";
import "./AttendanceCheckBar.css";

export function useAttendanceCheck(eventId: string) {
  return useQuery({ queryKey: queryKeys.attendanceCheck(eventId), queryFn: ({ signal }) => getAttendanceCheck(eventId, signal) });
}

/** The 참석 확인 line (DEC-180): how many answered what; a count filters the table to those people. */
export function AttendanceCheckBar({
  event,
  check,
  mayWrite,
  selected,
  onSelect,
}: {
  event: EventDetail;
  check: AttendanceCheck;
  mayWrite: boolean;
  selected: string | null;
  onSelect: (state: CheckState | null) => void;
}) {
  const [asking, setAsking] = useState<null | "remind" | "date">(null);
  if (!check.closesOn) return null;
  const count = (state: CheckState) => Object.values(check.states).filter((item) => item === state).length;
  const waiting = count("NONE");
  const open = eventToday(event) <= check.closesOn;
  return (
    <section className="attendance-check" aria-label="참석 확인">
      <h3 className="attendance-check__title">참석 확인</h3>
      {mayWrite ? (
        <button type="button" className="attendance-check__until" onClick={() => setAsking("date")}>
          {checkDay(check.closesOn)}까지
        </button>
      ) : null}
      <div className="attendance-check__counts">
        {CHECK_LABELS.map(([state, label]) => (
          <button
            key={state}
            type="button"
            className="roster__chip"
            aria-pressed={selected === state}
            onClick={() => onSelect(selected === state ? null : state)}
          >
            {label} <strong>{count(state)}</strong>
          </button>
        ))}
      </div>
      {mayWrite && open && waiting > 0 ? (
        <Button type="button" variant="primary" size={40} onClick={() => setAsking("remind")}>
          {`${waiting}명에게 다시 알리기`}
        </Button>
      ) : null}
      {asking ? <AttendanceCheckDialog event={event} check={check} mode={asking} waiting={waiting} onClose={() => setAsking(null)} /> : null}
    </section>
  );
}

export function AttendanceCheckDialog({
  event,
  check,
  mode,
  waiting,
  onClose,
}: {
  event: EventDetail;
  check: AttendanceCheck;
  mode: "start" | "remind" | "date";
  /** How many people the notification goes to. */
  waiting: number;
  onClose: () => void;
}) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const { address } = useEntryAddress(eventId);
  // From today to the day before the event, as the server takes it.
  const first = eventToday(event);
  const last = daysBefore(event.startDate, 1);
  const [closesOn, setClosesOn] = useState(() => check.closesOn ?? [first, daysBefore(event.startDate, 4)].sort()[1]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const message = `${event.name}\n신청한 내용에 변경이 있는지 ${closesOn ? checkDay(closesOn) : ""}까지 확인해 주세요.\n${address ?? ""}`;

  async function run() {
    setBusy(true);
    setFailed(false);
    try {
      if (mode === "remind") await remindAttendanceCheck(eventId);
      else queryClient.setQueryData(queryKeys.attendanceCheck(eventId), await startAttendanceCheck(eventId, closesOn));
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={mode === "start" ? "참석 확인" : mode === "remind" ? `${waiting}명에게 다시 알릴까요?` : "마감 바꾸기"}
      dismiss="닫기"
      dismissDisabled={busy}
      onClose={() => !busy && onClose()}
      actions={
        <DialogAction variant="primary" loading={busy} disabled={mode !== "remind" && (closesOn < first || closesOn > last)} onClick={() => void run()}>
          {mode === "start" ? `${waiting}명에게 알리기` : mode === "remind" ? "알리기" : "저장"}
        </DialogAction>
      }
    >
      {mode === "remind" ? null : (
        <label className="attendance-check__field">
          마감
          <input type="date" value={closesOn} min={first} max={last} onChange={(change) => setClosesOn(change.target.value)} />
        </label>
      )}
      {mode === "date" ? null : (
        <div className="attendance-check__message">
          <p>{message}</p>
          <CopyButton label="카톡 문구 복사" copy={message} />
        </div>
      )}
      {failed ? <p role="alert">{mode === "date" ? "저장하지 못했어요." : "알리지 못했어요."} 다시 시도해 주세요.</p> : null}
    </ConfirmDialog>
  );
}

/** Today in the event's own zone. */
export function eventToday(event: Pick<EventDetail, "timeZone">): string {
  return dateIn(new Date().toISOString(), event.timeZone ?? "Asia/Seoul");
}

export function daysBefore(date: string | null, days: number): string {
  return date ? new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10) : "";
}
