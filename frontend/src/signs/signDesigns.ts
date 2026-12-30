/**
 * 안내 표지 디자인 (DEC-187). 디자인 하나는 명찰과 같은 템플릿(요소 목록)이라, 고른 디자인을 명찰 편집기로 그대로
 * 열어 고칠 수 있다. 모두 A4 가로(297×210)로 그리고, A5와 식탁용은 같은 비율이라 줄여서 찍는다.
 */
import { newId, round, type Element, type FontKey, type ImageElement, type RectElement, type Template, type TextElement } from "../nameTag/template";

export type SignKind = "room" | "ride" | "group" | "place";
export type DesignKey = "band" | "solid" | "frame" | "round" | "photo" | "ink" | "tag";
export type DesignInput = { color: string; roster: boolean; arrow: boolean; photo: string | null; tag: Template | null };

export const SIGN = { widthMm: 297, heightMm: 210 } as const;
export const DESIGN_LABEL: Record<DesignKey, string> = { tag: "명찰과 같게", band: "기본", solid: "꽉 찬 색", frame: "테두리", round: "동글동글", photo: "포스터", ink: "흑백" };
export const DESIGNS: readonly DesignKey[] = ["photo", "tag", "band", "solid", "round", "frame", "ink"];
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
    if (e.type === "text" || e.type === "line" || e.type === "roster" || e.type === "arrow") return { ...e, color: of(e.color) };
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

type Look = { font: FontKey; name: string; sub: string; people: string; align?: "left" | "center" };

/** 이름·설명·명단·화살표가 놓이는 자리. 디자인마다 바탕과 글꼴만 다르고 자리는 같다. */
function body(input: DesignInput, area: { x: number; y: number; w: number; h: number }, look: Look): Element[] {
  const { x, y, w, h } = area;
  const align = look.align ?? "center";
  const name = (box: { x: number; y: number; w: number; h: number }) =>
    text(box.x, box.y, box.w, box.h, "{이름}", { font: look.font, weight: look.font === "display" ? 400 : 900, color: look.name, fit: true, size: 120, lineHeight: 1.12, align });
  if (input.arrow) {
    return [
      name({ x, y: y + h * 0.02, w, h: h * 0.52 }),
      { id: newId(), type: "arrow", x: x + w / 2 - Math.min(65, w / 2), y: y + h * 0.56, w: Math.min(130, w), h: h * 0.42, color: look.name },
    ];
  }
  if (input.roster) {
    return [
      name({ x, y, w, h: h * 0.4 }),
      text(x, y + h * 0.4, w, h * 0.1, "{설명}", { color: look.sub, size: 22, align }),
      { id: newId(), type: "roster", x, y: y + h * 0.55, w, h: h * 0.45, color: look.people, size: 34, font: "gothic", weight: 700, group: true },
    ];
  }
  return [name({ x, y: y + h * 0.05, w, h: h * 0.68 }), text(x, y + h * 0.76, w, h * 0.16, "{설명}", { color: look.sub, size: 34, align })];
}

export function makeDesign(key: DesignKey, input: DesignInput): Template {
  const c = input.color;
  const [, pale, light, mid, deep] = SHADES.map((shade) => shade(c));
  const wrap = (background: string, elements: Element[]): Template => ({
    schema: 1,
    card: { ...SIGN },
    front: { background, elements: elements.map((e) => ({ ...e, x: round(e.x), y: round(e.y), w: round(e.w), h: round(e.h) })) },
    back: { background: "#ffffff", elements: [] },
  });
  switch (key) {
    case "band":
      return wrap("#ffffff", [
        rect(0, 0, 297, 27, c),
        text(16, 6, 200, 15, "{행사 이름}", { color: "#ffffff", size: 22, align: "left" }),
        text(196, 6, 85, 15, "{조직 이름}", { color: "#ffffff", size: 16, weight: 400, align: "right" }),
        ...body(input, { x: 20, y: 36, w: 257, h: 160 }, { font: "gothic", name: INK, sub: c, people: INK }),
      ]);
    case "solid":
      return wrap(c, [
        ...body(input, { x: 20, y: 18, w: 257, h: 160 }, { font: "display", name: "#ffffff", sub: "#ffffff", people: "#ffffff" }),
        text(20, 187, 257, 12, "{행사 이름}", { color: light, size: 17 }),
      ]);
    case "round":
      return wrap(light, [
        rect(0, 0, 74, 74, mid, { radius: 37 }),
        rect(236, 0, 61, 61, "#ffd166", { radius: 30.5 }),
        rect(0, 156, 54, 54, "#ff9f80", { radius: 27 }),
        rect(219, 132, 78, 78, mid, { radius: 39 }),
        rect(16, 16, 265, 178, "#ffffff", { radius: 26 }),
        ...body(input, { x: 32, y: 24, w: 233, h: 146 }, { font: "display", name: c, sub: GREY, people: INK }),
        text(32, 176, 233, 11, "{행사 이름}", { color: GREY, size: 15 }),
      ]);
    case "photo":
      // A4 가로의 왼쪽 절반은 A5 세로와 같은 크기라 포스터가 잘리지 않고 통째로 들어간다.
      return wrap("#ffffff", [
        rect(0, 0, 148.5, 210, light),
        image(0, 0, 148.5, 210, input.photo, { fit: "cover" }),
        ...body(input, { x: 158, y: 26, w: 129, h: 150 }, { font: "gothic", name: deep, sub: GREY, people: INK }),
        text(158, 186, 129, 11, "{조직 이름}", { color: GREY, size: 15 }),
      ]);
    case "frame":
      return wrap("#fffdf8", [
        rect(9, 9, 279, 192, "none", { stroke: c, strokeWidth: 2.4, radius: 5 }),
        rect(13.5, 13.5, 270, 183, "none", { stroke: c, strokeWidth: 0.5, radius: 3 }),
        text(30, 20, 237, 12, "{행사 이름}", { font: "myeongjo", color: c, size: 18 }),
        ...body(input, { x: 26, y: 34, w: 245, h: 140 }, { font: "myeongjo", name: INK, sub: c, people: INK }),
        text(30, 179, 237, 11, "{조직 이름}", { font: "myeongjo", color: GREY, size: 14 }),
      ]);
    case "ink":
      return wrap("#ffffff", [
        rect(16, 16, 265, 2, INK),
        ...body(input, { x: 20, y: 24, w: 257, h: 154 }, { font: "gothic", name: "#000000", sub: INK, people: "#000000" }),
        rect(16, 184, 265, 0.6, INK),
        text(16, 187, 160, 10, "{행사 이름}", { size: 14, align: "left" }),
        text(181, 187, 100, 10, "{조직 이름}", { size: 14, weight: 400, align: "right" }),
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
