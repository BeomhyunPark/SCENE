import { assetBytes } from "../../api/client";
import * as fontkit from "fontkit";
import { faceOf } from "../faces";
import { LEADING, stackStep, type Placed } from "../layout";

/**
 * 놓인 글자를 화면이 쓰는 바로 그 글꼴 파일에서 외곽선으로 뽑는다. 인쇄소에 글꼴이 없어도 되고, 아무리 크게 뽑아도 끝이 선명하다.
 * 점은 1000짜리 모양의 자리이고 y는 아래로 간다.
 */
export type Curve = { op: "M" | "L" | "C" | "Z"; at: number[] };
type Face = { url: string; has: (code: number) => boolean };

const plain = (family: string) => family.replace(/["']/g, "").trim();

/** 글꼴 파일은 글자 묶음마다 나뉘어 있어 `unicode-range`로 고른다. */
function facesOf(family: string, weight: number): Face[] {
  const found: Face[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule) || plain(rule.style.getPropertyValue("font-family")) !== plain(family)) continue;
      const own = Number(rule.style.getPropertyValue("font-weight") || 400);
      const url = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src"))?.[1];
      if (own !== weight || !url) continue;
      found.push({ url: new URL(url, sheet.href ?? document.baseURI).href, has: within(rule.style.getPropertyValue("unicode-range")) });
    }
  }
  return found;
}

export function within(range: string): (code: number) => boolean {
  if (!range) return () => true;
  const spans = range.split(",").map((part) => {
    const [from, to] = part.trim().slice(2).split("-");
    return [parseInt(from.replaceAll("?", "0"), 16), parseInt((to ?? from).replaceAll("?", "F"), 16)];
  });
  return (code) => spans.some(([from, to]) => code >= from && code <= to);
}

const opened = new Map<string, Promise<fontkit.Font>>();
function open(url: string): Promise<fontkit.Font> {
  if (!opened.has(url)) {
    const font = assetBytes(url).then((file) => fontkit.create(file as never) as fontkit.Font);
    font.catch(() => opened.delete(url));
    opened.set(url, font);
  }
  return opened.get(url)!;
}

/** 이 글꼴에 없는 글자가 하나라도 있으면 `null`. 그런 글은 그림에 함께 그린다. */
export async function outline(slot: Placed): Promise<Curve[] | null> {
  const lines = await Promise.all((slot.vertical ? [slot.text] : slot.lines).map((text, row) => outlineLine({ ...slot, text }, row * LEADING * slot.size)));
  return lines.every((line) => line !== null) ? lines.flat() : null;
}

async function outlineLine(slot: Placed, down: number): Promise<Curve[] | null> {
  const face = faceOf(slot.font);
  const faces = facesOf(face.family, face.weight ?? slot.weight);
  const shaped: { letter: string; font: fontkit.Font; glyph: fontkit.Glyph }[] = [];
  for (const letter of slot.text) {
    const code = letter.codePointAt(0)!;
    let hit: fontkit.Font | null = null;
    for (const one of faces.filter((face) => face.has(code)).reverse()) {
      const font = await open(one.url);
      if (font.hasGlyphForCodePoint(code)) {
        hit = font;
        break;
      }
    }
    if (!hit) return null;
    shaped.push({ letter, font: hit, glyph: hit.glyphForCodePoint(code) });
  }

  const { size, tracking } = slot;
  const spots: { x: number; y: number; k: number; glyph: fontkit.Glyph }[] = [];
  if (slot.vertical) {
    let y = 0;
    for (const { letter, font, glyph } of shaped) {
      const k = size / font.unitsPerEm;
      const mark = /[.,]/.test(letter);
      spots.push({ x: (mark ? size * 0.3 : 0) - (glyph.advanceWidth * k) / 2, y: y + size * (mark ? 0.24 : face.up + 0.02), k, glyph });
      y += stackStep(letter) * size;
    }
  } else {
    let x = 0;
    for (let i = 0; i < shaped.length; ) {
      // 자간 다듬기(커닝)는 같은 글꼴 파일 안에서만 일어난다. 브라우저도 그렇게 그린다.
      let end = i + 1;
      while (end < shaped.length && shaped[end].font === shaped[i].font) end++;
      const { font } = shaped[i];
      const k = size / font.unitsPerEm;
      const run = font.layout(shaped.slice(i, end).map(({ letter }) => letter).join(""));
      run.glyphs.forEach((glyph, n) => {
        const at = run.positions[n];
        spots.push({ x: x + at.xOffset * k, y: -at.yOffset * k, k, glyph });
        x += at.xAdvance * k + tracking * size;
      });
      i = end;
    }
    const width = x - tracking * size;
    const start = slot.align === "left" ? 0 : slot.align === "right" ? -width : -width / 2;
    for (const spot of spots) spot.x += start;
  }

  const turn = (slot.rotate * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return spots.flatMap(({ x, y, k, glyph }) => {
    const put = (px: number, py: number) => {
      const [ax, ay] = [x + px * k, down + y - py * k];
      return [slot.x + ax * cos - ay * sin, slot.y + ax * sin + ay * cos];
    };
    return curvesOf(glyph.path.commands, put);
  });
}

function curvesOf(commands: { command: string; args: number[] }[], put: (x: number, y: number) => number[]): Curve[] {
  let [cx, cy] = [0, 0];
  return commands.map(({ command, args }): Curve => {
    if (command === "closePath") return { op: "Z", at: [] };
    const last = args.slice(-2) as [number, number];
    let points = args;
    if (command === "quadraticCurveTo") {
      const [qx, qy, x, y] = args;
      points = [cx + (2 * (qx - cx)) / 3, cy + (2 * (qy - cy)) / 3, x + (2 * (qx - x)) / 3, y + (2 * (qy - y)) / 3, x, y];
    }
    [cx, cy] = last;
    const at = points.flatMap((value, i) => (i % 2 ? [] : put(value, points[i + 1])));
    return { op: command === "moveTo" ? "M" : command === "lineTo" ? "L" : "C", at };
  });
}
