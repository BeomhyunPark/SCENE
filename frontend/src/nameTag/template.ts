/**
 * 명찰 템플릿 (#990, DEC-119 Follow-up, backend/docs/api.md "명찰 템플릿"). The same shape the server checks
 * (`NameTagTemplateSchema`): mm from the card's top left corner, two sides, five element types, and text with
 * known variables only. One renderer (`NameTagCard`) draws it for the editor, the preview and the print.
 */
import { DEFAULT_WORDS, cohortQuestion, groupPositionName, type EventWords } from "../api/eventWords";
import type { NameTag } from "../api/nameTags";

export type FontKey = "gothic" | "myeongjo" | "display";
export type Align = "left" | "center" | "right";
export type ImageRole = "background" | "logo" | "image";

type Box = { id: string; x: number; y: number; w: number; h: number };

export type TextElement = Box & {
  type: "text";
  text: string;
  font: FontKey;
  size: number;
  weight: 400 | 700 | 900;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  align: Align;
  fit: boolean;
};
/** `lockRatio` (2026-12-10, optional): resize keeping the width:height. Unset means the default of {@link ratioLocked}. */
export type ImageElement = Box & { type: "image"; src: string | null; role: ImageRole; fit: "cover" | "contain"; opacity: number; lockRatio?: boolean };
export type LineElement = Box & { type: "line"; color: string; thickness: number };
export type RectElement = Box & { type: "rect"; fill: string; stroke: string; strokeWidth: number; radius: number; lockRatio?: boolean };
/** `fill`·`headFill`·`stroke` came later (2026-12-10); a saved timetable without them reads as the defaults below. */
export type TimetableElement = Box & {
  type: "timetable";
  size: number;
  color: string;
  startHour: number;
  endHour: number;
  fill: string;
  headFill: string;
  /** The date row's text colour; a template saved without it uses `color`. */
  headColor: string;
  stroke: string;
};
export const TIMETABLE_COLORS = { fill: "#f3f3f3", headFill: "#eeeeee", stroke: "#999999" } as const;
/** 안내 표지(DEC-187)에만 있는 요소: 명단은 상자에 꽉 차게 줄 수와 크기를 맞추고, 화살표 방향은 표지마다 다르다. */
export type RosterElement = Box & { type: "roster"; font: FontKey; weight: 400 | 700 | 900; size: number; color: string; align: Align; group: boolean };
export type ArrowElement = Box & { type: "arrow"; color: string };
/** 글자 없는 배경 그림. 앱이 색 하나로 그린다 (SignArt). */
export const ARTS = ["sunrise", "night", "leaf", "rainbow", "ridge"] as const;
export type ArtKey = (typeof ARTS)[number];
export const ART_LABEL: Record<ArtKey, string> = { sunrise: "해돋이", night: "밤하늘", leaf: "잎사귀", rainbow: "무지개", ridge: "산 능선" };
export type ArtElement = Box & { type: "art"; art: ArtKey; color: string };
export type ArrowWay = "left" | "up" | "right" | "down";
export type SignExtra = { roster: { name: string; group: string | null }[]; arrow: ArrowWay | null };
export type Element = RosterElement | ArrowElement | ArtElement | TextElement | ImageElement | LineElement | RectElement | TimetableElement;
export type ElementType = Element["type"];

export type Side = { background: string; elements: Element[] };
export type SideKey = "front" | "back";
export type Template = { schema: 1; card: { widthMm: number; heightMm: number }; front: Side; back: Side };

export const CARD_MIN = 30;
export const CARD_MAX = 200;
export const ELEMENTS_MAX = 60;
export const TEXT_MAX = 300;
export const IMAGE_BYTES_MAX = 1_500_000;

export const FONT_FAMILY: Record<FontKey, string> = {
  gothic: "'Noto Sans KR', sans-serif",
  myeongjo: "'Noto Serif KR', serif",
  display: "'Black Han Sans', 'Noto Sans KR', sans-serif",
};
export const FONT_LABEL: Record<FontKey, string> = { gothic: "고딕", myeongjo: "명조", display: "굵은 제목" };

export type CardPreset = { key: string; label: string; widthMm: number; heightMm: number };
export const CARD_PRESETS: readonly CardPreset[] = [
  { key: "a6", label: "A6 세로 105×148", widthMm: 105, heightMm: 148 },
  { key: "card", label: "명함 90×55", widthMm: 90, heightMm: 55 },
  { key: "wide", label: "가로 100×70", widthMm: 100, heightMm: 70 },
];

/** The variables a text may hold, in the order the editor offers them. */
export const VARIABLES = ["이름", "조", "역할", "조 역할", "또래", "행사 이름", "조직 이름"] as const;
export type Variable = (typeof VARIABLES)[number];

export type TagValues = Record<Variable, string>;
/** What the variables of any design say: the name tag's, or another one's (큰 화면, DEC-186). */
export type DesignValues = Readonly<Record<string, string>>;

/** What the variables say for one participant (or a made-up one in the editor). */
export function valuesOf(
  tag: Pick<NameTag, "name" | "cohort" | "group" | "role">,
  eventName: string,
  spaceName: string,
  words: Pick<EventWords, "leader" | "deputy"> = DEFAULT_WORDS,
): TagValues {
  const group = tag.group?.name ?? "";
  const role = tag.role === "LEADER" ? words.leader : tag.role === "DEPUTY" ? words.deputy : "";
  return {
    이름: tag.name,
    조: group,
    역할: role,
    "조 역할": [group, role].filter(Boolean).join(" "),
    또래: tag.cohort ?? "",
    "행사 이름": eventName,
    "조직 이름": spaceName,
  };
}

const VARIABLE = /\{([^{}]*)\}/g;

/** Fills `{이름}` and the like. An unknown `{…}` stays as typed (the server refuses to save it). */
export function fill(text: string, values: DesignValues | null): string {
  if (!values) return text;
  return text.replace(VARIABLE, (whole, name: string) => values[name] ?? whole);
}

export function unknownVariables(text: string): string[] {
  return [...text.matchAll(VARIABLE)].map((m) => m[1]).filter((name) => !(VARIABLES as readonly string[]).includes(name));
}

export function emptyTemplate(widthMm = 105, heightMm = 148): Template {
  return { schema: 1, card: { widthMm, heightMm }, front: { background: "#ffffff", elements: [] }, back: { background: "#ffffff", elements: [] } };
}

let counter = 0;
export function newId(prefix = "e"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36).slice(-4)}${counter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** A new element of `type`, centred on a card of the given size. */
export function createElement(type: ElementType, card: Template["card"], extra: Partial<Element> = {}): Element {
  const W = card.widthMm;
  const H = card.heightMm;
  const centred = (w: number, h: number) => ({ x: round((W - w) / 2), y: round((H - h) / 2), w, h });
  const id = newId();
  switch (type) {
    case "text":
      return { id, type, ...centred(Math.min(60, W - 10), 12), text: "텍스트", font: "gothic", size: 16, weight: 700, color: "#111111", letterSpacing: 0, lineHeight: 1.2, align: "center", fit: false, ...(extra as Partial<TextElement>) };
    case "image":
      return { id, type, ...centred(Math.min(30, W - 10), Math.min(20, H - 10)), src: null, role: "image", fit: "contain", opacity: 1, ...(extra as Partial<ImageElement>) };
    case "line":
      return { id, type, ...centred(Math.min(70, W - 10), 1), color: "#1f2a5a", thickness: 0.4, ...(extra as Partial<LineElement>) };
    case "rect":
      return { id, type, ...centred(Math.min(40, W - 10), Math.min(25, H - 10)), fill: "#e8f1f8", stroke: "none", strokeWidth: 0, radius: 2, ...(extra as Partial<RectElement>) };
    case "timetable":
      return { id, type, x: 3, y: 3, w: round(W - 6), h: round(H - 6), size: 6, color: "#000000", startHour: 7, endHour: 26, ...TIMETABLE_COLORS, headColor: "#000000", ...(extra as Partial<TimetableElement>) };
    case "roster":
      return { id, type, ...centred(W * 0.8, H * 0.4), font: "gothic", weight: 700, size: 34, color: "#111111", align: "center", group: true, ...(extra as Partial<RosterElement>) };
    case "art":
      return { id, type, x: 0, y: 0, w: W, h: H, art: "sunrise", color: "#0e6a7a", ...(extra as Partial<ArtElement>) };
    case "arrow":
      return { id, type, ...centred(80, 50), color: "#111111", ...(extra as Partial<ArrowElement>) };
  }
}

/** Images and rectangles can keep their width:height when resized. */
export function canLockRatio(element: Element): element is ImageElement | RectElement {
  return element.type === "image" || element.type === "rect";
}

/** Whether resizing keeps the ratio: as set, else on for a logo or image and off for a background or a rectangle. */
export function ratioLocked(element: Element): boolean {
  if (!canLockRatio(element)) return false;
  if (typeof element.lockRatio === "boolean") return element.lockRatio;
  return element.type === "image" && element.role !== "background";
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * A corner drag that keeps the start box's width:height. The opposite corner stays put; the size follows whichever
 * axis moved further and stops at the card's edge and at `min` mm.
 */
export function ratioResize(start: Rect, corner: { left: boolean; top: boolean }, dx: number, dy: number, card: Template["card"], min: number): Rect {
  const kw = (start.w + (corner.left ? -dx : dx)) / start.w;
  const kh = (start.h + (corner.top ? -dy : dy)) / start.h;
  let k = Math.abs(kw - 1) >= Math.abs(kh - 1) ? kw : kh;
  const roomW = corner.left ? start.x + start.w : card.widthMm - start.x;
  const roomH = corner.top ? start.y + start.h : card.heightMm - start.y;
  k = clamp(k, Math.max(min / start.w, min / start.h), Math.min(roomW / start.w, roomH / start.h));
  const w = start.w * k;
  const h = start.h * k;
  return { x: corner.left ? start.x + start.w - w : start.x, y: corner.top ? start.y + start.h - h : start.y, w, h };
}

/** A typed width or height with the ratio kept: the other side follows, and both stop at the card's edge. */
export function scaleTo(element: Rect, card: Template["card"], size: { w?: number; h?: number }): Rect {
  let k = size.w !== undefined ? size.w / element.w : (size.h ?? element.h) / element.h;
  k = Math.min(k, (card.widthMm - element.x) / element.w, (card.heightMm - element.y) / element.h);
  return { ...element, w: round(element.w * k), h: round(element.h * k) };
}

export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keeps a box inside the card (the server refuses one outside). */
export function fitInside<T extends Element>(element: T, card: Template["card"]): T {
  const w = clamp(element.w, 0.5, card.widthMm);
  const h = clamp(element.h, 0.1, card.heightMm);
  return { ...element, w: round(w), h: round(h), x: round(clamp(element.x, 0, card.widthMm - w)), y: round(clamp(element.y, 0, card.heightMm - h)) };
}

/**
 * A new card size: every element follows the card in proportion, so the layout keeps its place and stays on the card.
 * Areas (a background, a rectangle, a line, the timetable) stretch with the card; a logo or image that keeps its ratio
 * scales by the smaller factor around its own centre; a text box stretches and its letters scale by the smaller factor.
 */
export function resizeCard(template: Template, widthMm: number, heightMm: number): Template {
  const card = { widthMm: round(clamp(widthMm, CARD_MIN, CARD_MAX)), heightMm: round(clamp(heightMm, CARD_MIN, CARD_MAX)) };
  const kx = card.widthMm / template.card.widthMm;
  const ky = card.heightMm / template.card.heightMm;
  const side = (s: Side): Side => ({ ...s, elements: s.elements.map((e) => fitInside(scaleElement(e, kx, ky), card)) });
  return { ...template, card, front: side(template.front), back: side(template.back) };
}

const TEXT_SIZE_MIN = 4;
const TEXT_SIZE_MAX = 200;

function scaleElement(element: Element, kx: number, ky: number): Element {
  if (kx === 1 && ky === 1) return element;
  const k = Math.min(kx, ky);
  if (ratioLocked(element)) {
    const w = element.w * k;
    const h = element.h * k;
    return { ...element, x: round((element.x + element.w / 2) * kx - w / 2), y: round((element.y + element.h / 2) * ky - h / 2), w: round(w), h: round(h) };
  }
  const box = { x: round(element.x * kx), y: round(element.y * ky), w: round(element.w * kx), h: round(element.h * ky) };
  if (element.type === "text") return { ...element, ...box, size: round(clamp(element.size * k, TEXT_SIZE_MIN, TEXT_SIZE_MAX)) };
  return { ...element, ...box };
}

/** Reads what the server sent (already checked there). Anything off is dropped, never thrown. */
export function parseTemplate(value: unknown): Template | null {
  if (!isRecord(value) || value.schema !== 1 || !isRecord(value.card)) return null;
  const width = num(value.card.widthMm);
  const height = num(value.card.heightMm);
  if (width === null || height === null) return null;
  const side = (raw: unknown): Side => {
    const s = isRecord(raw) ? raw : {};
    const elements = Array.isArray(s.elements)
      ? s.elements.filter((e): e is Element => isRecord(e) && typeof e.id === "string" && typeof e.type === "string").map(withDefaults)
      : [];
    return { background: typeof s.background === "string" ? s.background : "#ffffff", elements };
  };
  return { schema: 1, card: { widthMm: width, heightMm: height }, front: side(value.front), back: side(value.back) };
}

/** Fields added after a template was saved get their defaults (no migration). */
function withDefaults(element: Element): Element {
  if (element.type !== "timetable") return element;
  const color = (value: unknown, fallback: string) => (typeof value === "string" && HEX.test(value) ? value : fallback);
  return {
    ...element,
    fill: color(element.fill, TIMETABLE_COLORS.fill),
    headFill: color(element.headFill, TIMETABLE_COLORS.headFill),
    headColor: color(element.headColor, element.color),
    stroke: color(element.stroke, TIMETABLE_COLORS.stroke),
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** The made-up person the editor shows before any participant exists. */
export const SAMPLE_TAG: Pick<NameTag, "name" | "cohort" | "group" | "role"> = {
  name: "홍길동",
  cohort: "00",
  group: { groupId: "sample", name: "1조" },
  role: "LEADER",
};

/** The made-up participant in the event's words (#1302): "1반" and an age where the form asks one. */
export function sampleTag(words: Pick<EventWords, "keys" | "group">): typeof SAMPLE_TAG {
  return {
    ...SAMPLE_TAG,
    cohort: words.keys.cohort === "COHORT" ? SAMPLE_TAG.cohort : cohortQuestion(words.keys.cohort).config.placeholder.replace("예: ", ""),
    group: { groupId: "sample", name: groupPositionName(0, words) },
  };
}
