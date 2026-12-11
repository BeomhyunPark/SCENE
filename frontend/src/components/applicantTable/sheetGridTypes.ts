import type { Point } from "./pointing";
import type { SheetRowRef } from "./sheet";

export type Cell = { r: number; c: number };
export type Range = { top: number; bottom: number; left: number; right: number };

/** One line of the grid body: a group header or a sheet row at flat index `index`. */
export type Line = { kind: "group"; key: string; label: string; count: number; open: boolean } | { kind: "row"; ref: SheetRowRef; index: number };

/**
 * `typed`: the edit began by typing into a selected cell, so the arrow keys commit and move as in
 * Sheets; an edit opened with Enter, F2 or a double click keeps the arrows for the caret.
 */
export type Editing = { r: number; c: number; text: string; bar: boolean; start: string; typed?: boolean; point?: Point | null };

/** Keys the IME may swallow while a syllable is composed; replayed once it is committed. */
export type ImeKey = { name: string; shift: boolean };

/** A reference of the formula being typed, drawn on one row of the sheet (#946). */
export type CellMark = { c1: number; c2: number; top: boolean; bottom: boolean; color: string; pointing: boolean };
export const NO_MARKS: CellMark[] = [];
export type Menu = { x: number; y: number; kind: "column" | "row" | "cell"; c: number; r: number } | null;

export type Freeze = { cols: number; rows: number };
