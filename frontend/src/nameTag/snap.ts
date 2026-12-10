/**
 * 스냅 가이드 (#990): while a box moves or grows, its left·centre·right (and top·middle·bottom) edges snap to the
 * card's edges and centre and to the other elements' edges and centres within `threshold` mm. The guides that
 * matched are drawn as lines.
 */
export type Rect = { x: number; y: number; w: number; h: number };
export type Guides = { x: number[]; y: number[] };

export const SNAP_MM = 1.5;

function targets(card: { widthMm: number; heightMm: number }, others: readonly Rect[]): Guides {
  const x = [0, card.widthMm / 2, card.widthMm];
  const y = [0, card.heightMm / 2, card.heightMm];
  for (const o of others) {
    x.push(o.x, o.x + o.w / 2, o.x + o.w);
    y.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  return { x, y };
}

function nearest(points: readonly number[], candidates: readonly number[], threshold: number): { delta: number; at: number[] } | null {
  let best: { delta: number; at: number[] } | null = null;
  for (const p of points) {
    for (const c of candidates) {
      const delta = c - p;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta) - 1e-9) best = { delta, at: [c] };
      else if (Math.abs(delta - best.delta) < 1e-9 && !best.at.includes(c)) best.at.push(c);
    }
  }
  return best;
}

/** A moved box snapped as a whole. */
export function snapMove(rect: Rect, card: { widthMm: number; heightMm: number }, others: readonly Rect[], threshold = SNAP_MM): { rect: Rect; guides: Guides } {
  const t = targets(card, others);
  const sx = nearest([rect.x, rect.x + rect.w / 2, rect.x + rect.w], t.x, threshold);
  const sy = nearest([rect.y, rect.y + rect.h / 2, rect.y + rect.h], t.y, threshold);
  return {
    rect: { ...rect, x: rect.x + (sx?.delta ?? 0), y: rect.y + (sy?.delta ?? 0) },
    guides: { x: sx?.at ?? [], y: sy?.at ?? [] },
  };
}

/** A box resized from a corner: only the moving edges snap. */
export function snapResize(
  rect: Rect,
  edges: { left: boolean; top: boolean },
  card: { widthMm: number; heightMm: number },
  others: readonly Rect[],
  threshold = SNAP_MM,
): { rect: Rect; guides: Guides } {
  const t = targets(card, others);
  const xEdge = edges.left ? rect.x : rect.x + rect.w;
  const yEdge = edges.top ? rect.y : rect.y + rect.h;
  const sx = nearest([xEdge], t.x, threshold);
  const sy = nearest([yEdge], t.y, threshold);
  const out = { ...rect };
  if (sx) {
    if (edges.left) {
      out.x += sx.delta;
      out.w -= sx.delta;
    } else out.w += sx.delta;
  }
  if (sy) {
    if (edges.top) {
      out.y += sy.delta;
      out.h -= sy.delta;
    } else out.h += sy.delta;
  }
  return { rect: out, guides: { x: sx?.at ?? [], y: sy?.at ?? [] } };
}
