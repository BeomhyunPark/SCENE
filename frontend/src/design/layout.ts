import type { DesignFacts, Palette, Slot, SlotName } from "../api/eventDesignAi";
import { faceOf } from "./faces";
import { contrast, luminance, rgb } from "./color";

/**
 * 짧은 변이 1000인 모양들. 서버의 글자 자리(`DesignLetters`)와 같다. `edge`는 글자를 두지 않는 가장자리(가로, 세로)이고, 현수막은 끈과
 * 고리가 달리는 좌우 20cm, 위아래 10cm다(500×90cm 기준).
 */
export const SHAPES = {
  poster: { w: 1000, h: 1414, edge: [44, 44], least: 24 },
  card: { w: 2000, h: 1000, edge: [60, 60], least: 46 },
  tag: { w: 1590, h: 1000, edge: [56, 56], least: 60 },
  banner: { w: 5556, h: 1000, edge: [222, 111], least: 96 },
} as const;
export type Shape = keyof typeof SHAPES;
type Edge = readonly [number, number];

/** 100px 글자의 폭을 잰다. 화면에서는 캔버스, 시험에서는 어림값. */
export type Measure = (text: string, font: string, weight: number) => number;
/** 그림의 한 자리에서 어두운 곳과 밝은 곳의 휘도. */
export type Ground = (box: Box) => { dark: number; light: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Placed = Slot & { text: string; lines: string[]; box: Box; /** 어떤 색으로도 읽히지 않아 글자 뒤를 살짝 눌러 준다. */ calm: boolean };
type Fitted = Omit<Placed, "calm">;
export type Laid = { placed: Placed[]; notes: string[] };

/** 글자의 뜻은 늘 앱에 있는 값이다. AI는 자리만 정한다. */
export function wordsOf(slot: Slot, facts: DesignFacts, verse: string): string {
  if (slot.slot === "title") return slot.text;
  return slot.slot === "verse" ? verse : facts[slot.slot];
}

const round = Math.round;

/** 길이를 미리 알 수 없는 글. 폭을 넘으면 세 줄까지 나눈다. */
const LONG: ReadonlySet<SlotName> = new Set(["event", "place", "church", "verse"]);
const LINES_MAX = 3;
/** 이보다 작게 줄여야 들어가면 줄을 나눈다. */
const SHRINK_MIN = 0.8;
/** 줄 사이(크기의 배수). */
export const LEADING = 1.32;

/**
 * AI가 정한 자리에 실제 글을 놓고 진짜 글꼴로 재어 맞춘다: 넘치면 줄이거나 줄을 나누고, 가장자리에서 떼고, 읽히지 않으면 이 디자인의
 * 다른 색으로 바꾼다. 앱이 스스로 못 고치는 것(겹침, 빠진 글, 많이 줄어든 제목)은 `notes`에 적어 AI가 다시 놓게 한다. 운영자가 직접 고친
 * 것(`own`)은 고른 색과 자리를 그대로 둔다.
 */
export function layOut(shape: Shape, slots: Slot[], facts: DesignFacts, verse: string, palette: Palette, measure: Measure, ground: Ground, own = false): Laid {
  const { w, h, edge, least } = SHAPES[shape];
  const notes: string[] = [];
  // 제목만 여러 줄이 올 수 있다. 나머지는 같은 글이 두 번 찍히지 않게 첫 자리만 쓴다.
  const said = slots.filter((slot, i) => slot.slot === "title" || slots.findIndex((one) => one.slot === slot.slot) === i).map((slot) => ({ ...slot, text: wordsOf(slot, facts, verse) })).filter((slot) => slot.text);

  // 같은 크기로 쓴 제목 줄은 함께 줄어야 한 제목으로 보인다.
  const titles = new Map<number, number>();
  for (const slot of said) if (slot.slot === "title") titles.set(slot.size, Math.min(titles.get(slot.size) ?? Infinity, room(slot, w, h, edge) / widthOf(slot, measure)));

  const fitted = said.map((slot): Fitted => {
    const title = slot.slot === "title";
    const { lines, fit } = title ? { lines: [slot.text], fit: titles.get(slot.size)! } : linesOf(slot, roomAt(slot, w, h, edge), least, measure);
    if (fit < SHRINK_MIN) notes.push(`${name(slot)}이 자리를 넘어서 ${round(fit * 100)}%로 줄었다. 폭이 ${round(widthOf(slot, measure))}이다.`);
    // 작은 글자는 읽을 수 있는 크기까지 키우되, 그래서 넘치지는 않게 한다.
    const size = Math.min(Math.max(title ? least * 2 : least, slot.size * Math.min(1, fit)), slot.size * fit);
    return inside({ ...slot, size, lines }, w, h, edge, measure);
  });
  const placed = (own ? fitted : settled(fitted, h - edge[1])).map((one): Placed => ({ ...one, ...ink(one, palette, ground, own) }));

  for (const [i, a] of placed.entries()) {
    if (a.calm) {
      const under = ground(a.box);
      notes.push(`${name(a)}이 그림에 묻혀 잘 안 읽힌다. x ${span(a.box, "x")}, y ${span(a.box, "y")} 자리의 그림은 ${under.light > 0.4 ? "밝은 곳과 어두운 곳이 섞여" : "글자색과 밝기가 비슷해"} 있다.`);
    }
    for (const b of placed.slice(i + 1)) {
      if (a.slot === "title" && b.slot === "title" ? overlap(a.box, b.box) > 0.3 : overlap(a.box, b.box) > 0.04)
        notes.push(`${name(a)}(x ${span(a.box, "x")}, y ${span(a.box, "y")})과 ${name(b)}(x ${span(b.box, "x")}, y ${span(b.box, "y")})이 겹친다.`);
    }
  }
  const need: Slot["slot"][] = shape === "tag" ? ["title"] : ["title", "dates", "event", "place"];
  for (const slot of need) {
    if (slot !== "title" && !facts[slot as "dates" | "event" | "place"]) continue;
    if (!placed.some((one) => one.slot === slot)) notes.push(`${slot}이 빠졌다.`);
  }
  return { placed, notes: [...new Set(notes)].slice(0, 10).map((note) => note.slice(0, 160)) };
}

const name = (slot: Slot) => (slot.slot === "title" ? `title "${slot.text}"` : slot.slot);
const span = (box: Box, axis: "x" | "y") => `${round(axis === "x" ? box.x0 : box.y0)}~${round(axis === "x" ? box.x1 : box.y1)}`;

/** 가로로 쓴 폭, 세로쓰기는 쌓은 길이. 여러 줄이면 가장 긴 줄. */
export function widthOf(slot: Slot & { lines?: string[] }, measure: Measure): number {
  if (slot.vertical) return [...slot.text].reduce((sum, letter) => sum + stackStep(letter), 0) * slot.size;
  return Math.max(...(slot.lines ?? [slot.text]).map((line) => (measure(line, slot.font, slot.weight) / 100 + slot.tracking * Math.max(0, [...line].length - 1)) * slot.size));
}

/** 자리에 들어갈 줄들과, 그때 자리가 글의 몇 배인지(1보다 작으면 줄여야 한다). 되도록 적은 줄로 쓴다. */
function linesOf(slot: Slot, long: number, least: number, measure: Measure): { lines: string[]; fit: number } {
  const fitOf = (lines: string[]) => long / Math.max(1, widthOf({ ...slot, lines }, measure));
  const good = (fit: number) => fit >= 1 || (fit >= SHRINK_MIN && slot.size * fit >= least);
  let best = { lines: [slot.text], fit: fitOf([slot.text]) };
  if (good(best.fit) || !splits(slot)) return best;
  // 말씀의 "(요 13:34)"는 나누지 않는다.
  const words = slot.text.match(/(?:\([^)]{1,20}\)|[^\s(])+|\S+/g) ?? [slot.text];
  const wide = words.map((word) => measure(word, slot.font, slot.weight));
  const space = measure(" ", slot.font, slot.weight);
  for (let count = 2; count <= Math.min(LINES_MAX, words.length) && !good(best.fit); count++) {
    const lines = evenly(wide, space, count).map(([from, to]) => words.slice(from, to).join(" "));
    best = { lines, fit: fitOf(lines) };
  }
  return best;
}

/** 이 모양에 놓으면 몇 줄이 되는가. */
export function linesIn(shape: Shape, slot: Slot, measure: Measure): string[] {
  const { w, h, edge, least } = SHAPES[shape];
  return linesOf(slot, roomAt(slot, w, h, edge), least, measure).lines;
}

/** 낱말들을 `count`줄로 나눌 때 가장 긴 줄이 가장 짧은 자리. */
function evenly(wide: number[], space: number, count: number, from = 0): [number, number][] {
  if (count === 1) return [[from, wide.length]];
  const length = (a: number, b: number) => wide.slice(a, b).reduce((sum, one) => sum + one + space, -space);
  let best: { longest: number; lines: [number, number][] } | null = null;
  for (let to = from + 1; to <= wide.length - count + 1; to++) {
    const lines: [number, number][] = [[from, to], ...evenly(wide, space, count - 1, to)];
    const longest = Math.max(...lines.map(([a, b]) => length(a, b)));
    if (!best || longest < best.longest) best = { longest, lines };
  }
  return best!.lines;
}

/** 여러 줄이 된 글이 아랫글을 덮으면 아랫글을 내리고, 바닥을 넘으면 그 묶음을 함께 올린다. */
function settled(fitted: Fitted[], bottom: number): Fitted[] {
  const small = fitted.filter((one) => one.slot !== "title" && !one.vertical && Math.abs(one.rotate) <= 45).sort((a, b) => a.box.y0 - b.box.y0);
  const down = new Map<Fitted, number>();
  small.forEach((above, i) => {
    if (above.lines.length > 1 && !down.has(above)) down.set(above, 0);
    if (!down.has(above)) return;
    const floor = above.box.y1 + down.get(above)!;
    for (const below of small.slice(i + 1)) {
      if (below.box.x0 >= above.box.x1 || below.box.x1 <= above.box.x0) continue;
      const over = floor - below.box.y0;
      if (over > (down.get(below) ?? 0)) down.set(below, over + below.size * 0.25);
    }
  });
  if (down.size === 0) return fitted;
  const up = Math.max(0, ...[...down].map(([one, dy]) => one.box.y1 + dy - bottom));
  return fitted.map((one) => {
    const dy = down.has(one) ? down.get(one)! - up : 0;
    return dy ? { ...one, y: one.y + dy, box: { ...one.box, y0: one.box.y0 + dy, y1: one.box.y1 + dy } } : one;
  });
}

/** 세로쓰기에서 글자마다 내려가는 만큼(크기의 배수). */
export function stackStep(letter: string): number {
  return letter === " " ? 0.36 : /[.,!?·]/.test(letter) ? 0.5 : 1.02;
}

/** 글 한 줄이 쓸 수 있는 길이. */
function room(slot: Slot, w: number, h: number, [left, top]: Edge): number {
  return slot.vertical || Math.abs(slot.rotate) > 45 ? h - top * 2 : w - left * 2;
}

/** 나눌 수 있는 글은 놓인 자리에서 가장자리까지만 쓴다. 옆으로 밀면 곁의 제목을 덮는다. */
function roomAt(slot: Slot, w: number, h: number, edge: Edge): number {
  const whole = room(slot, w, h, edge);
  if (!splits(slot)) return whole;
  const [left, right] = [slot.x - edge[0], w - edge[0] - slot.x];
  const here = slot.align === "left" ? right : slot.align === "right" ? left : Math.min(left, right) * 2;
  return Math.min(whole, Math.max(here, whole * 0.35));
}
const splits = (slot: Slot) => LONG.has(slot.slot) && !slot.vertical && Math.abs(slot.rotate) <= 45;

/** 화면 밖으로 나간 만큼 안으로 옮긴다. */
function inside<T extends Slot & { lines: string[] }>(slot: T, w: number, h: number, [left, top]: Edge, measure: Measure): T & { box: Box } {
  const box = boxOf(slot, measure);
  const dx = box.x0 < left ? left - box.x0 : box.x1 > w - left ? w - left - box.x1 : 0;
  const dy = box.y0 < top ? top - box.y0 : box.y1 > h - top ? h - top - box.y1 : 0;
  return { ...slot, x: slot.x + dx, y: slot.y + dy, box: { x0: box.x0 + dx, x1: box.x1 + dx, y0: box.y0 + dy, y1: box.y1 + dy } };
}

/** 기울인 것까지 셈한 글자의 바깥 네모. */
export function boxOf(slot: Slot & { lines?: string[] }, measure: Measure): Box {
  const width = widthOf(slot, measure);
  const face = faceOf(slot.font);
  const { x, y, size } = slot;
  const start = slot.align === "left" ? 0 : slot.align === "right" ? -width : -width / 2;
  const own: Box = slot.vertical ? { x0: -size / 2, x1: size / 2, y0: 0, y1: width } : { x0: start, x1: start + width, y0: -size * face.up, y1: size * (face.down + LEADING * ((slot.lines?.length ?? 1) - 1)) };
  const turn = (slot.rotate * Math.PI) / 180;
  const corners = [own.x0, own.x1].flatMap((px) => [own.y0, own.y1].map((py) => [px * Math.cos(turn) - py * Math.sin(turn), px * Math.sin(turn) + py * Math.cos(turn)]));
  const [xs, ys] = [corners.map(([px]) => px), corners.map(([, py]) => py)];
  return { x0: x + Math.min(...xs), x1: x + Math.max(...xs), y0: y + Math.min(...ys), y1: y + Math.max(...ys) };
}

/** 작은 쪽 넓이에서 겹친 몫. */
export function overlap(a: Box, b: Box): number {
  const wide = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const tall = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (wide <= 0 || tall <= 0) return 0;
  const area = (box: Box) => (box.x1 - box.x0) * (box.y1 - box.y0);
  return (wide * tall) / Math.max(1, Math.min(area(a), area(b)));
}

/** 제목은 커서 옅어도 읽히고, 작은 글자는 대비가 더 필요하다. */
const ENOUGH = { title: 2, small: 3 } as const;

/** 고른 색이 그림 위에서 읽히면 그대로, 아니면 이 디자인의 다른 색으로. */
function ink(slot: Slot & { box: Box }, palette: Palette, ground: Ground, own: boolean): { color: string; calm: boolean } {
  const under = ground(slot.box);
  const enough = slot.slot === "title" ? ENOUGH.title : ENOUGH.small;
  const score = (color: string) => {
    const own = luminance(rgb(color));
    return Math.min(contrast(own, under.dark), contrast(own, under.light));
  };
  if (own || score(slot.color) >= enough) return { color: slot.color, calm: score(slot.color) < enough * 0.8 };
  const best = [palette.onArt, palette.ink, palette.paper, "#ffffff", "#111111"].map((color) => ({ color, score: score(color) })).sort((a, b) => b.score - a.score)[0];
  return best.score > score(slot.color) * 1.15 ? { color: best.color, calm: best.score < enough * 0.8 } : { color: slot.color, calm: score(slot.color) < enough * 0.8 };
}
