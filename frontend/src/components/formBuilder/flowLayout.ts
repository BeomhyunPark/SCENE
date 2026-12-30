import type { FlowCard, FlowLane, FlowPart } from "./formFlow";
import type { FormField } from "../../api/forms";

export const ROW = 42;
/** From a card's top to its first question. */
export const HEAD = 44;
export const FOLDED = 48;
export const NODE = 52;
const FOOT = 4;
const STEM = 28;
const LANE_GAP = 16;

export type CardBox = { card: FlowCard; ends: boolean; folded: boolean; x: number; y: number; h: number };
export type NodeBox = { question: FormField; lane: string | null; x: number; y: number };
/** A line, and the answer whose way it is part of. */
export type FlowLine = { d: string; lane: string | null };
export type FlowLayout = { width: number; height: number; column: number; cards: CardBox[]; nodes: NodeBox[]; lines: FlowLine[] };

type Point = { x: number; y: number; lane: string };

/** Columns side by side, the widest way through. */
function columns(parts: FlowPart[]): number {
  return parts.reduce((sum, part) => sum + 1 + (part.split ? Math.max(...part.split.lanes.map((lane) => columns(lane.parts))) : 0), 0);
}

/** As wide as the page allows. A chart that cannot fit scrolls, with room to read its questions. */
function fit(count: number, available: number): { column: number; gap: number; pad: number } {
  for (const [gap, pad, least] of [
    [88, 40, 232],
    [64, 32, 232],
    [40, 24, 200],
    [32, 16, 190],
  ]) {
    const column = Math.floor((available - 2 * pad - (count - 1) * gap) / count);
    if (column >= least) return { column: Math.min(column, 264), gap, pad };
  }
  return { column: 232, gap: 40, pad: 24 };
}

export function layoutFlow(parts: FlowPart[], available: number, folded: ReadonlySet<string>, canAdd: boolean): FlowLayout {
  const count = columns(parts);
  const { column, gap, pad } = fit(count, available);
  const cards: CardBox[] = [];
  const nodes: NodeBox[] = [];
  const lines: FlowLine[] = [];

  const isFolded = (card: FlowCard) => folded.has(card.key) && card.rows.length + card.pins.length > 0;
  const cardHeight = (card: FlowCard) => (isFolded(card) ? FOLDED : HEAD + (card.rows.length + card.pins.length + (canAdd ? 1 : 0)) * ROW + FOOT);
  const stackHeight = (part: FlowPart) => cardHeight(part.card) + (part.split ? STEM + NODE : 0);
  const lanesHeight = (lanes: FlowLane[]) => lanes.reduce((sum, lane) => sum + height(lane.parts), 0) + LANE_GAP * (lanes.length - 1);
  const height = (list: FlowPart[]): number => Math.max(...list.map((part) => Math.max(stackHeight(part), part.split ? lanesHeight(part.split.lanes) : 0)));

  /** Draws `list` around the height `middle` and returns the ends its ways leave from. */
  function draw(list: FlowPart[], x: number, middle: number, enter: Point[], lane: FlowLane | null): Point[] {
    let from = enter;
    let left = x;
    for (const part of list) {
      const own = cardHeight(part.card);
      const top = middle - stackHeight(part) / 2;
      cards.push({ card: part.card, ends: lane?.ends ?? false, folded: isFolded(part.card), x: left, y: top, h: own });
      const entry = top + own / 2;
      // Into an answer the way turns right after its question; back together it turns right before the next card.
      for (const point of from) lines.push({ d: elbow(point.x, point.y, left, entry, left - gap / 2), lane: point.lane });
      if (from.length > 0) lines.push({ d: tip(left, entry), lane: from.length === 1 ? from[0].lane : null });
      if (!part.split) {
        from = [{ x: left + column, y: entry, lane: lane?.key ?? "" }];
        left += column + gap;
        continue;
      }
      const nodeTop = top + own + STEM;
      const center = left + column / 2;
      lines.push({ d: `M${center} ${top + own}V${nodeTop - 1}M${center - 5} ${nodeTop - 6}L${center} ${nodeTop - 1}L${center + 5} ${nodeTop - 6}`, lane: null });
      nodes.push({ question: part.split.question, lane: part.card.lane, x: left, y: nodeTop });
      const start = { x: left + column, y: nodeTop + NODE / 2 };
      let laneTop = middle - lanesHeight(part.split.lanes) / 2;
      const out: Point[] = [];
      for (const next of part.split.lanes) {
        const size = height(next.parts);
        out.push(...draw(next.parts, left + column + gap, laneTop + size / 2, [{ ...start, lane: next.key }], next));
        laneTop += size + LANE_GAP;
      }
      from = out;
      left += (1 + Math.max(...part.split.lanes.map((next) => columns(next.parts)))) * (column + gap);
    }
    return lane?.ends ? [] : from;
  }

  const inner = height(parts);
  draw(parts, pad, pad + inner / 2, [], null);
  return { width: 2 * pad + count * column + (count - 1) * gap, height: inner + 2 * pad, column, cards, nodes, lines };
}

/** Across, a rounded turn at `turn`, up or down, and across again. */
function elbow(x1: number, y1: number, x2: number, y2: number, turn: number): string {
  const drop = y2 - y1;
  if (Math.abs(drop) < 1) return `M${x1} ${y1}H${x2}`;
  if (Math.abs(drop) < 24) return `M${x1} ${y1}H${turn - 12}C${turn} ${y1} ${turn} ${y2} ${turn + 12} ${y2}H${x2}`;
  const round = 12 * Math.sign(drop);
  return `M${x1} ${y1}H${turn - 12}Q${turn} ${y1} ${turn} ${y1 + round}V${y2 - round}Q${turn} ${y2} ${turn + 12} ${y2}H${x2}`;
}

function tip(x: number, y: number): string {
  return `M${x - 6} ${y - 5}L${x - 1} ${y}L${x - 6} ${y + 5}`;
}
