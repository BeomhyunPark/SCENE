import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApplicationTable } from "../../api/applications";
import type { EventDetail } from "../../api/events";
import { listForms } from "../../api/forms";
import { queryKeys } from "../../api/queryKeys";
import { Button } from "../Button";
import { CopyButton } from "../CopyButton";
import { eventTimeZone } from "../eventTimeZone";
import { participantLabel } from "../participantLabel";
import { formatPeriodTime } from "../registrationPeriod";
import { SidePanel } from "../SidePanel";
import { useEntryAddress } from "../useEntryAddress";
import { keepRoster, readKeptRoster, type KeptRoster } from "./keptRoster";
import { appliedOf, matchRoster, type Matched } from "./matchRoster";
import { personKey, readRoster, rosterText } from "./rosterText";
import { shareText } from "./shareText";
import "./MissingApplicants.css";

const EXAMPLE = "소망셀\n88 김하늘\n91 박민준\n\n믿음셀\n90 이서연";

/**
 * 신청 안 한 사람 (DEC-182): the 셀 roster an operator pastes against the people who applied, 셀 by 셀, with a short
 * text for each 셀장. The roster stays in this browser (`keptRoster`); nothing of it is sent anywhere.
 */
export function MissingApplicants({ event, table, userId }: { event: EventDetail; table: ApplicationTable; userId: string }) {
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<KeptRoster | null>(() => readKeptRoster(userId, event.eventId));
  const matched = useMemo(() => (roster ? matchRoster(roster.people, table, roster.answers) : null), [roster, table]);
  const missing = matched?.filter((one) => one.standing.kind === "missing").length;

  function change(next: KeptRoster | null) {
    setRoster(next);
    keepRoster(userId, event.eventId, next);
  }

  return (
    <>
      <button type="button" className="roster__chip" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        신청 안 한 사람 {missing === undefined ? null : <span className="roster__chip-count">{missing}</span>}
      </button>
      {open ? (
        <SidePanel label="신청 안 한 사람" onClose={() => setOpen(false)}>
          <Panel event={event} table={table} roster={roster} matched={matched} onChange={change} />
        </SidePanel>
      ) : null}
    </>
  );
}

function Panel({
  event,
  table,
  roster,
  matched,
  onChange,
}: {
  event: EventDetail;
  table: ApplicationTable;
  roster: KeptRoster | null;
  matched: Matched[] | null;
  onChange: (next: KeptRoster | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const editing = !roster || !matched || draft !== null;
  return (
    <div className="missing">
      <h2 className="side-panel__title">신청 안 한 사람</h2>
      {editing ? (
        <Paste
          initial={draft ?? ""}
          units={[...new Set(appliedOf(table).flatMap((one) => (one.unit ? [one.unit] : [])))]}
          onCancel={roster ? () => setDraft(null) : undefined}
          onDone={(people) => {
            onChange({ people, answers: roster?.answers ?? {} });
            setDraft(null);
          }}
        />
      ) : (
        <Result
          event={event}
          matched={matched}
          onAnswer={(key, answer) => onChange({ ...roster, answers: { ...roster.answers, [key]: answer } })}
          onEdit={() => setDraft(rosterText(roster.people))}
          onClear={() => onChange(null)}
        />
      )}
    </div>
  );
}

function Paste({
  initial,
  units,
  onCancel,
  onDone,
}: {
  initial: string;
  units: readonly string[];
  onCancel?: () => void;
  onDone: (people: KeptRoster["people"]) => void;
}) {
  const [text, setText] = useState(initial);
  const [empty, setEmpty] = useState(false);
  return (
    <form
      className="missing__paste"
      onSubmit={(event) => {
        event.preventDefault();
        const people = readRoster(text, units);
        if (people.length === 0) setEmpty(true);
        else onDone(people);
      }}
    >
      <label className="missing__field">
        <span className="missing__label">전체 명단 붙여넣기</span>
        <textarea
          className="missing__text"
          rows={16}
          value={text}
          placeholder={EXAMPLE}
          onChange={(event) => {
            setText(event.target.value);
            setEmpty(false);
          }}
        />
      </label>
      {empty ? (
        <p className="missing__error" role="alert">
          이름을 찾지 못했어요.
        </p>
      ) : null}
      <div className="missing__bar">
        <span className="missing__note">명단은 이 기기에만 저장돼요.</span>
        {onCancel ? (
          <Button type="button" variant="secondary" size={40} onClick={onCancel}>
            취소
          </Button>
        ) : null}
        <Button type="submit" variant="primary" size={40} disabled={!text.trim()}>
          찾기
        </Button>
      </div>
    </form>
  );
}

function Result({
  event,
  matched,
  onAnswer,
  onEdit,
  onClear,
}: {
  event: EventDetail;
  matched: Matched[];
  onAnswer: (key: string, answer: string) => void;
  onEdit: () => void;
  onClear: () => void;
}) {
  const { address } = useEntryAddress(event.eventId);
  const forms = useQuery({
    queryKey: queryKeys.forms(event.eventId, 0),
    queryFn: () => listForms(event.eventId, { page: 0, size: 50 }),
  });
  const form = forms.data?.items[0];
  const open = form?.registration === "OPEN";
  const until = open && form.closesAt ? formatPeriodTime(form.closesAt, eventTimeZone(event)) : null;

  const units = [...new Set(matched.map((one) => one.person.unit))].map((unit) => {
    const people = matched.filter((one) => one.person.unit === unit);
    const of = (kind: Matched["standing"]["kind"]) => people.filter((one) => one.standing.kind === kind);
    return { unit, total: people.length, applied: of("applied").length, missing: of("missing"), withdrawn: of("withdrawn") };
  });
  const asks = matched.filter((one) => one.standing.kind === "ask");
  const missing = units.reduce((sum, unit) => sum + unit.missing.length, 0);
  const applied = units.reduce((sum, unit) => sum + unit.applied, 0);
  const waitingOn = units.filter((unit) => unit.missing.length > 0 || unit.withdrawn.length > 0);
  const done = units.filter((unit) => unit.applied === unit.total);

  return (
    <>
      <p className="missing__sum">
        <strong>{missing}명</strong>
        <span>
          명단 {matched.length}명 · 신청 {applied}명
        </span>
      </p>
      {asks.length > 0 ? (
        <section className="missing__asks" aria-label="같은 사람인지 확인">
          <h3 className="missing__unit-name">같은 사람인가요?</h3>
          <ul>
            {asks.map(({ person, standing }) => {
              if (standing.kind !== "ask") return null;
              const key = personKey(person);
              return (
                <li key={key} className="missing__ask">
                  <span className="missing__pair">
                    <span>
                      <small>명단</small>
                      {participantLabel(person)}
                      {person.unit ? <em>{person.unit}</em> : null}
                    </span>
                    <span>
                      <small>신청</small>
                      {participantLabel(standing.applied)}
                      {standing.applied.unit ? <em>{standing.applied.unit}</em> : null}
                    </span>
                  </span>
                  <span className="missing__answer">
                    <Button type="button" variant="secondary" size={32} onClick={() => onAnswer(key, standing.applied.applicationId)}>
                      같은 사람
                    </Button>
                    <Button type="button" variant="secondary" size={32} onClick={() => onAnswer(key, `!${standing.applied.applicationId}`)}>
                      다른 사람
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {waitingOn.map((unit) => (
        <section key={unit.unit} className="missing__unit" aria-label={unit.unit || "명단"}>
          <div className="missing__unit-head">
            <h3 className="missing__unit-name">
              {unit.unit || "명단"}
              <span>
                신청 {unit.applied}/{unit.total}
              </span>
            </h3>
            {unit.missing.length > 0 ? (
              <CopyButton
                label="문구 복사"
                aria-label={`${unit.unit || "명단"} 문구 복사`}
                copy={shareText({ eventName: event.name, unit: unit.unit, names: unit.missing.map((one) => one.person.name), until, address: open ? address : null })}
              />
            ) : null}
          </div>
          <ul className="missing__names">
            {unit.missing.map(({ person }) => (
              <li key={personKey(person)}>{participantLabel(person)}</li>
            ))}
            {unit.withdrawn.map(({ person }) => (
              <li key={personKey(person)} className="missing__name--withdrawn">
                {participantLabel(person)}
                <small>취소</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {done.length > 0 ? (
        <p className="missing__done">
          <span>모두 신청</span>
          {done.map((unit) => unit.unit || "명단").join(", ")}
        </p>
      ) : null}
      <div className="missing__bar missing__bar--end">
        <Button type="button" variant="tertiary" size={40} onClick={onClear}>
          명단 지우기
        </Button>
        <Button type="button" variant="secondary" size={40} onClick={onEdit}>
          명단 고치기
        </Button>
      </div>
    </>
  );
}
