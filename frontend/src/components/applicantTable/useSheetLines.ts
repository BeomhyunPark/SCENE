import { useMemo, useState } from "react";
import type { TableRow } from "../../api/applications";
import { groupRows, type ColumnDef } from "./model";
import { participantKey, type SheetRowRef, type Workbook } from "./sheet";
import type { Line } from "./sheetGridTypes";

/**
 * The lines of the sheet's body in drawing order: group headers when grouped (a folded group keeps
 * only its header), the participant rows, then the operator rows. `flat` is the rows alone, indexed
 * as the sheet's row numbers r.
 */
export function useSheetLines(rows: TableRow[], operatorRows: SheetRowRef[], groupBy: ColumnDef | null, book: Workbook) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // The workbook's own refs, not new ones: a row left in its place is not drawn again.
  const refs = useMemo(() => new Map(book.rows.map((ref) => [ref.key, ref])), [book]);
  const { lines, flat } = useMemo(() => {
    const out: Line[] = [];
    const flatRows: SheetRowRef[] = [];
    const push = (ref: SheetRowRef) => {
      out.push({ kind: "row", ref, index: flatRows.length });
      flatRows.push(ref);
    };
    const pushRow = (row: TableRow) => {
      const ref = refs.get(participantKey(row));
      if (ref) push(ref);
    };
    if (!groupBy) rows.forEach(pushRow);
    else {
      for (const group of groupRows(rows, groupBy)) {
        const open = !collapsed.has(group.key);
        out.push({ kind: "group", key: group.key, label: group.label, count: group.rows.length, open });
        if (open) group.rows.forEach(pushRow);
      }
    }
    operatorRows.forEach(push);
    return { lines: out, flat: flatRows };
  }, [rows, operatorRows, groupBy, collapsed, refs]);
  return { lines, flat, setCollapsed };
}
