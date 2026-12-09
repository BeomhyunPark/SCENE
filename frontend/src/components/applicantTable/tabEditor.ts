import { cellKey, cleanFormat, newSheetId, OPERATOR_COLUMN, OPERATOR_ROW, type CellFormat, type SheetOp, type SheetTab } from "../../api/rosterSheet";
import { toStored, type Workbook } from "./sheet";
import type { CellWrite, SheetEditor } from "./useRosterSheet";

/**
 * The editor of one free tab (#855) in the shape SheetGrid uses, so a tab is drawn and typed into
 * like the participant sheet. Every cell of a tab holds its own value; each change goes to the
 * operator sheet as an operation with `tab` and shares the sheet's undo history.
 */
export function tabEditor(editor: SheetEditor, tab: SheetTab): SheetEditor {
  const at = { tab: tab.id };
  const may = editor.mayWrite;
  const column = (colId: string) => colId.slice(OPERATOR_COLUMN.length);
  const row = (rowKey: string) => rowKey.slice(OPERATOR_ROW.length);
  const cellsOf = (match: (rowKey: string, colKey: string) => boolean): SheetOp[] =>
    Object.entries(tab.cells).flatMap(([key, cell]) => {
      const [r, c] = key.split("|");
      return match(r, c) ? [{ op: "setCell" as const, ...at, row: r, col: c, value: cell.v ?? null, format: cell.f ?? null }] : [];
    });

  return {
    ...editor,
    overlay: new Map(),
    lockReason: () => (may ? null : "운영 시트를 고칠 권한이 없어요."),
    choicesFor: () => null,
    commit: (writes: CellWrite[], book: Workbook) => {
      editor.setNotice("");
      if (!may) return;
      const forward: SheetOp[] = [];
      const backward: SheetOp[] = [];
      for (const item of writes) {
        const before = book.raw(item.rowKey, item.colId);
        if (before === item.text) continue;
        forward.push({ op: "setCell", ...at, row: item.rowKey, col: item.colId, value: toStored(item.text, book.layout) || null });
        backward.push({ op: "setCell", ...at, row: item.rowKey, col: item.colId, value: toStored(before, book.layout) || null });
      }
      if (forward.length > 0) editor.change(forward, backward);
    },
    formatCells: (cells: { rowKey: string; colId: string }[], patch: CellFormat | null) => {
      if (!may || cells.length === 0) return;
      const forward: SheetOp[] = [];
      const backward: SheetOp[] = [];
      for (const cell of cells) {
        const before = tab.cells[cellKey(cell.rowKey, cell.colId)]?.f ?? null;
        const after = patch === null ? null : cleanFormat({ ...before, ...patch });
        forward.push({ op: "setCell", ...at, row: cell.rowKey, col: cell.colId, format: after });
        backward.push({ op: "setCell", ...at, row: cell.rowKey, col: cell.colId, format: before });
      }
      editor.change(forward, backward);
    },
    addColumn: (after: string | null): string => {
      const id = newSheetId();
      editor.change([{ op: "addColumn", ...at, id, label: "", after }], [{ op: "deleteColumn", ...at, id }]);
      return OPERATOR_COLUMN + id;
    },
    renameColumn: () => {},
    deleteColumn: (colId: string) => {
      const id = column(colId);
      const index = tab.columns.findIndex((item) => item.id === id);
      if (index < 0) return;
      const after = index > 0 ? OPERATOR_COLUMN + tab.columns[index - 1].id : null;
      const restore: SheetOp[] = [{ op: "addColumn", ...at, id, label: tab.columns[index].label, after }, ...cellsOf((_r, c) => c === colId)];
      if (tab.rules.some((rule) => rule.col === colId)) restore.push({ op: "setRules", ...at, rules: tab.rules });
      editor.change([{ op: "deleteColumn", ...at, id }], restore);
    },
    addRows: (count: number, index: number | null = null) => {
      const ids = Array.from({ length: Math.max(1, Math.min(count, 500)) }, () => newSheetId());
      const start = index ?? tab.rows.length;
      editor.change(
        ids.map((id, i) => ({ op: "addRow", ...at, id, index: start + i })),
        ids.map((id) => ({ op: "deleteRow", ...at, id })),
      );
    },
    deleteRows: (ids: string[]) => {
      const kept = ids.filter((id) => tab.rows.some((item) => item.id === id));
      if (kept.length === 0) return;
      // Rows come back in their old order: lowest index first, then their cells.
      const restore: SheetOp[] = kept
        .map((id) => ({ id, index: tab.rows.findIndex((item) => item.id === id) }))
        .sort((a, b) => a.index - b.index)
        .map(({ id, index }) => ({ op: "addRow" as const, ...at, id, index }));
      restore.push(...cellsOf((r) => kept.includes(row(r))));
      editor.change(
        kept.map((id) => ({ op: "deleteRow", ...at, id })),
        restore,
      );
    },
    setRules: () => {},
  };
}
