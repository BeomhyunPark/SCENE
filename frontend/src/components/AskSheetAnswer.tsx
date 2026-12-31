import { useMemo, useState, type CSSProperties } from "react";
import type { AskTurn, SheetOutcome } from "../api/ask";
import type { PreviewCell } from "./applicantTable/sheetChat";
import { sheetAsks, useAskTalk, type Ask } from "./askContext";
import { AskWait } from "./AskWait";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { sentenceLines } from "./sentenceLines";
import { usePhone } from "./usePhone";

/**
 * 시트 AI (#856, DEC-162) in AI에게 묻기 (DEC-193): a small table, a column or a tab for the 참가 현황 sheet. The screen
 * with the sheet makes it and shows it with values computed there; "시트에 넣기" writes it as one undo step. The
 * conversation keeps the formulas only, never a value of the sheet.
 */
export function AskSheetAnswer({ ask, turn, onGo }: { ask: Ask; turn: AskTurn; onGo?: () => void }) {
  const phone = usePhone();
  const talk = useAskTalk(ask.eventId);
  const [refused, setRefused] = useState<string | null>(null);
  const { sheet } = ask;
  const made = turn.outcome?.sheet ?? null;
  const turns = talk.data?.turns;
  const before = useMemo(() => sheetAsks((turns ?? []).filter((other) => other.turnId !== turn.turnId)), [turns, turn.turnId]);
  const now = useMemo(() => (sheet && made && !made.applied && !wordsOnly(made) ? sheet.shown(made, before) : null), [sheet, made, before]);

  if (ask.making === turn.turnId) return <AskWait />;
  const failure = refused ?? (ask.makeFailure?.turnId === turn.turnId ? ask.makeFailure.text : null);
  const alert = failure ? (
    <p className="ask-turn__failure" role="alert">
      {sentenceLines(failure)}
    </p>
  ) : null;
  const go = () => {
    onGo?.();
    ask.make(turn);
  };

  if (!made) {
    return (
      <div className="ask-turn__answer">
        {alert}
        {phone ? (
          <p className="ask-turn__say">참가 현황 시트는 PC에서 만들 수 있어요.</p>
        ) : (
          <div className="ask-turn__actions ask-turn__actions--start">
            <Button type="button" variant="secondary" size={32} disabled={ask.making !== null} onClick={go}>
              {sheet ? "다시 만들기" : "참가 현황에서 만들기"}
            </Button>
          </div>
        )}
      </div>
    );
  }

  const { proposal } = made;
  if (proposal.kind === "ANSWER" || proposal.kind === "NONE") {
    return (
      <div className="ask-turn__answer">
        <p className="ask-turn__say">{sentenceLines(proposal.summary || "수식으로 만들 수 없는 요청이에요.")}</p>
      </div>
    );
  }
  const formulas = made.formulas ?? now?.formulas ?? [];
  const tabName = made.tabName ?? now?.tabName ?? ("tabName" in proposal ? proposal.tabName : "");
  const label =
    proposal.kind === "COLUMN"
      ? `새 열 · ${proposal.columnLabel}`
      : proposal.kind === "TAB"
        ? `새 탭 · ${tabName}`
        : proposal.kind === "EDIT_TAB"
          ? `탭 수정하기 · ${tabName}`
          : null;

  function apply() {
    if (!sheet || !made) return;
    const applied = sheet.apply(made, before);
    if (typeof applied === "string") {
      setRefused(applied);
      return;
    }
    setRefused(null);
    ask.keep(turn.turnId, { sheet: applied });
  }

  return (
    <div className="ask-turn__answer">
      {proposal.summary ? <p className="ask-turn__say">{sentenceLines(proposal.summary)}</p> : null}
      <div className="ask-turn__card ask-sheet">
        {label ? <p className="ask-sheet__label">{label}</p> : null}
        {now && now.preview.length > 0 ? (
          <div className="ask-sheet__scroll">
            <table className="ask-sheet__preview" aria-label="미리보기">
              <tbody>
                {now.preview.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => (
                      <td key={c} className={cell.formula ? "ask-sheet__value" : undefined} style={cellStyle(cell)}>
                        {cell.text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {formulas.length > 0 ? (
          <details className="ask-sheet__more">
            <summary>수식 {formulas.length}개</summary>
            <ul className="ask-sheet__formulas" aria-label="수식">
              {formulas.map((item) => (
                <li key={item.at}>
                  <span>{proposal.kind === "COLUMN" ? "1행" : item.at}</span> <code>{item.formula}</code>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="ask-turn__actions">
          {made.applied ? (
            <span className="ask-sheet__done" role="status">
              {proposal.kind === "TAB" ? "탭을 만들었어요." : proposal.kind === "EDIT_TAB" ? "탭을 고쳤어요." : "시트에 넣었어요."}
            </span>
          ) : sheet ? (
            <Button type="button" variant="secondary" size={32} onClick={apply}>
              {proposal.kind === "EDIT_TAB" ? "탭 수정하기" : "시트에 넣기"}
            </Button>
          ) : phone ? null : (
            <ButtonLink variant="secondary" size={32} to={`/events/${ask.eventId}/participants`} onClick={onGo}>
              참가 현황 열기
            </ButtonLink>
          )}
        </div>
      </div>
      {alert}
    </div>
  );
}

function wordsOnly({ proposal }: SheetOutcome): boolean {
  return proposal.kind === "ANSWER" || proposal.kind === "NONE";
}

/** A preview cell drawn with the tab's formats (#869), as the sheet will show it. */
function cellStyle(cell: PreviewCell): CSSProperties | undefined {
  const format = cell.format;
  if (!format) return undefined;
  return {
    ...(format.b ? { fontWeight: 700 } : {}),
    ...(format.i ? { fontStyle: "italic" } : {}),
    ...(format.color ? { color: format.color } : {}),
    ...(format.fill ? { background: format.fill } : {}),
    ...(format.align ? { textAlign: format.align } : {}),
  };
}
