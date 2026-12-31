import type { DesignFacts, Palette, Slot } from "../api/eventDesignAi";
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
export type Placed = Slot & { text: string; box: Box; /** 어떤 색으로도 읽히지 않아 글자 뒤를 살짝 눌러 준다. */ calm: boolean };
export type Laid = { placed: Placed[]; notes: string[] };

/** 글자의 뜻은 늘 앱에 있는 값이다. AI는 자리만 정한다. */
export function wordsOf(slot: Slot, facts: DesignFacts, verse: string): string {
  if (slot.slot === "title") return slot.text;
  return slot.slot === "verse" ? verse : facts[slot.slot];
}

const round = Math.round;

/**
 * AI가 정한 자리에 실제 글을 놓고 진짜 글꼴로 재어 맞춘다: 넘치면 줄이고, 가장자리에서 떼고, 읽히지 않으면 이 디자인의 다른 색으로
 * 바꾼다. 앱이 스스로 못 고치는 것(겹침, 빠진 글, 많이 줄어든 제목)은 `notes`에 적어 AI가 다시 놓게 한다. 운영자가 직접 고친 것(`own`)은
 * 고른 색을 그대로 둔다.
 */
export function layOut(shape: Shape, slots: Slot[], facts: DesignFacts, verse: string, palette: Palette, measure: Measure, ground: Ground, own = false): Laid {
  const { w, h, edge, least } = SHAPES[shape];
  const notes: string[] = [];
  const said = slots.map((slot) => ({ ...slot, text: wordsOf(slot, facts, verse) })).filter((slot) => slot.text);

  // 같은 크기로 쓴 제목 줄은 함께 줄어야 한 제목으로 보인다.
  const shrink = new Map<number, number>();
  const factor = (slot: Slot) => room(slot, w, h, edge, widthOf(slot, measure));
  for (const slot of said) if (slot.slot === "title") shrink.set(slot.size, Math.min(shrink.get(slot.size) ?? 1, factor(slot)));

  const placed = said.map((slot): Placed => {
    const k = slot.slot === "title" ? shrink.get(slot.size)! : factor(slot);
    if (k < 0.8) notes.push(`${name(slot)}이 자리를 넘어서 ${round(k * 100)}%로 줄었다. 폭이 ${round(widthOf(slot, measure))}이다.`);
    const size = Math.max(slot.slot === "title" ? least * 2 : least, slot.size * k);
    const fitted = inside({ ...slot, size }, w, h, edge, measure);
    return { ...fitted, ...ink(fitted, palette, ground, own) };
  });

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

/** 가로로 쓴 폭, 세로쓰기는 쌓은 길이. */
export function widthOf(slot: Slot, measure: Measure): number {
  const letters = [...slot.text];
  if (slot.vertical) return letters.reduce((sum, letter) => sum + stackStep(letter), 0) * slot.size;
  return (measure(slot.text, slot.font, slot.weight) / 100 + slot.tracking * Math.max(0, letters.length - 1)) * slot.size;
}

/** 세로쓰기에서 글자마다 내려가는 만큼(크기의 배수). */
export function stackStep(letter: string): number {
  return letter === " " ? 0.36 : /[.,!?·]/.test(letter) ? 0.5 : 1.02;
}

/** 자리 안에 들어가려면 몇 배로 줄여야 하는가. 옆으로 옮겨서 들어가면 줄이지 않는다. */
function room(slot: Slot, w: number, h: number, [left, top]: Edge, width: number): number {
  const turned = Math.abs(slot.rotate) > 45;
  const long = slot.vertical || turned ? h - top * 2 : w - left * 2;
  return Math.min(1, long / Math.max(1, width));
}

/** 화면 밖으로 나간 만큼 안으로 옮긴다. */
function inside<T extends Slot>(slot: T, w: number, h: number, [left, top]: Edge, measure: Measure): T & { box: Box } {
  const box = boxOf(slot, measure);
  const dx = box.x0 < left ? left - box.x0 : box.x1 > w - left ? w - left - box.x1 : 0;
  const dy = box.y0 < top ? top - box.y0 : box.y1 > h - top ? h - top - box.y1 : 0;
  return { ...slot, x: slot.x + dx, y: slot.y + dy, box: { x0: box.x0 + dx, x1: box.x1 + dx, y0: box.y0 + dy, y1: box.y1 + dy } };
}

/** 기울인 것까지 셈한 글자의 바깥 네모. */
export function boxOf(slot: Slot, measure: Measure): Box {
  const width = widthOf(slot, measure);
  const face = faceOf(slot.font);
  const { x, y, size } = slot;
  const start = slot.align === "left" ? 0 : slot.align === "right" ? -width : -width / 2;
  const own: Box = slot.vertical ? { x0: -size / 2, x1: size / 2, y0: 0, y1: width } : { x0: start, x1: start + width, y0: -size * face.up, y1: size * face.down };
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
