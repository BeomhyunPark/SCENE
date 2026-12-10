/**
 * 명찰 인쇄 배치 (#990): as many cards as fit on A4 at their real size, centred, with no gap so one cut line serves two
 * cards. Back pages put each card behind its front for a long-edge flip: the same row, the column mirrored.
 */
export const A4 = { widthMm: 210, heightMm: 297 } as const;

export type Grid = { cols: number; rows: number; perPage: number; offsetX: number; offsetY: number };
export type Slot = { x: number; y: number; col: number; row: number };

export function gridFor(card: { widthMm: number; heightMm: number }, paper: { widthMm: number; heightMm: number } = A4): Grid {
  // A hair of slack so 2 × 105 mm fits 210 mm after rounding.
  const cols = Math.max(1, Math.floor((paper.widthMm + 0.01) / card.widthMm));
  const rows = Math.max(1, Math.floor((paper.heightMm + 0.01) / card.heightMm));
  return {
    cols,
    rows,
    perPage: cols * rows,
    offsetX: Math.max(0, (paper.widthMm - cols * card.widthMm) / 2),
    offsetY: Math.max(0, (paper.heightMm - rows * card.heightMm) / 2),
  };
}

/** Where the `index`-th card of a page sits; `back` mirrors the column for a long-edge flip. */
export function slotFor(index: number, grid: Grid, card: { widthMm: number; heightMm: number }, back: boolean): Slot {
  const row = Math.floor(index / grid.cols);
  const col = index % grid.cols;
  const placedCol = back ? grid.cols - 1 - col : col;
  return { col: placedCol, row, x: grid.offsetX + placedCol * card.widthMm, y: grid.offsetY + row * card.heightMm };
}

export type PrintPage<T> = { side: "front" | "back"; items: { item: T; slot: Slot }[] };

/** Pages in print order: front 1, (back 1), front 2, (back 2) … */
export function printPages<T>(items: readonly T[], card: { widthMm: number; heightMm: number }, duplex: boolean): PrintPage<T>[] {
  const grid = gridFor(card);
  const pages: PrintPage<T>[] = [];
  for (let at = 0; at < items.length; at += grid.perPage) {
    const chunk = items.slice(at, at + grid.perPage);
    pages.push({ side: "front", items: chunk.map((item, i) => ({ item, slot: slotFor(i, grid, card, false) })) });
    if (duplex) pages.push({ side: "back", items: chunk.map((item, i) => ({ item, slot: slotFor(i, grid, card, true) })) });
  }
  return pages;
}

/** The cut lines of a page: every card edge, running the whole page so the marks show in the margin. */
export function cutLines(grid: Grid, card: { widthMm: number; heightMm: number }): { vertical: number[]; horizontal: number[] } {
  const vertical: number[] = [];
  const horizontal: number[] = [];
  for (let c = 0; c <= grid.cols; c += 1) vertical.push(grid.offsetX + c * card.widthMm);
  for (let r = 0; r <= grid.rows; r += 1) horizontal.push(grid.offsetY + r * card.heightMm);
  return { vertical, horizontal };
}
