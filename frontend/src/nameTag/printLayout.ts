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

export type Segment = { x1: number; y1: number; x2: number; y2: number };

/** How far a crop mark stays off the cards, and its longest length (mm). */
export const MARK_GAP = 1.5;
export const MARK_MAX = 6;
/** A margin narrower than this gets no crop marks: the cards fill the sheet there. */
const MARK_MIN_ROOM = 3;

/**
 * The cut guides of a front page (2026-12-10): a faint line along every card edge, inside the block of cards only,
 * and crop marks in the paper margin around it, in line with each cut. A side where the cards reach the paper's
 * edge (A6 2 × 2 fills A4) gets no marks, only the lines.
 */
export function cutGuides(grid: Grid, card: { widthMm: number; heightMm: number }): { lines: Segment[]; marks: Segment[] } {
  const left = grid.offsetX;
  const top = grid.offsetY;
  const right = left + grid.cols * card.widthMm;
  const bottom = top + grid.rows * card.heightMm;
  const xs = Array.from({ length: grid.cols + 1 }, (_, c) => round2(left + c * card.widthMm));
  const ys = Array.from({ length: grid.rows + 1 }, (_, r) => round2(top + r * card.heightMm));
  const lines: Segment[] = [
    ...xs.map((x) => ({ x1: x, y1: top, x2: x, y2: bottom })),
    ...ys.map((y) => ({ x1: left, y1: y, x2: right, y2: y })),
  ];
  const marks: Segment[] = [];
  // Room between the cards and the paper edge, above/below (for vertical cuts) and beside (for horizontal cuts).
  const roomY = top;
  const roomX = left;
  if (roomY >= MARK_MIN_ROOM) {
    const length = Math.min(MARK_MAX, roomY - MARK_GAP);
    for (const x of xs) {
      marks.push({ x1: x, y1: round2(top - MARK_GAP - length), x2: x, y2: round2(top - MARK_GAP) });
      marks.push({ x1: x, y1: round2(bottom + MARK_GAP), x2: x, y2: round2(bottom + MARK_GAP + length) });
    }
  }
  if (roomX >= MARK_MIN_ROOM) {
    const length = Math.min(MARK_MAX, roomX - MARK_GAP);
    for (const y of ys) {
      marks.push({ x1: round2(left - MARK_GAP - length), y1: y, x2: round2(left - MARK_GAP), y2: y });
      marks.push({ x1: round2(right + MARK_GAP), y1: y, x2: round2(right + MARK_GAP + length), y2: y });
    }
  }
  return { lines, marks };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
