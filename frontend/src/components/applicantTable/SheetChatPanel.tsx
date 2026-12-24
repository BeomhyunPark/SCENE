import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { ApplicationTable } from "../../api/applications";
import { isApiError } from "../../api/errors";
import { newSheetId } from "../../api/rosterSheet";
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
  followColumns,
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
import { ASK_FAILED, type SheetChat, type Turn } from "./useSheetChat";
import "../AiButton.css";
import "./SheetChatPanel.css";
import { useSay } from "../eventWordsContext";

export const ASK_MAX = 500;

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
 * with the earlier turns and the tabs it made, so "그렇게 바꿔줘" knows what "그렇게" is. The
 * conversation outlives the panel (DEC-162); "새 대화" empties it.
 */
export function SheetChatPanel({
  eventId,
  chat,
  table,
  book,
  columns,
  lastShown,
  editor,
  onOpenTab,
  onClose,
}: {
  eventId: string;
  chat: SheetChat;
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
  /** `made`: tabs this conversation made or changed, by id, with the cells the model last wrote there. */
  const { turns, made, add, update, setMade } = chat;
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

  async function ask() {
    const message = text.trim();
    if (!message || asking) return;
    const id = newSheetId();
    add({ id, message, state: "asking" });
    setText("");
    const sheet = chatSheetOf(book, columns, table, tabs);
    const base = book.layout.rowKeys.length;
    const cols = [...book.layout.colIds];
    const history = historyOf(turns, tabs);
    const madeTabs = madeTabsOf(made, tabs, book);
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
      else update(id, { state: "ready", proposal, base, cols });
    } catch (error) {
      update(id, {
        state: "failed",
        failure: isApiError(error, "AI_CREDITS_EXHAUSTED")
          ? AI_CREDITS_EXHAUSTED_TEXT
          : isApiError(error, "AI_DAILY_LIMIT")
            ? "오늘은 더 요청할 수 없어요."
            : ASK_FAILED,
      });
    } finally {
      refreshCredits();
    }
  }

  /** The proposal placed under the sheet as it is now, on the columns as they are now. */
  const placed = (turn: Turn) => {
    const rows = book.layout.rowKeys.length;
    const base = turn.base ?? rows;
    const moved = followColumns(turn.proposal!, turn.cols ?? book.layout.colIds, base, book);
    return rebase(moved, base, rows);
  };

  /** What this conversation last wrote in the tab an EDIT_TAB names, so a rewrite clears it. */
  const previousOf = (proposal: ChatProposal) => {
    const tab = editedTab(proposal, tabs);
    return tab ? made.get(tab.id)?.cells : undefined;
  };

  /** An applied turn shows what it wrote then; one read back from the device has no values left to show. */
  const shownOf = (turn: Turn): Shown => {
    if (turn.state === "applied") return { preview: turn.preview ?? [], formulas: turn.formulas ?? [] };
    const proposal = placed(turn);
    return { preview: previewOf(proposal, book, tabs, previousOf(proposal)), formulas: formulasOf(proposal, book) };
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
    const shown = shownOf(turn);
    editor.change(plan.forward, plan.backward);
    update(turn.id, {
      state: "applied",
      ...shown,
      tabName: tabName || undefined,
    });
    if (
      plan.tabId &&
      (proposal.kind === "TAB" || proposal.kind === "EDIT_TAB")
    ) {
      const id = plan.tabId;
      const cols = [...book.layout.colIds];
      // A restyle writes no cells: the ones it wrote before stay the tab's.
      setMade(id, proposal.cells.length > 0 ? { cells: proposal.cells, cols } : (made.get(id) ?? { cells: [], cols }));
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
        <span className="sheet-chat__head-tools">
          {turns.length > 0 ? (
            <Button type="button" variant="tertiary" size={32} onClick={chat.clear}>
              새 대화
            </Button>
          ) : null}
          <IconButton
            className="sheet-chat__close"
            label="닫기"
            variant="tertiary"
            size={40}
            icon={<CloseIcon />}
            onClick={onClose}
          />
        </span>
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
                  shown={shownOf(turn)}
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
      {preview.length > 0 ? (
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
      ) : null}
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
