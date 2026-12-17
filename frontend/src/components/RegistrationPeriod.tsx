import { useId, useState } from "react";
import type { FormDetail } from "../api/forms";
import { Button } from "./Button";
import { fromLocalInput, periodSummary, toLocalInput } from "./registrationPeriod";
import { DEFAULT_TIME_ZONE } from "./eventTimeZone";
import { LocalTimeTag } from "./LocalTimeTag";

/**
 * "신청 기간" (DEC-095, #574): the operator sets when applications open and close so nobody has to
 * be awake at that time. Two inputs only. It sits in the application state block under the
 * 신청 열기·닫기 row (#498). It shows the stored times as they are, even with the switch off: 예약
 * 취소 already cleared the opening time, and 신청 열기 keeps the closing time (#698). `onSave`
 * returns whether it was saved. Without a closing time the event's end date closes it (DEC-109), so
 * one short line says so. Times are read and entered in the event's zone (DEC-131), tagged 현지 시각
 * when it is not Seoul.
 */
export function RegistrationPeriod({
  form,
  endDate,
  timeZone = DEFAULT_TIME_ZONE,
  canWrite,
  pending,
  onSave,
}: {
  form: FormDetail;
  endDate: string | null;
  timeZone?: string;
  canWrite: boolean;
  pending: boolean;
  onSave: (opensAt: string | null, closesAt: string | null) => Promise<boolean>;
}) {
  const id = useId();
  const { opensAt, closesAt } = form;
  const [editing, setEditing] = useState(false);
  const [opens, setOpens] = useState("");
  const [closes, setCloses] = useState("");
  const [problem, setProblem] = useState("");
  const set = Boolean(opensAt || closesAt);

  if (!canWrite && !set) return null;

  function start() {
    setOpens(toLocalInput(opensAt, timeZone));
    setCloses(toLocalInput(closesAt, timeZone));
    setProblem("");
    setEditing(true);
  }

  async function save() {
    const nextOpens = fromLocalInput(opens, timeZone);
    const nextCloses = fromLocalInput(closes, timeZone);
    if (nextOpens && nextCloses && closes <= opens) {
      setProblem("닫는 시각은 여는 시각보다 늦어야 해요.");
      return;
    }
    // Checked here, not only by the server, so a DRAFT event is never started for a period that
    // cannot be saved (#668). The server still decides.
    if (nextCloses && new Date(nextCloses).getTime() <= Date.now()) {
      setProblem("닫는 시각은 현재 시각보다 늦어야 해요.");
      return;
    }
    setProblem("");
    if (await onSave(nextOpens, nextCloses)) setEditing(false);
  }

  return (
    <section className="registration-setup__edits registration-period" aria-labelledby={`${id}-title`}>
      <div className="registration-setup__edits-copy">
        <h3 id={`${id}-title`} className="registration-period__title">
          신청 기간
          <LocalTimeTag timeZone={timeZone} />
        </h3>
        {editing ? null : <p>{periodSummary(opensAt, closesAt, timeZone)}</p>}
        {endDate && !(editing ? closes : closesAt) ? <p className="registration-setup__note">마감 시각이 없으면 행사 종료일까지 받아요</p> : null}
      </div>
      {canWrite && !editing ? (
        <Button type="button" variant="secondary" size={40} onClick={start}>
          {set ? "바꾸기" : "기간 정하기"}
        </Button>
      ) : null}
      {editing ? (
        <form
          className="registration-period__form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="registration-period__times">
            <label htmlFor={`${id}-opens`}>
              여는 시각
              <input id={`${id}-opens`} type="datetime-local" value={opens} onChange={(change) => setOpens(change.target.value)} />
            </label>
            <label htmlFor={`${id}-closes`}>
              닫는 시각
              <input id={`${id}-closes`} type="datetime-local" value={closes} onChange={(change) => setCloses(change.target.value)} />
            </label>
          </div>
          {problem ? (
            <p className="registration-setup__alert" role="alert">
              {problem}
            </p>
          ) : null}
          <div className="registration-setup__actions">
            <Button type="submit" variant="primary" size={40} loading={pending}>
              저장
            </Button>
            <Button type="button" variant="tertiary" size={40} disabled={pending} onClick={() => setEditing(false)}>
              취소
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
