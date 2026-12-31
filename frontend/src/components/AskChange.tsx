import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { withdrawApplication } from "../api/applications";
import type { AskTurn, ChangeOutcome } from "../api/ask";
import { isApiError } from "../api/errors";
import {
  applyOneLine,
  previewOneLine,
  type OneLineApplied,
  type OneLineChange,
  type OneLineNext,
  type OneLinePerson,
  type OneLinePreview,
  type OneLineRow,
} from "../api/oneLine";
import { queryKeys } from "../api/queryKeys";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import type { Ask } from "./askContext";
import { AskWait } from "./AskWait";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { ChoiceChips } from "./ChoiceChips";
import { sentenceLines } from "./sentenceLines";

/**
 * 참가자 빠른 수정 (DEC-179, #1494) in AI에게 묻기 (DEC-193): what the operator heard ("하늘이 내일 저녁에 온대") as the rows it
 * changes in 참석, 차량 and 방, applied at once with the rows they keep. A name or a word that could mean two things
 * comes back as chips. Someone who does not come gets 신청 취소 instead. Nothing here publishes: a published board
 * that now differs gets a link to itself. What was done stays with the turn, so it can be put back later too.
 */
type Busy = "read" | "apply" | "undo" | `withdraw:${string}` | null;

const NO_PREVIEW: OneLinePreview = { message: null, question: null, people: [] };

export function AskChange({
  ask,
  eventId,
  turn,
  answered,
  mayChange,
  onGo,
}: {
  ask: Ask;
  eventId: string;
  turn: AskTurn;
  answered: OneLinePreview;
  mayChange: boolean;
  onGo?: () => void;
}) {
  const queryClient = useQueryClient();
  const refreshCredits = useRefreshAiCredits(eventId);
  const outcome: ChangeOutcome = turn.outcome?.change ?? {};
  const preview = outcome.preview === undefined ? answered : (outcome.preview ?? NO_PREVIEW);
  const done = outcome.done ?? null;
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);

  function keep(change: ChangeOutcome) {
    ask.keep(turn.turnId, { change });
  }

  /** Everything read of this event may show the change: the home's counts, the boards, the table. */
  function refresh() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
  }

  async function choose(next: OneLineNext) {
    if (busy) return;
    setFailure(null);
    setBusy("read");
    try {
      keep({ preview: await previewOneLine(eventId, next) });
      setSkipped(new Set());
    } catch (error) {
      setFailure(readFailure(error));
    } finally {
      setBusy(null);
      // Only a body with the line calls the model; what was already read costs nothing.
      if (!next.wants) refreshCredits();
    }
  }

  const { people } = preview;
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

  function finish(text: string, applied: OneLineApplied, rest: OneLinePerson[]) {
    keep({
      preview: rest.length > 0 ? { ...NO_PREVIEW, people: rest } : null,
      done: { text, undo: applied.undo, rides: applied.ridesUnpublished, rooms: applied.roomsUnpublished },
    });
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
      keep({ ...outcome, done: { text: "되돌렸어요.", undo: [], rides: false, rooms: false } });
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
  return (
    <>
      {done ? (
        <div className="ask-change__done" role="status">
          <p className="ask-turn__say">{sentenceLines(done.text)}</p>
          {done.undo.length > 0 || done.rides || done.rooms ? (
            <div className="ask-change__done-tools">
              {done.undo.length > 0 && mayChange ? (
                <Button type="button" variant="secondary" size={32} loading={busy === "undo"} disabled={busy !== null} onClick={() => void undo(done.undo)}>
                  되돌리기
                </Button>
              ) : null}
              {done.rides ? (
                <ButtonLink variant="secondary" size={32} to={`/events/${eventId}/rides`} onClick={onGo}>
                  차량 공개
                </ButtonLink>
              ) : null}
              {done.rooms ? (
                <ButtonLink variant="secondary" size={32} to={`/events/${eventId}/rooms`} onClick={onGo}>
                  숙소 공개
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {preview.message ? <p className="ask-turn__say">{sentenceLines(preview.message)}</p> : null}
      {preview.question && busy !== "read" ? (
        <>
          <p id={`ask-${turn.turnId}`} className="ask-turn__say">
            {preview.question.text}
          </p>
          <ChoiceChips
            aria-labelledby={`ask-${turn.turnId}`}
            options={preview.question.choices.map((choice, index) => ({ value: String(index), label: choice.label }))}
            value={null}
            onChange={(value) => void choose(preview.question!.choices[Number(value)].next)}
          />
        </>
      ) : null}
      {busy === "read" ? <AskWait /> : null}
      {people.length > 0 ? (
        <div className="ask-turn__card ask-change">
          {people.map((person) => (
            <div key={person.participantId} className="ask-change__person">
              <p className="ask-change__name">
                {[person.cohort, person.name].filter(Boolean).join(" ")}
                {person.group ? <span>{person.group}</span> : null}
              </p>
              <ul className="ask-change__rows">
                {person.rows.map((row, index) => (
                  <Row
                    key={index}
                    row={row}
                    fixed={person.withdraw}
                    disabled={busy !== null || !mayChange}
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
              {person.withdraw && person.note ? <p className="ask-change__note">{person.note}</p> : null}
              {person.withdraw && !only && mayChange ? (
                <div className="ask-turn__actions">
                  <WithdrawButton person={person} busy={busy} onPress={withdraw} />
                </div>
              ) : null}
            </div>
          ))}
          {(only || anyRow) && mayChange ? (
            <div className="ask-turn__actions">
              <Button type="button" variant="secondary" size={32} disabled={busy !== null} onClick={() => keep({ ...outcome, preview: { ...NO_PREVIEW, message: "취소했어요." } })}>
                취소
              </Button>
              {only ? <WithdrawButton person={only} busy={busy} onPress={withdraw} /> : null}
              {anyRow ? (
                <Button type="button" variant="primary" size={32} loading={busy === "apply"} disabled={busy !== null || kept.length === 0} onClick={() => void apply()}>
                  수정하기
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {failure ? (
        <p className="ask-turn__failure" role="alert">
          {sentenceLines(failure)}
        </p>
      ) : null}
    </>
  );
}

function WithdrawButton({ person, busy, onPress }: { person: OneLinePerson; busy: Busy; onPress: (person: OneLinePerson) => Promise<void> }) {
  return (
    <Button
      type="button"
      variant="danger"
      size={32}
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
  if (same) value = <span className="ask-change__same">{row.before} 그대로</span>;
  else
    value = (
      <>
        {row.after === null ? (
          <span>{row.before}</span>
        ) : (
          <>
            <s className="ask-change__before">{row.before}</s>
            <span className="ask-change__to">
              <span className="ask-change__arrow" aria-hidden="true">
                →
              </span>
              <strong>{row.after}</strong>
            </span>
          </>
        )}
        {row.blocked ? <span className="ask-change__blocked">{row.blocked}</span> : null}
        {row.warning ? <span className="ask-change__warning">{row.warning}</span> : null}
      </>
    );
  return (
    <li className="ask-change__row">
      <label>
        <span className="ask-change__check">
          {same || fixed ? null : (
            <input type="checkbox" checked={checked} disabled={disabled || !applicable(row)} onChange={(event) => onChange(event.target.checked)} />
          )}
        </span>
        <span className="ask-change__label">{row.label}</span>
        <span className="ask-change__value">{value}</span>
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
  return "읽지 못했어요. 다시 골라 주세요.";
}

function applyFailure(error: unknown): string {
  if (isApiError(error, "CONFLICT") && error.extensions.reason === "OVER_CAPACITY") return "그사이 정원이 찼어요. 다시 보내 주세요.";
  if (isApiError(error, "CONCURRENT_MODIFICATION", "CONFLICT", "INVALID_STATE_TRANSITION", "RESOURCE_NOT_FOUND")) return STALE;
  if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) return "종료한 행사는 고칠 수 없어요.";
  return "고치지 못했어요. 다시 시도해 주세요.";
}
