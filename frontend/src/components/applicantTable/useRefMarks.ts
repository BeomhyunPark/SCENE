import { useMemo } from "react";
import { formulaRefs, REF_COLORS, refColorIndexes, type RefMark } from "./formula";
import type { FormulaDraft, Point } from "./pointing";
import type { SheetRowRef } from "./sheet";
import type { CellMark } from "./sheetGridTypes";

/**
 * The references of the formula being typed, coloured, drawn on the cells of this tab (#946):
 * `refMarks` for the formula's own text, `rowMarks` for the cells by row. A reference with no tab
 * name belongs to the tab the formula is typed on; `remote` is the formula from another tab.
 */
export function useRefMarks(
  live: { text: string; point: Point | null } | null,
  flat: SheetRowRef[],
  columnCount: number,
  remote: FormulaDraft | null,
  pointingTabName: string | undefined,
) {
  const refMarks = useMemo(() => {
    if (!live) return null;
    const marks = formulaRefs(live.text);
    return marks.length > 0 ? { marks, colors: refColorIndexes(marks) } : null;
  }, [live?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const livePoint = live?.point ?? null;
  const rowMarks = useMemo(() => {
    const out = new Map<number, CellMark[]>();
    if (!refMarks || flat.length === 0) return out;
    const tabName = (pointingTabName ?? "").toLowerCase();
    refMarks.marks.forEach((mark: RefMark, at) => {
      const here = mark.sheet === undefined ? !remote : mark.sheet.toLowerCase() === tabName;
      if (!here || mark.c1 > columnCount - 1) return;
      const color = REF_COLORS[refMarks.colors[at]];
      const isPointed = !!livePoint && livePoint.start === mark.start && livePoint.end === mark.end;
      const c2 = Math.min(mark.c2, columnCount - 1);
      flat.forEach((ref, index) => {
        const n = ref.number - 1;
        if (mark.r1 !== null && (n < mark.r1 || n > mark.r2!)) return;
        const cell: CellMark = {
          c1: mark.c1,
          c2,
          top: mark.r1 === null ? index === 0 : n === mark.r1,
          bottom: mark.r1 === null ? index === flat.length - 1 : n === mark.r2,
          color,
          pointing: isPointed,
        };
        const list = out.get(index);
        if (list) list.push(cell);
        else out.set(index, [cell]);
      });
    });
    return out;
  }, [refMarks, livePoint, flat, columnCount, remote, pointingTabName]);
  return { refMarks, rowMarks };
}
