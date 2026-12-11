import type { KeyboardEvent } from "react";
import type { ColumnDef } from "./model";
import { isOperatorColumn, type SheetRowRef, type Workbook } from "./sheet";

/** Whether a key press belongs to an IME composition (Hangul and friends) rather than to the sheet. */
export function composing(event: KeyboardEvent<HTMLElement>): boolean {
  return event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
}

/** Whether a moment taken with `performance.now()` was within the last 150 ms. */
export function justNow(at: number): boolean {
  return performance.now() - at <= 150;
}

/** The click that ends a press used for pointing does not also press what is under it. */
export function swallowNextClick() {
  const swallow = (click: MouseEvent) => {
    click.preventDefault();
    click.stopPropagation();
  };
  window.addEventListener(
    "mouseup",
    () => {
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    },
    { once: true },
  );
}

/** The text a cell shows, for measuring it when a column or row is fit to its content. */
export function shownText(book: Workbook, ref: SheetRowRef, column: ColumnDef): string {
  if (ref.kind === "operator" || isOperatorColumn(column.id)) return book.display(ref.key, column.id);
  return ref.kind === "participant" ? column.text(ref.row) : "";
}

export function range_(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

/** A cell for the clipboard: with a tab or line break it is quoted, so Sheets and Excel keep it one cell. */
export function clipboardCell(text: string): string {
  return /[\t\r\n]/.test(text) || text.startsWith('"') ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Puts a line break at the caret of a cell editor and returns the new text; the caret follows it. */
export function breakAtCaret(field: HTMLTextAreaElement): string {
  const { value, selectionStart, selectionEnd } = field;
  const at = selectionStart + 1;
  requestAnimationFrame(() => field.setSelectionRange(at, at));
  return value.slice(0, selectionStart) + "\n" + value.slice(selectionEnd);
}
