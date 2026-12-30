import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { withdrawApplication } from "../api/applications";
import { isApiError } from "../api/errors";
import {
  applyOneLine,
  getOneLineAvailable,
  previewOneLine,
  type OneLineApplied,
  type OneLineChange,
  type OneLineNext,
  type OneLinePerson,
  type OneLinePreview,
  type OneLineRow,
} from "../api/oneLine";
import { queryKeys } from "../api/queryKeys";
import { AiButton } from "./AiButton";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { ChoiceChips } from "./ChoiceChips";
import { sentenceLines } from "./sentenceLines";
import "./OneLineFix.css";

/**
 * 참가자 빠른 수정 (DEC-179, #1494): the operator writes what they heard ("하늘이 내일 저녁에 온대"), sees what it
 * changes in 참석, 차량 and 방, and applies the rows they keep at once. The server reads the line and works
 * out the rows; a name or a word that could mean two things comes back as chips. Someone who does not come
 * gets 신청 취소 instead. Nothing here publishes: a published board that now differs gets a link to itself.
 */
const TEXT_MAX = 300;

type Busy = "read" | "apply" | "undo" | `withdraw:${string}` | null;
type Done = { text: string; undo: OneLineChange[]; rides: boolean; rooms: boolean };

export function OneLineFix({ eventId }: { eventId: string }) {
  const available = useQuery({
    queryKey: queryKeys.oneLine(eventId),
    queryFn: ({ signal }) => getOneLineAvailable(eventId, signal),
    retry: false,
  });
  return available.data ? <OneLineCard eventId={eventId} /> : null;
}

function OneLineCard({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const refreshCredits = useRefreshAiCredits(eventId);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<OneLinePreview | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<Done | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const answer = useRef<HTMLDivElement>(null);

  // The answer takes the focus: a phone puts its keyboard away, a screen reader starts there.
  useEffect(() => {
    if (preview || done) answer.current?.focus({ preventScroll: true });
  }, [preview, done]);

  function clear() {
    setPreview(null);
    setPicked(null);
    setSkipped(new Set());
    setDone(null);
    setFailure(null);
  }

  /** Everything read of this event may show the change: the home's counts, the boards, the table. */
  function refresh() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
  }

  async function read(body: OneLineNext, choice: number | null = null) {
    if (busy) return;
    if (choice === null) clear();
    setPicked(choice);
    setFailure(null);
    setBusy("read");
    try {
      const next = await previewOneLine(eventId, body);
      setPreview(next);
      setSkipped(new Set());
    } catch (error) {
      setFailure(readFailure(error));
    } finally {
      setBusy(null);
      setPicked(null);
      // Only a body with the line calls the model; what was already read costs nothing.
      if (!body.wants) refreshCredits();
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    const line = text.trim();
    if (line) void read({ text: line });
  }

  const people = preview?.people ?? [];
  const staying = people.filter((person) => !person.withdraw);
  const kept = staying
    .map((person) => ({ person, rows: person.rows.filter((row, index) => applicable(row) && !skipped.has(rowKey(person, index))) }))
    .filter(({ rows }) => rows.length > 0);
  const anyRow = staying.some((person) => person.rows.some(applicable));

  async function apply() {
    setFailure(null);
    setBusy("apply");
    try {
      const applied = await applyOneLine(
        eventId,
        kept.flatMap(({ rows }) => rows.flatMap((row) => row.changes)),
      );
      finish(changedText(kept), applied, people.filter((person) => person.withdraw));
    } catch (error) {
      setFailure(applyFailure(error));
    } finally {
      setBusy(null);
    }
    refresh();
  }

  function finish(message: string, applied: OneLineApplied, rest: OneLinePerson[]) {
    setDone({ text: message, undo: applied.undo, rides: applied.ridesUnpublished, rooms: applied.roomsUnpublished });
    if (rest.length > 0) setPreview({ message: null, question: null, people: rest });
    else {
      setPreview(null);
      setText("");
    }
  }

  async function withdraw(person: OneLinePerson) {
    setFailure(null);
    setBusy(`withdraw:${person.participantId}`);
    try {
      await withdrawApplication(eventId, person.applicationId, { reason: "", blockReapply: false });
      finish(
        `${person.name} 님의 신청을 취소했어요. 참가 현황의 "취소 이력"에서 되돌릴 수 있어요.`,
        { undo: [], ridesUnpublished: false, roomsUnpublished: false },
        people.filter((other) => other !== person),
      );
    } catch (error) {
      setFailure(isApiError(error, "CONCURRENT_MODIFICATION") ? STALE : "취소하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
    refresh();
  }

  async function undo(changes: OneLineChange[]) {
    setFailure(null);
    setBusy("undo");
    try {
      await applyOneLine(eventId, changes);
      setDone({ text: "되돌렸어요.", undo: [], rides: false, rooms: false });
    } catch (error) {
      setFailure(isApiError(error, "NETWORK_ERROR") ? "되돌리지 못했어요. 다시 시도해 주세요." : "그사이 다시 바뀌어서 되돌리지 못했어요.");
    } finally {
      setBusy(null);
    }
    refresh();
  }

  const withdrawing = people.filter((person) => person.withdraw);
  // One person who does not come: their button is the card's own. With more, each has one.
  const only = people.length === 1 && withdrawing.length === 1 ? withdrawing[0] : null;
  const open = Boolean(preview || done);
  return (
    <section className="one-line" aria-labelledby="one-line-title">
      <h2 id="one-line-title" className="one-line__title">
        참가자 빠른 수정
      </h2>
      <form className="one-line__form" onSubmit={send}>
        <input
          className="one-line__input"
          aria-label="바뀐 내용"
          placeholder="예: 하늘이 내일 저녁에 온대"
          value={text}
          maxLength={TEXT_MAX}
          enterKeyHint="send"
          autoComplete="off"
          readOnly={busy !== null}
          onChange={(event) => {
            setText(event.target.value);
            clear();
          }}
        />
        <AiButton type="submit" variant="secondary" size={40} loading={busy === "read" && picked === null} disabled={busy !== null || text.trim() === ""}>
          보내기
        </AiButton>
      </form>
      {open ? null : <AiCreditLine eventId={eventId} />}
      {open ? (
        <div ref={answer} className="one-line__answer" tabIndex={-1} aria-label="답" role="group">
          {done ? (
            <div className="one-line__done" role="status">
              <p>{sentenceLines(done.text)}</p>
              {done.undo.length > 0 || done.rides || done.rooms ? (
                <span className="one-line__done-tools">
                  {done.undo.length > 0 ? (
                    <Button type="button" variant="tertiary" size={32} loading={busy === "undo"} disabled={busy !== null} onClick={() => void undo(done.undo)}>
                      되돌리기
                    </Button>
                  ) : null}
                  {done.rides ? (
                    <ButtonLink variant="secondary" size={32} to={`/events/${eventId}/rides`}>
                      차량 공개
                    </ButtonLink>
                  ) : null}
                  {done.rooms ? (
                    <ButtonLink variant="secondary" size={32} to={`/events/${eventId}/rooms`}>
                      숙소 공개
                    </ButtonLink>
                  ) : null}
                </span>
              ) : null}
            </div>
          ) : null}
          {preview?.message ? <p className="one-line__message">{sentenceLines(preview.message)}</p> : null}
          {preview?.question ? (
            <div className="one-line__ask">
              <p id="one-line-question" className="one-line__question">
                {preview.question.text}
              </p>
              <ChoiceChips
                aria-labelledby="one-line-question"
                options={preview.question.choices.map((choice, index) => ({ value: String(index), label: choice.label }))}
                value={picked === null ? null : String(picked)}
                onChange={(value) => void read(preview.question!.choices[Number(value)].next, Number(value))}
              />
            </div>
          ) : null}
          {people.map((person) => (
            <div key={person.participantId} className="one-line__person">
              <p className="one-line__name">
                {[person.cohort, person.name].filter(Boolean).join(" ")}
                {person.group ? <span>{person.group}</span> : null}
              </p>
              <ul className="one-line__rows">
                {person.rows.map((row, index) => (
                  <Row
                    key={index}
                    row={row}
                    fixed={person.withdraw}
                    disabled={busy !== null}
                    checked={applicable(row) && !skipped.has(rowKey(person, index))}
                    onChange={(checked) =>
                      setSkipped((before) => {
                        const next = new Set(before);
                        if (checked) next.delete(rowKey(person, index));
                        else next.add(rowKey(person, index));
                        return next;
                      })
                    }
                  />
                ))}
              </ul>
              {person.withdraw && person.note ? <p className="one-line__note">{person.note}</p> : null}
              {person.withdraw && !only ? (
                <div className="one-line__actions">
                  <WithdrawButton person={person} busy={busy} onPress={withdraw} />
                </div>
              ) : null}
            </div>
          ))}
          {people.length > 0 ? (
            <div className="one-line__actions">
              <Button type="button" variant="secondary" size={40} disabled={busy !== null} onClick={clear}>
                {anyRow ? "취소" : "닫기"}
              </Button>
              {only ? <WithdrawButton person={only} busy={busy} onPress={withdraw} /> : null}
              {anyRow ? (
                <Button
                  type="button"
                  variant="primary"
                  size={40}
                  loading={busy === "apply"}
                  disabled={busy !== null || kept.length === 0}
                  onClick={() => void apply()}
                >
                  고치기
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {failure ? (
        <p className="one-line__failure" role="alert">
          {sentenceLines(failure)}
        </p>
      ) : null}
    </section>
  );
}

function WithdrawButton({ person, busy, onPress }: { person: OneLinePerson; busy: Busy; onPress: (person: OneLinePerson) => Promise<void> }) {
  return (
    <Button
      type="button"
      variant="danger"
      size={40}
      loading={busy === `withdraw:${person.participantId}`}
      disabled={busy !== null}
      onClick={() => void onPress(person)}
    >
      신청 취소
    </Button>
  );
}

function Row({
  row,
  fixed,
  disabled,
  checked,
  onChange,
}: {
  row: OneLineRow;
  /** 신청 취소: one thing with one button, nothing to leave out. */
  fixed: boolean;
  disabled: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const same = row.after === null && row.blocked === null;
  let value: ReactNode;
  if (same) value = <span className="one-line__same">{row.before} 그대로</span>;
  else
    value = (
      <>
        {row.after === null ? (
          <span>{row.before}</span>
        ) : (
          <>
            <s className="one-line__before">{row.before}</s>
            <span className="one-line__to">
              <span className="one-line__arrow" aria-hidden="true">
                →
              </span>
              <strong className="one-line__after">{row.after}</strong>
            </span>
          </>
        )}
        {row.blocked ? <span className="one-line__blocked">{row.blocked}</span> : null}
        {row.warning ? <span className="one-line__warning">{row.warning}</span> : null}
      </>
    );
  return (
    <li className={same ? "one-line__row one-line__row--same" : "one-line__row"}>
      <label>
        <span className="one-line__check">
          {same || fixed ? null : (
            <input type="checkbox" checked={checked} disabled={disabled || !applicable(row)} onChange={(event) => onChange(event.target.checked)} />
          )}
        </span>
        <span className="one-line__label">{row.label}</span>
        <span className="one-line__value">{value}</span>
      </label>
    </li>
  );
}

function applicable(row: OneLineRow): boolean {
  return row.blocked === null && row.changes.length > 0;
}

function rowKey(person: OneLinePerson, index: number): string {
  return `${person.participantId}/${index}`;
}

const KIND_WORD: Record<OneLineRow["kind"], string> = { ATTENDANCE: "참석", RIDE: "차량", ROOM: "방" };

/** "김하늘 님의 참석과 차량을 바꿨어요." Every word ends in a consonant, so 과 and 을 always fit. */
function changedText(kept: { person: OneLinePerson; rows: OneLineRow[] }[]): string {
  const names = kept.map(({ person }) => person.name);
  const who = names.length > 3 ? `${names[0]} 님 외 ${names.length - 1}명의` : `${names.join(", ")} 님의`;
  const kinds = (["ATTENDANCE", "RIDE", "ROOM"] as const).filter((kind) => kept.some(({ rows }) => rows.some((row) => row.kind === kind)));
  const words = kinds.map((kind) => KIND_WORD[kind]);
  const what = words.length === 2 ? words.join("과 ") : words.join(", ");
  return `${who} ${what}을 바꿨어요.`;
}

const STALE = "그사이 바뀐 내용이 있어요. 다시 보내 주세요.";

function readFailure(error: unknown): string {
  if (isApiError(error, "AI_CREDITS_EXHAUSTED")) return AI_CREDITS_EXHAUSTED_TEXT;
  if (isApiError(error, "AI_DAILY_LIMIT")) return "오늘은 더 보낼 수 없어요.";
  if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) return "종료한 행사는 고칠 수 없어요.";
  return "읽지 못했어요. 다시 보내 주세요.";
}

function applyFailure(error: unknown): string {
  if (isApiError(error, "CONFLICT") && error.extensions.reason === "OVER_CAPACITY") return "그사이 정원이 찼어요. 다시 보내 주세요.";
  if (isApiError(error, "CONCURRENT_MODIFICATION", "CONFLICT", "INVALID_STATE_TRANSITION", "RESOURCE_NOT_FOUND")) return STALE;
  if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) return "종료한 행사는 고칠 수 없어요.";
  return "고치지 못했어요. 다시 시도해 주세요.";
}
