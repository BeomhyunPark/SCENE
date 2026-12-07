import { useId, useState } from "react";
import type { FormDetail } from "../api/forms";
import { Button } from "./Button";
import { fromLocalInput, periodSummary, toLocalInput } from "./registrationPeriod";

/**
 * "신청 기간" (DEC-095, #574): the operator sets when applications open and close so nobody has to
 * be awake at that time. Two inputs only. It sits in the application state block under the
 * 신청 열기·닫기 row (#498). The period only narrows the "신청 받기" switch, so with the switch off
 * there is no period to show. `onSave` returns whether it was saved.
 */
export function RegistrationPeriod({
  form,
  canWrite,
  pending,
  onSave,
}: {
  form: FormDetail;
  canWrite: boolean;
  pending: boolean;
  onSave: (opensAt: string | null, closesAt: string | null) => Promise<boolean>;
}) {
  const id = useId();
  const active = form.acceptingApplications;
  const opensAt = active ? form.opensAt : null;
  const closesAt = active ? form.closesAt : null;
  const [editing, setEditing] = useState(false);
  const [opens, setOpens] = useState("");
  const [closes, setCloses] = useState("");
  const [problem, setProblem] = useState("");
  const set = Boolean(opensAt || closesAt);

  if (!canWrite && !set) return null;

  function start() {
    setOpens(toLocalInput(opensAt));
    setCloses(toLocalInput(closesAt));
    setProblem("");
    setEditing(true);
  }

  async function save() {
    const nextOpens = fromLocalInput(opens);
    const nextCloses = fromLocalInput(closes);
    if (nextOpens && nextCloses && closes <= opens) {
      setProblem("닫는 시각은 여는 시각보다 뒤여야 해요.");
      return;
    }
    // Checked here, not only by the server, so a DRAFT event is never started for a period that
    // cannot be saved (#668). The server still decides.
    if (nextCloses && new Date(nextCloses).getTime() <= Date.now()) {
      setProblem("닫는 시각은 지금보다 뒤여야 해요.");
      return;
    }
    setProblem("");
    if (await onSave(nextOpens, nextCloses)) setEditing(false);
  }

  return (
    <section className="registration-setup__edits registration-period" aria-labelledby={`${id}-title`}>
      <div className="registration-setup__edits-copy">
        <h3 id={`${id}-title`}>신청 기간</h3>
        {editing ? null : <p>{periodSummary(opensAt, closesAt)}</p>}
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
