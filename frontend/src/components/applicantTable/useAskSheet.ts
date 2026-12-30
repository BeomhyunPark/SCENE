import { useMemo } from "react";
import type { ApplicationTable } from "../../api/applications";
import type { SheetOutcome } from "../../api/ask";
import { askSheetChat, type ChatProposal } from "../../api/sheetChat";
import { AskFailure, useLendSheet, type AskSheet, type SheetAsk } from "../askContext";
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
  type MadeCells,
} from "./sheetChat";
import type { SheetEditor } from "./useRosterSheet";

/**
 * 시트 AI (#856): 참가 현황 lends its sheet to AI에게 묻기 (DEC-193). The model answers, or proposes a formula, a small
 * table under the sheet, a new column, a new tab or a change to a tab (#869); the values are computed here on the
 * real data and only `apply` writes. A proposal whose formula does not parse in formula.ts is asked for once more
 * with the reason. Each ask goes with the earlier ones and the tabs they made, so "그렇게 바꿔줘" knows what "그렇게" is.
 */
export function useAskSheet({
  eventId,
  table,
  book,
  columns,
  lastShown,
  editor,
  showing,
  able,
  onShow,
  onOpenTab,
}: {
  eventId: string;
  table: ApplicationTable;
  book: Workbook;
  /** Every column of the sheet (shown and hidden). */
  columns: readonly ColumnDef[];
  /** The last shown column: a new column goes after it. */
  lastShown: string | null;
  editor: SheetEditor;
  showing: boolean;
  /** This operator may change the sheet and this screen can show it. */
  able: boolean;
  onShow: () => void;
  onOpenTab: (tabId: string) => void;
}): void {
  const sheet = useMemo<AskSheet | null>(() => {
    if (!able) return null;
    const tabs = editor.doc.tabs;

    /** The proposal placed under the sheet as it is now, on the columns as they are now. */
    const placed = (made: SheetOutcome) => {
      const rows = book.layout.rowKeys.length;
      return rebase(followColumns(made.proposal, made.cols, made.base, book), made.base, rows);
    };
    /** What the conversation last wrote in the tab an EDIT_TAB names, so a rewrite clears it. */
    const previousOf = (proposal: ChatProposal, before: SheetAsk[]) => {
      const tab = editedTab(proposal, tabs);
      return tab ? madeCells(before).get(tab.id)?.cells : undefined;
    };

    return {
      showing,
      show: onShow,
      ask: async (message, before) => {
        const input = {
          message,
          sheet: chatSheetOf(book, columns, table, tabs),
          history: historyOf(
            before.map(({ message: ask, made }) => ({
              message: ask,
              state: made.applied ? "applied" : "ready",
              proposal: made.proposal,
              tabName: made.tabName,
            })),
            tabs,
          ),
          tabs: madeTabsOf(madeCells(before), tabs, book),
        };
        const made = { cols: [...book.layout.colIds], base: book.layout.rowKeys.length, applied: false };
        let proposal = wholeColumns(await askSheetChat(eventId, input), book);
        let problem = proposalProblem(proposal, book);
        if (problem) {
          proposal = wholeColumns(await askSheetChat(eventId, { ...input, retry: problem }), book);
          problem = proposalProblem(proposal, book);
        }
        if (problem) throw new AskFailure("쓸 수 있는 수식을 만들지 못했어요. 조금 다르게 말해 주세요.");
        return { ...made, proposal };
      },
      shown: (made, before) => {
        const proposal = placed(made);
        return {
          preview: previewOf(proposal, book, tabs, previousOf(proposal, before)),
          formulas: formulasOf(proposal, book),
          tabName: tabNameOf(proposal, tabs),
        };
      },
      apply: (made, before) => {
        const proposal = placed(made);
        const plan = planOf(proposal, book, lastShown, tabs, previousOf(proposal, before));
        if (!plan) return proposal.kind === "EDIT_TAB" ? "고칠 탭이 없어요." : "탭은 20개까지 만들 수 있어요.";
        const applied: SheetOutcome = {
          proposal,
          cols: [...book.layout.colIds],
          base: book.layout.rowKeys.length,
          applied: true,
          tabId: plan.tabId ?? undefined,
          tabName: tabNameOf(proposal, tabs) || undefined,
          formulas: formulasOf(proposal, book),
        };
        onShow();
        editor.change(plan.forward, plan.backward);
        if (plan.tabId && (proposal.kind === "TAB" || proposal.kind === "EDIT_TAB")) onOpenTab(plan.tabId);
        return applied;
      },
    };
  }, [able, book, columns, editor, eventId, lastShown, onOpenTab, onShow, showing, table]);
  useLendSheet(sheet);
}

/** Tabs the conversation made or changed, by id, with the cells it last wrote there. */
function madeCells(asks: readonly SheetAsk[]): Map<string, MadeCells> {
  const cells = new Map<string, MadeCells>();
  for (const { made } of asks) {
    const { proposal, tabId, cols } = made;
    if (!made.applied || !tabId || (proposal.kind !== "TAB" && proposal.kind !== "EDIT_TAB")) continue;
    // A restyle writes no cells: the ones written before stay the tab's.
    const next = proposal.cells.length > 0 ? { cells: proposal.cells, cols } : (cells.get(tabId) ?? { cells: [], cols });
    cells.delete(tabId);
    cells.set(tabId, next);
  }
  return cells;
}
