import type { DesignFacts, Palette, Slot, SlotName } from "../api/eventDesignAi";
import { contrast, luminance, rgb } from "./color";
import { faceOf } from "./faces";
import { breakLines, broken, writtenLines } from "./lines";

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
/** 글이 정해진 자리. `written`은 자리에 적혀 있던 줄바꿈. */
type Said = Slot & { written: string[] | null };
export type Laid = { placed: Placed[]; notes: string[] };

/** 글자의 뜻은 늘 앱에 있는 값이다. AI는 자리만 정한다. */
export function wordsOf(slot: Slot, facts: DesignFacts, verse: string): string {
  if (slot.slot === "title") return slot.text;
  return slot.slot === "verse" ? verse : facts[slot.slot];
}

const round = Math.round;

/** 길이를 미리 알 수 없는 글. 길면 줄을 나눈다. */
const LONG: ReadonlySet<SlotName> = new Set(["event", "place", "church", "verse"]);
/** 한 줄의 길이(크기의 배수). 이보다 길면 포스터의 글이 아니라 문단으로 보이고, 위아래가 좁을 때만 조금 더 길게 쓴다. */
const LINE_MAX = [18, 25] as const;
/** 줄 사이(크기의 배수). */
export const LEADING = 1.3;
/** 이보다 작게 줄어든 글은 AI에게 알린다. */
const SHRINK_MIN = 0.8;
/** 행사 이름과 함께 놓인 장소·교회의 크기(행사 이름의 배수)와 굵기. */
const QUIET = { size: 0.88, weight: 400 };
/** 자리가 모자랄 때 작은 글을 줄여 보는 배수. */
const SHRINKS = [1, 0.92, 0.85, 0.75, 0.65, 0.55];
/** 이만큼까지는 겹친 것으로 보지 않는다(작은 쪽 넓이의 몫). */
const TOUCH = 0.04;
/** 제목이나 다른 묶음과 위아래로 비워 두는 만큼(크기의 배수). */
const CLEAR = 0.3;

/**
 * AI가 정한 자리에 실제 글을 놓고 진짜 글꼴로 재어 맞춘다: 제목은 넘치면 줄이고, 작은 글은 줄을 나눠 한 묶음으로 쌓고, 읽히지 않으면 이
 * 디자인의 다른 색으로 바꾼다. 앱이 스스로 못 고치는 것(겹침, 빠진 글, 많이 줄어든 제목)은 `notes`에 적어 AI가 다시 놓게 한다. 운영자가
 * 직접 고친 것(`own`)은 고른 색과 자리를 그대로 둔다.
 */
export function layOut(shape: Shape, slots: Slot[], facts: DesignFacts, verse: string, palette: Palette, measure: Measure, ground: Ground, own = false): Laid {
  const { w, h, edge, least } = SHAPES[shape];
  const notes: string[] = [];
  // 제목만 여러 줄이 올 수 있다. 나머지는 같은 글이 두 번 찍히지 않게 첫 자리만 쓴다.
  const said = slots.filter((slot, i) => slot.slot === "title" || slots.findIndex((one) => one.slot === slot.slot) === i).flatMap((slot): Said[] => {
    const text = wordsOf(slot, facts, verse);
    return text ? [{ ...slot, text, written: slot.slot === "title" ? null : writtenLines(slot.text, text) }] : [];
  });

  // 같은 크기로 쓴 제목 줄은 함께 줄어야 한 제목으로 보인다.
  const titles = new Map<number, number>();
  for (const slot of said) if (slot.slot === "title") titles.set(slot.size, Math.min(titles.get(slot.size) ?? Infinity, room(slot, w, h, edge) / widthOf(slot, measure)));

  const fit = (slot: Said, lines: string[], k: number): Fitted => {
    if (k < SHRINK_MIN) notes.push(`${name(slot)}이 자리를 넘어서 ${round(k * 100)}%로 줄었다. 폭이 ${round(widthOf(slot, measure))}이다.`);
    // 작은 글자는 읽을 수 있는 크기까지 키우되, 그래서 넘치지는 않게 한다.
    const floor = own ? 0 : slot.slot === "title" ? least * 2 : least;
    const size = Math.min(Math.max(floor, slot.size * Math.min(1, k)), slot.size * k);
    return inside({ ...slot, size, lines }, w, h, edge, measure);
  };
  const alone = (slot: Said): Fitted => {
    if (slot.slot === "title") return fit(slot, [slot.text], titles.get(slot.size)!);
    const long = roomAt(slot, w, h, edge);
    const lines = slot.written ?? (splits(slot) ? breakLines(slot.text, Math.min(long, slot.size * LINE_MAX[0]), wideOf(slot, measure)) : [slot.text]);
    return fit(slot, lines, long / Math.max(1, widthOf({ ...slot, lines }, measure)));
  };
  // 사람이나 물건처럼 밝고 어두운 것이 섞인 그림을 덮는 만큼.
  const under = (one: Fitted) => groundUnder(one, ground, measure);
  const noise = (one: Fitted) => {
    const { dark, light } = under(one);
    return Math.log(contrast(light, dark)) * 0.25;
  };
  const fitted = own ? said.map(alone) : stacked(said, alone, noise, { w, h, edge, least }, measure);
  for (const [i, one] of fitted.entries()) {
    const k = one.size / said[i].size;
    if (!own && one.slot !== "title" && k < SHRINK_MIN * QUIET.size) notes.push(`${name(one)}이 놓일 자리가 좁아 ${round(k * 100)}%로 줄었다. 한 줄로 쓰면 폭이 ${round(widthOf({ ...said[i], lines: undefined }, measure))}이다.`);
  }
  const placed = fitted.map((one): Placed => ({ ...one, ...ink(one, palette, under(one), own) }));

  for (const [i, a] of placed.entries()) {
    if (a.calm) {
      const { light } = under(a);
      notes.push(`${name(a)}이 그림에 묻혀 잘 안 읽힌다. x ${span(a.box, "x")}, y ${span(a.box, "y")} 자리의 그림은 ${light > 0.4 ? "밝은 곳과 어두운 곳이 섞여" : "글자색과 밝기가 비슷해"} 있다.`);
    }
    for (const b of placed.slice(i + 1)) {
      if (a.slot === "title" && b.slot === "title" ? overlap(a.box, b.box) > 0.3 : overlap(a.box, b.box) > TOUCH)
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

const wideOf = (slot: Slot, measure: Measure) => (text: string) => widthOf({ ...slot, lines: [text] }, measure);

/** 이 모양에 놓으면 몇 줄이 되는가. */
export function linesIn(shape: Shape, slot: Slot, measure: Measure): string[] {
  const { w, h, edge } = SHAPES[shape];
  return breakLines(slot.text, Math.min(roomAt(slot, w, h, edge), slot.size * LINE_MAX[0]), wideOf(slot, measure));
}

const linesGiven = (slot: Said) => slot.written ?? [slot.text];

/** 바로 위아래에 같은 쪽으로 맞춰 놓인 작은 글들. */
function columnsOf(small: Said[], measure: Measure): { slot: Said; box: Box }[][] {
  const line = (slot: Said) => ({ slot, box: boxOf({ ...slot, lines: linesGiven(slot) }, measure) });
  const columns: { slot: Said; box: Box }[][] = [];
  for (const one of small.map(line).sort((a, b) => a.box.y0 - b.box.y0)) {
    const own = columns.find((column) => {
      const last = column.at(-1)!;
      const [near, far] = [Math.min(one.slot.size, last.slot.size), Math.max(one.slot.size, last.slot.size)];
      return last.slot.align === one.slot.align && Math.abs(last.slot.x - one.slot.x) <= Math.max(16, near * 0.3) && one.box.y0 - last.box.y1 <= near * 2.2 && one.box.y0 > last.box.y0 && far < near * 6;
    });
    if (own) own.push(one);
    else columns.push([one]);
  }
  return columns;
}

/**
 * 작은 글을 묶음으로 쌓는다. 행사 이름은 굵게, 장소와 교회는 가늘고 조금 작게 두어 목록이 아니라 한 덩이로 읽히게 한다. 줄이 늘면 여러
 * 크기와 줄 길이로 쌓아 보고, 제목을 건드리지 않고 덜 움직이고 잘 읽히는 것을 고른다.
 */
function stacked(said: Said[], alone: (slot: Said) => Fitted, noise: (slot: Fitted) => number, { w, h, edge, least }: { w: number; h: number; edge: Edge; least: number }, ruler: Measure): Fitted[] {
  const widths = new Map<string, number>();
  const measure: Measure = (text, font, weight) => {
    const key = `${font} ${weight} ${text}`;
    if (!widths.has(key)) widths.set(key, ruler(text, font, weight));
    return widths.get(key)!;
  };
  const small = said.filter((slot) => slot.slot !== "title" && !slot.vertical && slot.rotate === 0);
  const done = new Map<Said, Fitted>(said.filter((slot) => !small.includes(slot)).map((slot) => [slot, alone(slot)]));
  const [ceiling, bottom] = [edge[1], h - edge[1]];
  // 날짜만 있는 묶음은 길이가 정해져 있어 AI가 둔 자리 그대로다.
  const all = columnsOf(small, measure);
  const columns = all.filter((column) => column.some(({ slot }) => splits(slot)));
  for (const column of all) if (!columns.includes(column)) for (const { slot } of column) done.set(slot, alone(slot));
  for (const [n, column] of columns.entries()) {
    const others = [...done.values()].map((one) => one.box);
    // 아직 놓지 않은 묶음도 맞춘 쪽 끝은 그 자리다.
    const beside = [...others, ...columns.slice(n + 1).flat().map(({ slot, box }) => (slot.align === "left" ? { ...box, x1: box.x0 + slot.size } : slot.align === "right" ? { ...box, x0: box.x1 - slot.size } : box))];
    const [top, floor] = [column[0].box.y0, column.at(-1)!.box.y1];
    // 옆 글과 첫 줄을 맞춰 나란히 놓은 칸은 줄이 늘어도 첫 줄을 지킨다.
    const level = all.some((other) => other !== column && Math.abs(other[0].box.y1 - column[0].box.y1) < column[0].slot.size * 0.5);
    const event = column.find(({ slot }) => slot.slot === "event")?.slot;
    let best: { rows: Fitted[]; cost: number } | null = null;
    for (const k of SHRINKS) {
      for (const long of LINE_MAX) {
        const rows = column.map(({ slot }): Fitted => {
          const quiet = event && slot !== event && splits(slot) && slot.size >= event.size;
          const size = Math.max(k < SHRINK_MIN ? 0 : Math.min(least, slot.size), slot.size * (quiet ? QUIET.size : 1) * k);
          const one = { ...slot, size, weight: quiet ? QUIET.weight : slot.weight };
          const whole = roomAt(one, w, h, edge);
          const lines = slot.written ?? (splits(slot) ? breakLines(slot.text, Math.min(size * long, roomBeside(one, beside, whole)), wideOf(one, measure)) : [slot.text]);
          const fit = Math.min(1, whole / Math.max(1, widthOf({ ...one, lines }, measure)));
          const last = { ...one, size: size * fit, lines };
          return { ...last, box: boxOf(last, measure) };
        });
        const many = rows.some((one) => one.lines.length > 1);
        // AI가 나눠 적은 줄은 이미 셈에 들어 있다. 앱이 새로 나눈 것만 자리가 더 든다.
        const split = rows.some((one, i) => one.lines.length > linesGiven(column[i].slot).length);
        let tall = 0;
        const at = rows.map((one, i) => {
          if (i > 0) tall += gapOf((column[i].box.y0 - column[i - 1].box.y1) * k, rows[i - 1], one, many);
          const from = tall;
          tall += one.box.y1 - one.box.y0;
          return from;
        });
        // AI가 둔 자리에서 아래로나 위로 늘이고, 그래도 제목을 덮을 때만 화면의 맨 위나 맨 아래로 옮긴다.
        for (const [start, far] of [[top, 0], [floor - tall, 0], [ceiling, 0.3], [bottom - tall, 0.3]]) {
          const from = Math.max(ceiling, Math.min(start, bottom - tall));
          const laid = rows.map((one, i) => inside({ ...one, y: one.y + from + at[i] - one.box.y0 }, w, h, edge, measure));
          // 글자색을 그림에 대 보는 것이 가장 오래 걸려서, 이미 진 자리에서는 하지 않는다.
          const hit = Math.max(0, ...laid.flatMap((one) => others.map((other) => overlap(split ? taller(one.box, one.size * CLEAR) : one.box, other) - TOUCH)));
          const placing =
            (hit > 0 ? 5 + hit * 5 : 0) +
            far +
            (level && Math.abs(from - top) > 1 ? 0.5 : 0) +
            (Math.max(0, tall - (bottom - ceiling) - h * 0.01) / h) * 50 +
            (1 - k) * 1.5 +
            (laid.some((one) => splits(one) && widthOf(one, measure) > one.size * LINE_MAX[0] * 1.1) ? 0.12 : 0) +
            ((Math.abs(from - top) + Math.abs(from + tall - floor)) / h) * 0.6 +
            laid.filter((one) => broken(one.lines) > 0).length * 0.4;
          if (best && placing >= best.cost) continue;
          // AI가 둔 자리에 그대로 들면 더 찾지 않는다.
          const cost = !split && placing < 0.02 ? 0 : placing + laid.reduce((sum, one) => sum + noise(one), 0);
          if (!best || cost < best.cost - 0.001) best = { rows: laid, cost };
        }
      }
    }
    column.forEach(({ slot }, i) => done.set(slot, best!.rows[i]));
  }
  return said.map((slot) => done.get(slot)!);
}

/** 두 글 사이. AI가 둔 사이보다 좁히지 않되, 줄이 나뉜 묶음에서는 글과 글 사이가 줄 사이보다 분명히 넓어야 한다. */
function gapOf(given: number, above: Fitted, below: Fitted, many: boolean): number {
  const gap = Math.max(given, 0);
  if (above.slot === "dates" || above.slot === "days" || below.slot === "dates" || below.slot === "days") return gap;
  const size = Math.min(above.size, below.size);
  if (below.slot === "verse" || above.slot === "verse") return Math.max(gap, size * 1.1);
  return many ? Math.max(gap, size * 0.75) : gap;
}

/** 곁에 놓인 제목이나 날짜까지의 폭. */
function roomBeside(slot: Slot, others: Box[], whole: number): number {
  const reach = slot.size * LEADING * 1.5;
  return others.reduce((long, other) => {
    if (other.y0 > slot.y + reach || other.y1 < slot.y - slot.size - reach) return long;
    const gap = slot.align === "left" ? other.x0 - slot.x : slot.align === "right" ? slot.x - other.x1 : Infinity;
    return gap > slot.size * 4 ? Math.min(long, gap - slot.size) : long;
  }, whole);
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

const taller = (box: Box, by: number): Box => ({ ...box, y0: box.y0 - by, y1: box.y1 + by });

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

/** 글자 뒤의 그림. 여러 줄이면 줄마다 본다: 한 줄만 어두운 곳에 걸려도 그 줄은 읽히지 않는다. */
function groundUnder(slot: Fitted, ground: Ground, measure: Measure): ReturnType<Ground> {
  if (slot.vertical || slot.rotate !== 0 || slot.lines.length === 1) return ground(slot.box);
  const each = slot.lines.map((line, i) => ground(boxOf({ ...slot, lines: [line], y: slot.y + i * LEADING * slot.size }, measure)));
  return { dark: Math.min(...each.map(({ dark }) => dark)), light: Math.max(...each.map(({ light }) => light)) };
}

/** 고른 색이 그림 위에서 읽히면 그대로, 아니면 이 디자인의 다른 색으로. */
function ink(slot: Slot & { box: Box }, palette: Palette, under: ReturnType<Ground>, own: boolean): { color: string; calm: boolean } {
  const enough = slot.slot === "title" ? ENOUGH.title : ENOUGH.small;
  const score = (color: string) => {
    const own = luminance(rgb(color));
    return Math.min(contrast(own, under.dark), contrast(own, under.light));
  };
  if (own || score(slot.color) >= enough) return { color: slot.color, calm: score(slot.color) < enough * 0.8 };
  const best = [palette.onArt, palette.ink, palette.paper, "#ffffff", "#111111"].map((color) => ({ color, score: score(color) })).sort((a, b) => b.score - a.score)[0];
  return best.score > score(slot.color) * 1.15 ? { color: best.color, calm: best.score < enough * 0.8 } : { color: slot.color, calm: score(slot.color) < enough * 0.8 };
}
