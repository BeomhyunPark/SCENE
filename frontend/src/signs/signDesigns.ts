/**
 * 안내 표지 디자인 (DEC-187). 디자인 하나는 명찰과 같은 템플릿(요소 목록)이라, 고른 디자인을 명찰 편집기로 그대로
 * 열어 고칠 수 있다. 모두 A4 가로(297×210)로 그리고, A5와 식탁용은 같은 비율이라 줄여서 찍는다.
 */
import { newId, round, type Element, type FontKey, type ImageElement, type ArtKey, type RectElement, type SignExtra, type Template, type TextElement } from "../nameTag/template";

export type SignKind = "room" | "ride" | "group" | "place";
export type DesignKey = "photo" | "tag" | "sunrise" | "night" | "leaf" | "rainbow" | "ridge";
/** AI 디자인이 그린 테두리와 그 가운데에서 읽히는 글자색 (DEC-190). `panel`은 가운데가 고요하지 않을 때 글자 뒤에 대는 종이의 색. */
export type SignFrame = { art: string; name: string; text: string; panel: string | null };
/** 이름과 함께 놓이는 것. 이름뿐이면 이름이 가운데에 온다. */
export type SignShape = "roster" | "arrow" | "sub" | "name";
export const SHAPES: readonly SignShape[] = ["roster", "arrow", "sub", "name"];
export const shapeOf = (sub: string, { roster, arrow }: SignExtra, withRoster = true): SignShape => (arrow ? "arrow" : withRoster && roster.length > 0 ? "roster" : sub ? "sub" : "name");
export type DesignInput = { color: string; shape: SignShape; photo: string | null; frame: SignFrame | null; tag: Template | null };

export const SIGN = { widthMm: 297, heightMm: 210 } as const;
export const DESIGN_LABEL: Record<DesignKey, string> = { photo: "포스터", tag: "명찰과 같게", sunrise: "해돋이", night: "밤하늘", leaf: "잎사귀", rainbow: "무지개", ridge: "흑백" };
export const DESIGNS: readonly DesignKey[] = ["photo", "tag", "sunrise", "night", "leaf", "rainbow", "ridge"];
export const COLORS = ["#0e6a7a", "#1f3f77", "#2f6f3e", "#d9730d", "#b3261e", "#6a3fb5"] as const;

const INK = "#1a1a1a";
const GREY = "#5a6366";

export function mix(a: string, b: string, k: number): string {
  const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round(part(a, at) * (1 - k) + part(b, at) * k).toString(16).padStart(2, "0")).join("")}`;
}

/** 디자인이 고른 색에서 만들어 쓰는 색들. 하나씩 다른 색으로 찍을 때 이 색만 바꾼다. */
const SHADES: ((color: string) => string)[] = [(c) => c, (c) => mix(c, "#ffffff", 0.9), (c) => mix(c, "#ffffff", 0.72), (c) => mix(c, "#ffffff", 0.4), (c) => mix(c, "#000000", 0.25)];

export function recolor(template: Template, from: string, to: string): Template {
  if (from === to) return template;
  const swap = new Map(SHADES.map((shade) => [shade(from), shade(to)]));
  const of = (value: string) => swap.get(value) ?? value;
  const side = template.front;
  const elements = side.elements.map((e): Element => {
    if (e.type === "rect") return { ...e, fill: of(e.fill), stroke: of(e.stroke) };
    if (e.type === "text" || e.type === "line" || e.type === "roster" || e.type === "arrow" || e.type === "art") return { ...e, color: of(e.color) };
    return e;
  });
  return { ...template, front: { background: of(side.background), elements } };
}

const text = (x: number, y: number, w: number, h: number, value: string, extra: Partial<TextElement> = {}): TextElement => ({
  id: newId(), type: "text", x, y, w, h, text: value, font: "gothic", size: 20, weight: 700, color: INK, letterSpacing: 0, lineHeight: 1.2, align: "center", fit: false, ...extra,
});
const rect = (x: number, y: number, w: number, h: number, fill: string, extra: Partial<RectElement> = {}): RectElement => ({
  id: newId(), type: "rect", x, y, w, h, fill, stroke: "none", strokeWidth: 0, radius: 0, ...extra,
});
const image = (x: number, y: number, w: number, h: number, src: string | null, extra: Partial<ImageElement> = {}): ImageElement => ({
  id: newId(), type: "image", x, y, w, h, src, role: "image", fit: "contain", opacity: 1, ...extra,
});

const art = (key: ArtKey, color: string): Element => ({ id: newId(), type: "art", x: 0, y: 0, w: SIGN.widthMm, h: SIGN.heightMm, art: key, color });

type Area = { x: number; y: number; w: number; h: number };
type Look = { font: FontKey; name: string; sub: string; people: string; align?: "left" | "center" };

const nameText = (area: Area, look: Look) =>
  text(area.x, area.y, area.w, area.h, "{이름}", { font: look.font, weight: look.font === "display" ? 400 : 900, color: look.name, fit: true, size: 120, lineHeight: 1.12, align: look.align ?? "center" });

/** 이름·설명·명단·화살표가 놓이는 자리. 그림이 있는 디자인은 명단 자리(`people`)를 따로 준다. */
function body(input: DesignInput, { x, y, w, h }: Area, look: Look, people?: Area): Element[] {
  const align = look.align ?? "center";
  if (input.shape === "name") return [nameText({ x, y, w, h }, look)];
  if (input.shape === "arrow") {
    const width = Math.min(120, w);
    return [
      nameText({ x, y, w, h: h * 0.52 }, look),
      { id: newId(), type: "arrow", x: align === "left" ? x : x + (w - width) / 2, y: y + h * 0.56, w: width, h: h * 0.42, color: look.name },
    ];
  }
  if (input.shape === "roster") {
    const list = people ?? { x, y: y + h * 0.55, w, h: h * 0.45 };
    const top = people ? h : h * 0.5;
    return [
      nameText({ x, y, w, h: top * 0.78 }, look),
      text(x, y + top * 0.8, w, top * 0.2, "{설명}", { color: look.sub, font: look.font === "myeongjo" ? "myeongjo" : "gothic", size: 22, align }),
      { id: newId(), type: "roster", ...list, color: look.people, size: 34, font: look.font === "myeongjo" ? "myeongjo" : "gothic", weight: 700, align, group: true },
    ];
  }
  // 좁은 칸에서는 설명이 두 줄이 된다.
  const narrow = w < 150;
  return [
    nameText({ x, y: y + h * 0.04, w, h: h * (narrow ? 0.62 : 0.7) }, look),
    text(x, y + h * (narrow ? 0.68 : 0.78), w, h * (narrow ? 0.26 : 0.17), "{설명}", { color: look.sub, font: look.font === "myeongjo" ? "myeongjo" : "gothic", size: narrow ? 24 : 32, lineHeight: 1.3, align }),
  ];
}

export function makeDesign(key: DesignKey, input: DesignInput): Template {
  const c = input.color;
  const [, pale, light, , deep] = SHADES.map((shade) => shade(c));
  const wrap = (background: string, elements: Element[]): Template => ({
    schema: 1,
    card: { ...SIGN },
    front: { background, elements: elements.map((e) => ({ ...e, x: round(e.x), y: round(e.y), w: round(e.w), h: round(e.h) })) },
    back: { background: "#ffffff", elements: [] },
  });
  /** 행사와 조직 이름 한 줄. 글자 간격을 벌려 장식으로 쓴다. */
  const footer = (y: number, color: string, font: FontKey = "gothic", x = 22) => [
    text(x, y, 150, 9, "{행사 이름}", { font, color, size: 14, align: "left", letterSpacing: 0.02 }),
    text(297 - x - 96, y, 96, 9, "{조직 이름}", { font, color, size: 14, weight: 400, align: "right", letterSpacing: 0.02 }),
  ];
  switch (key) {
    case "photo":
      if (input.frame) return framed(input, input.frame, wrap);
      // A4 가로의 왼쪽 절반은 A5 세로와 같은 크기라 포스터가 잘리지 않고 통째로 들어간다.
      return wrap(deep, [
        rect(148.5, 0, 148.5, 210, c),
        image(0, 0, 148.5, 210, input.photo, { fit: "cover" }),
        rect(163, 24, 16, 2.4, "#ffffff"),
        ...body(input, { x: 163, y: 36, w: 120, h: 138 }, { font: "gothic", name: "#ffffff", sub: light, people: "#ffffff", align: "left" }),
        text(163, 187, 120, 9, "{조직 이름}", { color: light, size: 14, weight: 400, align: "left" }),
      ]);
    case "sunrise":
      return wrap(pale, [
        art("sunrise", c),
        ...(input.shape === "arrow"
          ? [nameText({ x: 22, y: 13, w: 253, h: 76 }, { font: "gothic", name: deep, sub: deep, people: "#ffffff" }), { id: newId(), type: "arrow" as const, x: 88.5, y: 134, w: 120, h: 50, color: "#ffffff" }]
          : input.shape === "roster"
            ? body(input, { x: 22, y: 12, w: 253, h: 82 }, { font: "gothic", name: deep, sub: deep, people: "#ffffff" }, { x: 22, y: 137, w: 253, h: 52 })
            : [nameText({ x: 22, y: 13, w: 253, h: 78 }, { font: "gothic", name: deep, sub: deep, people: "#ffffff" }), text(22, 146, 253, 26, "{설명}", { color: "#ffffff", size: 34 })]),
        ...footer(194, light),
      ]);
    case "night":
      return wrap("#10172b", [art("night", c), ...body(input, { x: 24, y: 33, w: 249, h: 122 }, { font: "display", name: "#fff1c9", sub: "#ffffff", people: "#ffffff" }), ...footer(196, "#ffffff")]);
    case "leaf":
      return wrap("#fdf9f0", [
        art("leaf", c),
        text(78, 25, 141, 9, "{행사 이름}", { font: "myeongjo", color: deep, size: 15, letterSpacing: 0.04 }),
        ...body(input, { x: 52, y: 42, w: 193, h: 126 }, { font: "myeongjo", name: INK, sub: deep, people: INK }),
        text(78, 177, 141, 8, "{조직 이름}", { font: "myeongjo", color: deep, size: 13, weight: 400, letterSpacing: 0.04 }),
      ]);
    case "rainbow":
      return wrap(pale, [art("rainbow", c), ...body(input, { x: 42, y: 76, w: 213, h: 106 }, { font: "display", name: deep, sub: GREY, people: INK })]);
    case "ridge":
      return wrap("#ffffff", [
        art("ridge", INK),
        ...body(input, { x: 20, y: 12, w: 257, h: 116 }, { font: "gothic", name: "#000000", sub: INK, people: "#000000" }),
      ]);
    case "tag":
      return fromTag(input, wrap, pale);
  }
}

/** 명찰 앞면의 바탕·배경 사진·로고·이름 글꼴과 색을 이어받는다. */
function fromTag(input: DesignInput, wrap: (background: string, elements: Element[]) => Template, pale: string): Template {
  const front = input.tag?.front;
  if (!front) return wrap(pale, []);
  const nameOf = front.elements.find((e): e is TextElement => e.type === "text" && e.text.includes("{이름}"));
  const small = front.elements.find((e): e is TextElement => e.type === "text" && !e.text.includes("{이름}"));
  const photo = front.elements.find((e): e is ImageElement => e.type === "image" && e.role === "background" && !!e.src);
  const logo = front.elements.find((e): e is ImageElement => e.type === "image" && e.role === "logo" && !!e.src);
  // 명찰의 띠는 카드 위아래 끝에 붙은 자리 그대로 늘린다.
  const kx = SIGN.widthMm / input.tag!.card.widthMm;
  const ky = SIGN.heightMm / input.tag!.card.heightMm;
  const bands = front.elements
    .filter((e): e is RectElement => e.type === "rect" && e.w >= input.tag!.card.widthMm * 0.9)
    .map((e) => ({ ...e, id: newId(), x: e.x * kx, y: e.y * ky, w: e.w * kx, h: e.h * ky }));
  const look: Look = { font: nameOf?.font ?? "gothic", name: nameOf?.color ?? INK, sub: small && small.color !== "#ffffff" ? small.color : (nameOf?.color ?? INK), people: nameOf?.color ?? INK };
  const top = Math.max(18, ...bands.filter((b) => b.y < 60).map((b) => b.y + b.h + 6));
  const bottom = Math.min(180, ...bands.filter((b) => b.y > 120).map((b) => b.y - 4));
  return wrap(front.background, [
    ...(photo ? [image(0, 0, 297, 210, photo.src, { role: "background", fit: "cover", opacity: photo.opacity })] : []),
    ...bands,
    ...(logo ? [image(16, 6, 40, 14, logo.src, { role: "logo" })] : []),
    text(60, bands.some((b) => b.y < 5) ? 5 : 8, 177, 14, "{행사 이름}", { font: small?.font ?? "gothic", color: bands.some((b) => b.y < 5) ? "#ffffff" : look.sub, size: 18 }),
    ...body(input, { x: 22, y: top, w: 253, h: bottom - top }, look),
  ]);
}

/** 그림은 네 가장자리에만 있고 가운데는 비어 있다. 정보는 모두 그 안에 모인다. */
function framed(input: DesignInput, { art: src, name, text: color, panel }: SignFrame, wrap: (background: string, elements: Element[]) => Template): Template {
  return wrap("#ffffff", [
    image(0, 0, SIGN.widthMm, SIGN.heightMm, src, { role: "background", fit: "cover" }),
    ...(panel ? [rect(36, 30, 225, 145, panel, { radius: 8 })] : []),
    text(64, 37, 169, 9, "{행사 이름}", { color, size: 17 }),
    ...body(input, { x: 50, y: 49, w: 197, h: 117 }, { font: "display", name, sub: color, people: color }),
  ]);
}
