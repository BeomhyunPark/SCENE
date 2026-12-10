import { clampHeight, clampWidth } from "./model";

/** Cell padding left + right, and the line height / vertical padding a wrapped cell uses (SheetGrid.css). */
const CELL_PAD = 16;
const HEADER_PAD = 64;
const LINE_H = 20;
const ROW_PAD = 12;

export type Measure = (text: string) => number;

/**
 * Text width in px for the font of `el`. Canvas when the browser has one, else a rough
 * per-character estimate (wide letters count as a full em) so tests and old browsers still get a size.
 */
export function textMeasure(el: Element | null): Measure {
  const style = el ? getComputedStyle(el) : null;
  const size = Number.parseFloat(style?.fontSize ?? "") || 14;
  const estimate: Measure = (text) => [...text].reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? size * 0.55 : size), 0);
  try {
    if (!style || /jsdom/i.test(navigator.userAgent)) return estimate;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return estimate;
    context.font = style.font;
    return (text) => context.measureText(text).width;
  } catch {
    return estimate;
  }
}

/** Width that shows the longest cell line and the header label; `extra` is room a cell adds (avatar, tags). */
export function fitWidth(texts: readonly string[], header: string, measure: Measure, extra = 0): number {
  let longest = 0;
  for (const text of texts) for (const line of text.split("\n")) longest = Math.max(longest, measure(line));
  return clampWidth(Math.max(longest + CELL_PAD + extra, measure(header) + HEADER_PAD));
}

/** Height that shows every cell of a row once its lines wrap at the column's width. */
export function fitHeight(cells: readonly { text: string; width: number }[], measure: Measure): number {
  let lines = 1;
  for (const { text, width } of cells) {
    const room = Math.max(1, width - CELL_PAD);
    let count = 0;
    for (const line of text.split("\n")) count += Math.max(1, Math.ceil(measure(line) / room));
    lines = Math.max(lines, count);
  }
  return clampHeight(lines * LINE_H + ROW_PAD);
}
