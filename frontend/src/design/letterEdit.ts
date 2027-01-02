import type { DesignFacts, Slot, SlotName } from "../api/eventDesignAi";
import { snapMove, type Guides } from "../nameTag/snap";
import { boxOf, linesIn, SHAPES, widthOf, type Box, type Measure, type Placed, type Shape } from "./layout";

/**
 * 글자를 손으로 옮기고 키우는 셈 (DEC-190). 제목은 여러 줄이어도 한 덩이로 움직여서 AI가 짜 둔 모양이 흐트러지지 않는다. 자리와 크기는
 * 모양마다 따로이고, 글꼴과 색은 같은 글이 놓인 모든 곳에서 함께 바뀐다.
 */
export type Sheets = { poster: Slot[]; card?: Slot[]; tag?: Slot[]; banner?: Slot[] };

export const WORDS: readonly SlotName[] = ["title", "event", "dates", "days", "place", "church", "verse"];
export const WORD_LABEL: Record<SlotName, string> = { title: "제목", event: "행사 이름", dates: "날짜", days: "요일", place: "장소", church: "교회", verse: "말씀" };

/** 저장하는 값만. 제목이 아닌 글은 늘 행사 정보를 따르므로 `text`에는 줄을 나눈 자리만 적는다. */
export const slotOf = ({ slot, text, lines, x, y, size, font, weight, color, align, tracking, rotate, vertical }: Placed): Slot => ({
  slot,
  text: slot === "title" ? text : lines.length > 1 ? lines.join("\n") : "",
  x: tidy(x),
  y: tidy(y),
  size: tidy(size),
  font,
  weight,
  color,
  align,
  tracking,
  rotate,
  vertical,
});
const tidy = (value: number) => Math.round(value * 10) / 10;

export function around(boxes: readonly Box[]): Box {
  return { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) };
}

/** 글마다 차지한 네모. */
export function boxesOf(placed: readonly Placed[]): Map<SlotName, Box> {
  const boxes = new Map<SlotName, Box[]>();
  for (const one of placed) boxes.set(one.slot, [...(boxes.get(one.slot) ?? []), one.box]);
  return new Map([...boxes].map(([word, own]) => [word, around(own)]));
}

export type Sides = { top: number; right: number; bottom: number; left: number };

/** 글 둘레로 더 잡아도 되는 만큼. 이웃한 글과는 사이의 절반까지라 작은 글이 붙어 있어도 누른 것이 잡힌다. */
export function slack(box: Box, others: readonly Box[]): Sides {
  const sides: Sides = { top: Infinity, right: Infinity, bottom: Infinity, left: Infinity };
  for (const other of others) {
    const gaps: [keyof Sides, number][] = [
      ["top", box.y0 - other.y1],
      ["right", other.x0 - box.x1],
      ["bottom", other.y0 - box.y1],
      ["left", box.x0 - other.x1],
    ];
    // 이웃과 가장 멀리 떨어진 쪽만 본다. 대각선에 있는 글은 한쪽에서만 막으면 된다.
    const [side, gap] = gaps.reduce((a, b) => (b[1] > a[1] ? b : a));
    sides[side] = Math.min(sides[side], Math.max(0, gap) / 2);
  }
  return sides;
}

const safeOf = (shape: Shape): Box => {
  const { w, h, edge } = SHAPES[shape];
  const [left, top] = edge;
  return { x0: left, y0: top, x1: w - left, y1: h - top };
};
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** 옮긴 만큼. 가운데·가장자리·다른 글에 붙고, 재단에 잘릴 자리로는 나가지 않는다. `reach` 0이면 붙지 않는다. */
export function moved(shape: Shape, box: Box, others: readonly Box[], dx: number, dy: number, reach: number): { dx: number; dy: number; guides: Guides } {
  const { w, h } = SHAPES[shape];
  const safe = safeOf(shape);
  const rect = (b: Box) => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });
  const from = rect(box);
  const { rect: to, guides } = snapMove({ ...from, x: from.x + dx, y: from.y + dy }, { widthMm: w, heightMm: h }, [safe, ...others].map(rect), reach);
  const [x, y] = [clamp(to.x, safe.x0, safe.x1 - from.w), clamp(to.y, safe.y0, safe.y1 - from.h)];
  return { dx: x - from.x, dy: y - from.y, guides: { x: x === to.x ? guides.x : [], y: y === to.y ? guides.y : [] } };
}

export const shift = (slots: readonly Slot[], word: SlotName, dx: number, dy: number): Slot[] => slots.map((slot) => (slot.slot === word ? { ...slot, x: slot.x + dx, y: slot.y + dy } : slot));

/** `anchor`를 붙잡고 `k`배. */
export const scale = (slots: readonly Slot[], word: SlotName, anchor: { x: number; y: number }, k: number): Slot[] =>
  slots.map((slot) => (slot.slot === word ? { ...slot, x: anchor.x + (slot.x - anchor.x) * k, y: anchor.y + (slot.y - anchor.y) * k, size: slot.size * k } : slot));

/** 모서리를 끌 때 갈 수 있는 배수: 읽을 수 있는 크기부터, 반대쪽 모서리를 붙잡은 채 자리 안에 드는 데까지. */
export function reachOf(shape: Shape, slots: readonly Slot[], word: SlotName, box: Box, anchor: { x: number; y: number }): { min: number; max: number } {
  const safe = safeOf(shape);
  const own = slots.filter((slot) => slot.slot === word);
  const smallest = Math.min(...own.map((slot) => slot.size));
  const least = SHAPES[shape].least * (word === "title" ? 2 : 1);
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  const wide = (anchor.x <= box.x0 ? safe.x1 - anchor.x : anchor.x >= box.x1 ? anchor.x - safe.x0 : safe.x1 - safe.x0) / w;
  const tall = (anchor.y <= box.y0 ? safe.y1 - anchor.y : anchor.y >= box.y1 ? anchor.y - safe.y0 : safe.y1 - safe.y0) / h;
  const min = Math.min(1, least / smallest);
  return { min, max: Math.max(min, Math.min(wide, tall)) };
}

/** 크기 막대로 키울 때는 글을 맞춘 쪽(왼쪽·가운데·오른쪽)을 붙잡고, 넘치는 만큼 안으로 옮긴다. */
export function resized(shape: Shape, slots: readonly Slot[], word: SlotName, box: Box, k: number): Slot[] {
  const align = slots.find((slot) => slot.slot === word)?.align ?? "center";
  const anchor = { x: align === "left" ? box.x0 : align === "right" ? box.x1 : (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  const grown: Box = { x0: anchor.x + (box.x0 - anchor.x) * k, x1: anchor.x + (box.x1 - anchor.x) * k, y0: anchor.y + (box.y0 - anchor.y) * k, y1: anchor.y + (box.y1 - anchor.y) * k };
  const { dx, dy } = moved(shape, grown, [], 0, 0, 0);
  return shift(scale(slots, word, anchor, k), word, dx, dy);
}

/** 글꼴과 색은 같은 글이 놓인 모든 곳에서 함께 바뀐다. 글꼴이 바뀌면 폭도 달라지므로 전과 같은 폭으로 맞춘다. */
export function restyle(sheets: Sheets, word: SlotName, patch: { font?: string; color?: string }, facts: DesignFacts, verse: string, measure: Measure): Sheets {
  const said = (slot: Slot) => (slot.slot === "title" ? slot.text : slot.slot === "verse" ? verse : facts[slot.slot]);
  const each = (slots: Slot[] | undefined) => {
    if (!slots) return undefined;
    const own = slots.filter((slot) => slot.slot === word).map((slot) => ({ ...slot, text: said(slot) }));
    const wide = (list: Slot[]) => Math.max(1, ...list.map((slot) => widthOf(slot, measure)));
    const k = patch.font ? clamp(wide(own) / wide(own.map((slot) => ({ ...slot, font: patch.font! }))), 0.6, 1.6) : 1;
    return slots.map((slot) => (slot.slot === word ? { ...slot, ...patch, size: slot.size * k } : slot));
  };
  return { poster: each(sheets.poster)!, card: each(sheets.card), tag: each(sheets.tag), banner: each(sheets.banner) };
}

/** 처음에 없던 글을 넣을 자리: 가장 작은 글(없으면 제목)과 같은 모양으로, 다른 글과 겹치지 않는 첫 줄. */
export function added(shape: Shape, slots: readonly Slot[], word: SlotName, text: string, placed: readonly Placed[], measure: Measure): Slot[] {
  const like = placed.filter((one) => one.slot !== "title").sort((a, b) => a.size - b.size)[0] ?? placed[0];
  const safe = safeOf(shape);
  const { least } = SHAPES[shape];
  const size = like.slot === "title" ? Math.max(least, like.size * 0.25) : like.size;
  const base: Slot = { ...slotOf(like), slot: word, text: "", size, rotate: 0, vertical: false, tracking: 0, align: "center", x: (safe.x0 + safe.x1) / 2, y: 0 };
  const taken = placed.map((one) => one.box);
  const lines = linesIn(shape, { ...base, text }, measure);
  let y = safe.y1 - size * 0.1;
  for (let line = y; line > safe.y0 + size; line -= size / 2) {
    const box = boxOf({ ...base, text, lines, y: line }, measure);
    if (box.y1 > safe.y1) continue;
    if (!taken.some((other) => other.x0 < box.x1 && other.x1 > box.x0 && other.y0 < box.y1 && other.y1 > box.y0)) {
      y = line;
      break;
    }
  }
  return [...slots, { ...base, y }];
}
