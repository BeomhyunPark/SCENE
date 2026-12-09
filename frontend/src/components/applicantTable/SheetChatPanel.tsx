import { useEffect, useId, useRef, useState } from "react";
import type { ApplicationTable } from "../../api/applications";
import { isApiError } from "../../api/errors";
import { askSheetChat, type ChatProposal } from "../../api/sheetChat";
import { AiCreditLine } from "../AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "../aiCredits";
import { Button } from "../Button";
import { CloseIcon, SparkleIcon } from "../Icon";
import { IconButton } from "../IconButton";
import type { ColumnDef } from "./model";
import type { Workbook } from "./sheet";
import { chatSheetOf, formulasOf, newTabName, planOf, previewOf, proposalProblem, rebase, type PreviewCell } from "./sheetChat";
import type { SheetEditor } from "./useRosterSheet";
import "../AiButton.css";
import "./SheetChatPanel.css";

export const ASK_MAX = 500;

type Turn = {
  id: number;
  message: string;
  state: "asking" | "ready" | "failed" | "applied";
  proposal?: ChatProposal;
  /** Rows of the sheet when the proposal was asked for: a table's own references count from here. */
  base?: number;
  /** What the turn showed when it was applied; it no longer follows the sheet. */
  frozen?: Shown;
  failure?: string;
};

type Shown = { preview: PreviewCell[][]; formulas: { at: string; formula: string }[] };

/**
 * 시트 AI 채팅 (#856, Figma SCENE DS 23 FEEDBACK · Drawer Mode=Side 40:167). The operator asks in
 * words; the model proposes a formula, a small table under the sheet or a new column. The panel
 * shows it with values computed here on the real data, and only "적용" writes it (one undo step).
 * A proposal whose formula does not parse in formula.ts is asked for once more with the reason.
 */
export function SheetChatPanel({
  eventId,
  table,
  book,
  columns,
  lastShown,
  editor,
  onOpenTab,
  onClose,
}: {
  eventId: string;
  table: ApplicationTable;
  book: Workbook;
  /** Every column of the sheet (shown and hidden). */
  columns: readonly ColumnDef[];
  /** The last shown column: a new column goes after it. */
  lastShown: string | null;
  editor: SheetEditor;
  /** Opens a tab "적용" made (#855). */
  onOpenTab?: (tabId: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const next = useRef(1);
  const refreshCredits = useRefreshAiCredits(eventId);
  const tabs = editor.doc.tabs;
  const asking = turns.some((turn) => turn.state === "asking");
  const body = useRef<HTMLDivElement>(null);
  const last = turns[turns.length - 1];
  // The newest turn stays in view as it is asked and answered.
  useEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, last?.state]);

  function update(id: number, patch: Partial<Turn>) {
    setTurns((before) => before.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
  }

  async function ask() {
    const message = text.trim();
    if (!message || asking) return;
    const id = next.current++;
    setTurns((before) => [...before, { id, message, state: "asking" }]);
    setText("");
    const sheet = chatSheetOf(book, columns, table, tabs);
    const base = book.layout.rowKeys.length;
    try {
      let proposal = await askSheetChat(eventId, { message, sheet });
      let problem = proposalProblem(proposal, book);
      if (problem) {
        proposal = await askSheetChat(eventId, { message, sheet, retry: problem });
        problem = proposalProblem(proposal, book);
      }
      if (problem) update(id, { state: "failed", failure: "쓸 수 있는 수식을 만들지 못했어요. 조금 다르게 말해 주세요." });
      else update(id, { state: "ready", proposal, base });
    } catch (error) {
      update(id, {
        state: "failed",
        failure: isApiError(error, "AI_CREDITS_EXHAUSTED")
          ? AI_CREDITS_EXHAUSTED_TEXT
          : isApiError(error, "AI_DAILY_LIMIT")
            ? "오늘은 더 부탁할 수 없어요."
            : "답을 받지 못했어요. 잠시 뒤 다시 해 주세요.",
      });
    } finally {
      refreshCredits();
    }
  }

  /** The proposal placed under the sheet as it is now. */
  const placed = (turn: Turn) => rebase(turn.proposal!, turn.base ?? book.layout.rowKeys.length, book.layout.rowKeys.length);

  function apply(turn: Turn) {
    if (!turn.proposal) return;
    const proposal = placed(turn);
    const plan = planOf(proposal, book, lastShown, tabs);
    if (!plan) {
      update(turn.id, { state: "failed", failure: "탭은 20개까지 만들 수 있어요." });
      return;
    }
    const frozen = { preview: previewOf(proposal, book), formulas: formulasOf(proposal, book) };
    editor.change(plan.forward, plan.backward);
    update(turn.id, { state: "applied", frozen });
    if (plan.tabId) onOpenTab?.(plan.tabId);
  }

  return (
    <aside className="sheet-chat" role="complementary" aria-labelledby={titleId}>
      <header className="sheet-chat__head">
        <h2 id={titleId} className="sheet-chat__title">
          <SparkleIcon size={16} />
          AI에게 부탁하기
        </h2>
        <IconButton className="sheet-chat__close" label="닫기" variant="tertiary" size={40} icon={<CloseIcon />} onClick={onClose} />
      </header>
      <div className="sheet-chat__body" ref={body}>
        <p className="sheet-chat__note">열 이름과 값 요약만 보내요. 이름·연락처·메모는 보내지 않아요.</p>
        {turns.length === 0 ? <p className="sheet-chat__hint">예: 도착 예정 중 셔틀 타는 사람 수, 또래별 인원 표</p> : null}
        <ol className="sheet-chat__turns" aria-live="polite">
          {turns.map((turn) => (
            <li key={turn.id} className="sheet-chat__turn">
              <p className="sheet-chat__ask">{turn.message}</p>
              {turn.state === "asking" ? <p className="sheet-chat__muted">만드는 중이에요.</p> : null}
              {turn.state === "failed" ? (
                <p className="sheet-chat__alert" role="alert">
                  {turn.failure}
                </p>
              ) : null}
              {turn.proposal && (turn.state === "ready" || turn.state === "applied") ? (
                <Proposal
                  proposal={turn.proposal}
                  tabName={turn.proposal.kind === "TAB" ? newTabName(turn.proposal.tabName, turn.state === "applied" ? [] : tabs) : ""}
                  shown={turn.frozen ?? { preview: previewOf(placed(turn), book), formulas: formulasOf(placed(turn), book) }}
                  applied={turn.state === "applied"}
                  mayWrite={editor.mayWrite}
                  onApply={() => apply(turn)}
                />
              ) : null}
            </li>
          ))}
        </ol>
      </div>
      <form
        className="sheet-chat__foot"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <textarea
          className="sheet-chat__input"
          aria-label="부탁할 내용"
          rows={2}
          maxLength={ASK_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void ask();
            }
          }}
        />
        <Button type="submit" variant="primary" size={40} loading={asking} disabled={asking || text.trim().length === 0}>
          보내기
        </Button>
      </form>
      <div className="sheet-chat__credits">
        <AiCreditLine eventId={eventId} />
      </div>
    </aside>
  );
}

function Proposal({
  proposal,
  tabName,
  shown,
  applied,
  mayWrite,
  onApply,
}: {
  proposal: ChatProposal;
  /** The name a TAB proposal takes on this sheet. */
  tabName: string;
  shown: Shown;
  applied: boolean;
  mayWrite: boolean;
  onApply: () => void;
}) {
  if (proposal.kind === "NONE") return <p className="sheet-chat__answer">{proposal.summary || "수식으로 만들 수 없는 부탁이에요."}</p>;
  const { preview, formulas } = shown;
  return (
    <div className="sheet-chat__proposal">
      {proposal.summary ? <p className="sheet-chat__answer">{proposal.summary}</p> : null}
      {proposal.kind === "COLUMN" ? <p className="sheet-chat__label">새 열 · {proposal.columnLabel}</p> : null}
      {proposal.kind === "TAB" ? <p className="sheet-chat__label">새 탭 · {tabName}</p> : null}
      <table className="sheet-chat__preview" aria-label="미리보기">
        <tbody>
          {preview.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => (
                <td key={c} className={cell.formula ? "sheet-chat__value" : undefined}>
                  {cell.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="sheet-chat__formulas" aria-label="수식">
        {formulas.map((item) => (
          <li key={item.at}>
            <span className="sheet-chat__at">{proposal.kind === "COLUMN" ? "1행" : item.at}</span> <code>{item.formula}</code>
          </li>
        ))}
      </ul>
      <div className="sheet-chat__actions">
        {applied ? (
          <span className="sheet-chat__done" role="status">
            {proposal.kind === "TAB" ? "탭을 만들었어요." : "시트에 넣었어요."}
          </span>
        ) : (
          <Button type="button" variant="secondary" size={32} disabled={!mayWrite} onClick={onApply}>
            적용
          </Button>
        )}
      </div>
    </div>
  );
}
