import { refSlot, type Pointed } from "./formula";

/** Where a reference being pointed at starts: a cell, or a whole column (r null), on one tab. */
export type PointFrom = { r: number | null; c: number };

/** The reference a click last put into the formula being typed (#946). */
export type Point = Pointed & { from: PointFrom; tab: string };

/**
 * A formula typed in a cell of one tab while the cells of another tab are clicked into it (#946),
 * as in Sheets: the sheet keeps it while another tab is open, shows it in that tab's formula bar,
 * and puts it back in its cell when the operator returns, presses Enter or Esc.
 */
export type FormulaDraft = {
  /** The tab of the cell being typed into. */
  home: string;
  rowKey: string;
  colId: string;
  text: string;
  start: string;
  bar: boolean;
  caret: number;
  point: Point | null;
  /** Set when the operator ends it on another tab: the home tab then saves or drops it. */
  end?: "commit" | "cancel";
};

/** What a sheet needs to point at cells for formulas typed on any tab (#946). */
export type Pointing = {
  tabKey: string;
  /** The tab's name as a formula writes it before "!". */
  tabName: string;
  draft: FormulaDraft | null;
  setDraft: (draft: FormulaDraft | null) => void;
  /** Tells the tab bar the formula typed on this tab right now, to carry over to another tab mid-formula. */
  offer: (draft: FormulaDraft | null) => void;
  /** Back to the draft's tab, saving or dropping it. */
  endDraft: (how: "commit" | "cancel") => void;
  /** Saves the draft in its cell and stays here. */
  commitDraft: () => void;
};

/**
 * Whether the focused editor is in the middle of a formula where a click on a cell, a column or a
 * tab puts a reference in, instead of leaving the editor.
 */
export function isPointing(el: Element | null): boolean {
  if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) || !el.matches(".sheet-editor, .sheet-bar__input")) return false;
  if (!el.value.startsWith("=")) return false;
  const caret = el.selectionStart ?? el.value.length;
  return refSlot(el.value, caret) || (el.dataset.pointEnd !== undefined && Number(el.dataset.pointEnd) === caret);
}
