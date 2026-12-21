import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { ApplicationTable } from "../../api/applications";
import { isApiError } from "../../api/errors";
import { askSheetChat, type ChatProposal } from "../../api/sheetChat";
import { AiCreditLine } from "../AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "../aiCredits";
import { Button } from "../Button";
import { CloseIcon, SparkleIcon } from "../Icon";
import { IconButton } from "../IconButton";
import { sentenceLines } from "../sentenceLines";
import type { ColumnDef } from "./model";
import type { Workbook } from "./sheet";
import {
  chatSheetOf,
  editedTab,
  formulasOf,
  historyOf,
  madeTabsOf,
  planOf,
  previewOf,
  proposalProblem,
  rebase,
  tabNameOf,
  wholeColumns,
  type PreviewCell,
} from "./sheetChat";
import type { SheetEditor } from "./useRosterSheet";
import "../AiButton.css";
import "./SheetChatPanel.css";
import { useSay } from "../eventWordsContext";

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
  /** The tab a TAB or EDIT_TAB made or changed, as it was named when applied. */
  tabName?: string;
  failure?: string;
};

type Shown = {
  preview: PreviewCell[][];
  formulas: { at: string; formula: string }[];
};

/**
 * 시트 AI 채팅 (#856, Figma SCENE DS 23 FEEDBACK · Drawer Mode=Side 40:167). The operator asks in
 * words; the model answers, or proposes a formula, a small table under the sheet, a new column, a
 * new tab or a change to a tab (#869). The panel shows it with values computed here on the real
 * data, and only "적용" writes it (one undo step). A proposal whose formula does not parse in
 * formula.ts is asked for once more with the reason. The panel is one conversation: each ask goes
 * with the earlier turns and the tabs it made, so "그렇게 바꿔줘" knows what "그렇게" is.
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
  const t = useSay();
  const titleId = useId();
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const next = useRef(1);
  /** Tabs this conversation made or changed, by id, with the cells the model last wrote there. */
  const [made, setMade] = useState<ReadonlyMap<string, string[][]>>(new Map());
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
    setTurns((before) =>
      before.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
    );
  }

  async function ask() {
    const message = text.trim();
    if (!message || asking) return;
    const id = next.current++;
    setTurns((before) => [...before, { id, message, state: "asking" }]);
    setText("");
    const sheet = chatSheetOf(book, columns, table, tabs);
    const base = book.layout.rowKeys.length;
    const history = historyOf(turns, tabs);
    const madeTabs = madeTabsOf(made, tabs);
    const input = { message, sheet, history, tabs: madeTabs };
    try {
      let proposal = wholeColumns(await askSheetChat(eventId, input), book);
      let problem = proposalProblem(proposal, book);
      if (problem) {
        proposal = wholeColumns(
          await askSheetChat(eventId, { ...input, retry: problem }),
          book,
        );
        problem = proposalProblem(proposal, book);
      }
      if (problem)
        update(id, {
          state: "failed",
          failure:
            "쓸 수 있는 수식을 만들지 못했어요. 조금 다르게 말해 주세요.",
        });
      else update(id, { state: "ready", proposal, base });
    } catch (error) {
      update(id, {
        state: "failed",
        failure: isApiError(error, "AI_CREDITS_EXHAUSTED")
          ? AI_CREDITS_EXHAUSTED_TEXT
          : isApiError(error, "AI_DAILY_LIMIT")
            ? "오늘은 더 요청할 수 없어요."
            : "답을 받지 못했어요. 잠시 뒤 다시 해 주세요.",
      });
    } finally {
      refreshCredits();
    }
  }

  /** The proposal placed under the sheet as it is now. */
  const placed = (turn: Turn) =>
    rebase(
      turn.proposal!,
      turn.base ?? book.layout.rowKeys.length,
      book.layout.rowKeys.length,
    );

  /** What this conversation last wrote in the tab an EDIT_TAB names, so a rewrite clears it. */
  const previousOf = (proposal: ChatProposal) => {
    const tab = editedTab(proposal, tabs);
    return tab ? made.get(tab.id) : undefined;
  };

  function apply(turn: Turn) {
    if (!turn.proposal) return;
    const proposal = placed(turn);
    const previous = previousOf(proposal);
    const plan = planOf(proposal, book, lastShown, tabs, previous);
    if (!plan) {
      update(turn.id, {
        state: "failed",
        failure:
          proposal.kind === "EDIT_TAB"
            ? "고칠 탭이 없어요."
            : "탭은 20개까지 만들 수 있어요.",
      });
      return;
    }
    const tabName = tabNameOf(proposal, tabs);
    const frozen = {
      preview: previewOf(proposal, book, tabs, previous),
      formulas: formulasOf(proposal, book),
    };
    editor.change(plan.forward, plan.backward);
    update(turn.id, {
      state: "applied",
      frozen,
      tabName: tabName || undefined,
    });
    if (
      plan.tabId &&
      (proposal.kind === "TAB" || proposal.kind === "EDIT_TAB")
    ) {
      const id = plan.tabId;
      const cells =
        proposal.cells.length > 0 ? proposal.cells : (previous ?? []);
      setMade(
        (before) =>
          new Map([...[...before].filter(([key]) => key !== id), [id, cells]]),
      );
      onOpenTab?.(id);
    }
  }

  return (
    <aside
      className="sheet-chat"
      role="complementary"
      aria-labelledby={titleId}
    >
      <header className="sheet-chat__head">
        <h2 id={titleId} className="sheet-chat__title">
          <SparkleIcon size={16} />
          AI에게 부탁하기
        </h2>
        <IconButton
          className="sheet-chat__close"
          label="닫기"
          variant="tertiary"
          size={40}
          icon={<CloseIcon />}
          onClick={onClose}
        />
      </header>
      <div className="sheet-chat__body" ref={body}>
        <p className="sheet-chat__note">
          {sentenceLines("열 이름과 값 요약만 보내요. 이름·연락처·메모는 보내지 않아요.")}
        </p>
        {turns.length === 0 ? (
          <p className="sheet-chat__hint">
            {t`예: 도착 예정 중 셔틀 타는 사람 수, 또래별 인원 표`}
          </p>
        ) : null}
        <ol className="sheet-chat__turns" aria-live="polite">
          {turns.map((turn) => (
            <li key={turn.id} className="sheet-chat__turn">
              <p className="sheet-chat__ask">{turn.message}</p>
              {turn.state === "asking" ? (
                <p className="sheet-chat__muted">만드는 중이에요.</p>
              ) : null}
              {turn.state === "failed" ? (
                <p className="sheet-chat__alert" role="alert">
                  {sentenceLines(turn.failure ?? "")}
                </p>
              ) : null}
              {turn.proposal &&
              (turn.state === "ready" || turn.state === "applied") ? (
                <Proposal
                  proposal={turn.proposal}
                  tabName={turn.tabName ?? tabNameOf(turn.proposal, tabs)}
                  shown={
                    turn.frozen ?? {
                      preview: previewOf(
                        placed(turn),
                        book,
                        tabs,
                        previousOf(turn.proposal),
                      ),
                      formulas: formulasOf(placed(turn), book),
                    }
                  }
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
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void ask();
            }
          }}
        />
        <Button
          type="submit"
          variant="primary"
          size={40}
          loading={asking}
          disabled={asking || text.trim().length === 0}
        >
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
  /** The name a TAB or EDIT_TAB proposal leaves its tab with. */
  tabName: string;
  shown: Shown;
  applied: boolean;
  mayWrite: boolean;
  onApply: () => void;
}) {
  if (proposal.kind === "NONE")
    return (
      <p className="sheet-chat__answer">
        {sentenceLines(proposal.summary || "수식으로 만들 수 없는 요청이에요.")}
      </p>
    );
  if (proposal.kind === "ANSWER")
    return <p className="sheet-chat__answer">{sentenceLines(proposal.summary)}</p>;
  const { preview, formulas } = shown;
  return (
    <div className="sheet-chat__proposal">
      {proposal.summary ? (
        <p className="sheet-chat__answer">{sentenceLines(proposal.summary)}</p>
      ) : null}
      {proposal.kind === "COLUMN" ? (
        <p className="sheet-chat__label">새 열 · {proposal.columnLabel}</p>
      ) : null}
      {proposal.kind === "TAB" ? (
        <p className="sheet-chat__label">새 탭 · {tabName}</p>
      ) : null}
      {proposal.kind === "EDIT_TAB" ? (
        <p className="sheet-chat__label">탭 고치기 · {tabName}</p>
      ) : null}
      <div className="sheet-chat__scroll">
        <table className="sheet-chat__preview" aria-label="미리보기">
          <tbody>
            {preview.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td
                    key={c}
                    className={cell.formula ? "sheet-chat__value" : undefined}
                    style={cellStyle(cell)}
                  >
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {formulas.length > FORMULAS_SHOWN ? (
        <details className="sheet-chat__more">
          <summary>수식 {formulas.length}개</summary>
          <FormulaList proposal={proposal} formulas={formulas} />
        </details>
      ) : formulas.length > 0 ? (
        <FormulaList proposal={proposal} formulas={formulas} />
      ) : null}
      <div className="sheet-chat__actions">
        {applied ? (
          <span className="sheet-chat__done" role="status">
            {proposal.kind === "TAB"
              ? "탭을 만들었어요."
              : proposal.kind === "EDIT_TAB"
                ? "탭을 고쳤어요."
                : "시트에 넣었어요."}
          </span>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size={32}
            disabled={!mayWrite}
            onClick={onApply}
          >
            적용
          </Button>
        )}
      </div>
    </div>
  );
}

/** Formulas listed openly; more fold under "수식 n개". */
const FORMULAS_SHOWN = 4;

function FormulaList({
  proposal,
  formulas,
}: {
  proposal: ChatProposal;
  formulas: Shown["formulas"];
}) {
  return (
    <ul className="sheet-chat__formulas" aria-label="수식">
      {formulas.map((item) => (
        <li key={item.at}>
          <span className="sheet-chat__at">
            {proposal.kind === "COLUMN" ? "1행" : item.at}
          </span>{" "}
          <code>{item.formula}</code>
        </li>
      ))}
    </ul>
  );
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
