import type { DesignDraft, DesignFacts, Slot } from "../api/eventDesignAi";
import { luminance, readable, rgb } from "./color";
import { cssFont, faceOf, loadFaces } from "./faces";
import { LEADING, SHAPES, layOut, stackStep, wordsOf, type Box, type Ground, type Laid, type Measure, type Placed, type Shape } from "./layout";

/**
 * 그림과 글자를 한 장으로 그린다 (DEC-190). 화면에 보이는 것, 저장하는 것, 내려받는 것이 모두 이 캔버스 하나에서 나온다.
 */
export type Picture = HTMLImageElement | HTMLCanvasElement;
/** `banner`는 현수막 폭을 다 채우는 그림, `sign`은 안내 표지의 테두리, `cover`는 펼친 책자 표지. 모두 이것이 생기기 전의 시안에는 없다. */
export type Pictures = { portrait: Picture; landscape: Picture | null; banner: Picture | null; sign: Picture | null; cover: Picture | null };
export type Design = { draft: DesignDraft; facts: DesignFacts; pictures: Pictures };

/** 현수막 그림이 따로 없는 시안: 가로 그림의 높이(현수막 높이의 배수)와, 왼쪽이 색으로 스며드는 폭(그림 폭의 배수). */
const BANNER_PICTURE = 1.45;
const BANNER_FADE = 0.42;

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d", { willReadFrequently: false });
  if (!context) throw new Error("no canvas");
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/** 이 기기가 이만한 캔버스를 그릴 수 있나. 넘치면 오류 없이 빈 채로 남는다(iPhone은 1,677만 점까지). */
export function roomy(width: number, height: number): boolean {
  const { canvas, context } = canvasOf(width, height);
  context.fillRect(canvas.width - 1, canvas.height - 1, 1, 1);
  const drawn = context.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] === 255;
  canvas.width = canvas.height = 0;
  return drawn;
}

export async function loadPicture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

let pen: CanvasRenderingContext2D | null = null;
export const measure: Measure = (text, font, weight) => {
  pen ??= canvasOf(8, 8).context;
  pen.font = cssFont(font, weight, 100);
  return pen.measureText(text).width;
};

function slotsOf(draft: DesignDraft, shape: Shape): Slot[] {
  return (shape === "poster" ? draft.letters?.poster : draft.wideLetters?.[shape]) ?? [];
}

/** 이 디자인에 쓰는 글꼴을 모두 받아 둔다. 그리기 전에 한 번. */
export async function readyDesign(draft: DesignDraft, facts: DesignFacts): Promise<void> {
  const slots = (Object.keys(SHAPES) as Shape[]).flatMap((shape) => slotsOf(draft, shape));
  await loadFaces(slots.map((slot) => ({ font: slot.font, weight: slot.weight, text: wordsOf(slot, facts, draft.verse) })));
}

export const sizeOf = (picture: Picture) => (picture instanceof HTMLCanvasElement ? { w: picture.width, h: picture.height } : { w: picture.naturalWidth, h: picture.naturalHeight });

/** 자리를 빈틈없이 덮게 놓는다. `y`는 그림의 어느 높이를 보일지(0은 위쪽, 1은 아래쪽). */
export function cover(context: CanvasRenderingContext2D, picture: Picture, w: number, h: number, y = 0.5) {
  const own = sizeOf(picture);
  const scale = Math.max(w / own.w, h / own.h);
  const [iw, ih] = [own.w * scale, own.h * scale];
  context.drawImage(picture, (w - iw) / 2, (h - ih) * y, iw, ih);
}

const bannerY = (draft: DesignDraft) => draft.wideLetters?.bannerY ?? 0.5;

/** 현수막에 깔리는 그림과 그 크기. `grow`는 기본보다 더 긴 현수막에서 그림을 키우는 배수. */
function bannerPicture({ landscape, banner }: Pictures, w: number, h: number, grow: number): { picture: Picture; iw: number; ih: number } {
  const picture = banner ?? landscape!;
  const own = sizeOf(picture);
  const scale = banner ? Math.max(w / own.w, h / own.h) : (h * BANNER_PICTURE * grow) / own.h;
  return { picture, iw: own.w * scale, ih: own.h * scale };
}

/** 현수막에 보이는 그림의 세로 구간(0~1). */
export function bannerPart({ draft, pictures }: Pick<Design, "draft" | "pictures">): [number, number] {
  const { w, h } = SHAPES.banner;
  const seen = h / bannerPicture(pictures, w, h, 1).ih;
  return [(1 - seen) * bannerY(draft), (1 - seen) * bannerY(draft) + seen];
}

/** 현수막의 바탕. 인쇄할 때는 띠로 나눠 여러 번 그린다. 현수막 그림이 없으면 오른쪽에 가로 그림을 두고, 왼쪽은 바탕색에 스며든다. */
export function paintBanner(context: CanvasRenderingContext2D, { draft, pictures }: Pick<Design, "draft" | "pictures">, w: number, h: number, grow = 1) {
  if (pictures.banner) return cover(context, pictures.banner, w, h, bannerY(draft));
  const color = draft.wideLetters?.bannerColor ?? "#ffffff";
  const { picture, iw, ih } = bannerPicture(pictures, w, h, grow);
  context.save();
  context.beginPath();
  context.rect(0, 0, w, h);
  context.clip();
  context.fillStyle = color;
  context.fillRect(0, 0, w, h);
  context.drawImage(picture, w - iw, (h - ih) * bannerY(draft), iw, ih);
  const fade = context.createLinearGradient(w - iw, 0, w - iw * (1 - BANNER_FADE), 0);
  const [r, g, b] = rgb(color);
  // 직선으로 옅어지면 이음매가 보여서 부드러운 곡선으로 지운다.
  for (let i = 0; i <= 8; i++) fade.addColorStop(i / 8, `rgb(${r} ${g} ${b} / ${1 - (i / 8) ** 2 * (3 - (2 * i) / 8)})`);
  context.fillStyle = fade;
  // 그림의 왼쪽 끝이 반 칸 비쳐 보이지 않게 조금 넓게 덮는다.
  context.fillRect(w - iw - h * 0.01, 0, iw * BANNER_FADE + h * 0.01, h);
  context.restore();
}

/** 글자 없는 그림만. */
export function drawArt(shape: Shape, { draft, pictures }: Pick<Design, "draft" | "pictures">, width: number): HTMLCanvasElement {
  const { w, h } = SHAPES[shape];
  const { canvas, context } = canvasOf(width, (width * h) / w);
  const [cw, ch] = [canvas.width, canvas.height];
  if (shape === "poster") cover(context, pictures.portrait, cw, ch);
  else if (shape !== "banner") cover(context, pictures.landscape!, cw, ch);
  else paintBanner(context, { draft, pictures }, cw, ch);
  return canvas;
}

/** 집회장 큰 화면의 바탕. 이름과 시간은 큰 화면이 스스로 놓는다. */
export function drawHall({ pictures }: Pick<Design, "pictures">, width: number): HTMLCanvasElement {
  const { canvas, context } = canvasOf(width, (width * 9) / 16);
  cover(context, pictures.landscape!, canvas.width, canvas.height);
  return canvas;
}

/** 글자를 놓기 전에 그림의 밝기를 읽어 둔다. 짧은 변 200이면 글자 뒤의 무늬까지 충분히 보인다. */
export function groundOf(art: HTMLCanvasElement, { w, h }: { w: number; h: number }): Ground {
  const scale = 200 / 1000;
  const small = canvasOf(w * scale, h * scale);
  small.context.drawImage(art, 0, 0, small.canvas.width, small.canvas.height);
  const { data, width, height } = small.context.getImageData(0, 0, small.canvas.width, small.canvas.height);
  return (box: Box) => {
    const [x0, x1] = [Math.max(0, Math.floor(box.x0 * scale)), Math.min(width, Math.ceil(box.x1 * scale))];
    const [y0, y1] = [Math.max(0, Math.floor(box.y0 * scale)), Math.min(height, Math.ceil(box.y1 * scale))];
    const seen: number[] = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) seen.push(luminance([data[(y * width + x) * 4], data[(y * width + x) * 4 + 1], data[(y * width + x) * 4 + 2]]));
    if (seen.length === 0) return { dark: 0, light: 0 };
    seen.sort((a, b) => a - b);
    // 별이나 잎 하나쯤은 글자를 가리지 않으므로 양끝 12%는 뺀다.
    return { dark: seen[Math.floor(seen.length * 0.12)], light: seen[Math.floor(seen.length * 0.88)] };
  };
}

/** 한 모양의 글자 자리를 실제 글과 글꼴로 맞춘다. */
export function laidOut(design: Design, shape: Shape): Laid {
  const { draft, facts } = design;
  const own = (shape === "poster" ? draft.letters : draft.wideLetters)?.own === true;
  return layOut(shape, slotsOf(draft, shape), facts, draft.verse, draft.letters!.palette, measure, groundOf(drawArt(shape, design, SHAPES[shape].w / 4), SHAPES[shape]), own);
}

export function drawLetters(context: CanvasRenderingContext2D, placed: Placed[], scale: number) {
  for (const slot of placed) {
    context.save();
    context.scale(scale, scale);
    context.translate(slot.x, slot.y);
    context.rotate((slot.rotate * Math.PI) / 180);
    context.font = cssFont(slot.font, slot.weight, slot.size);
    context.textBaseline = "alphabetic";
    context.fillStyle = slot.color;
    if (slot.calm) {
      const [r, g, b] = rgb(readable(slot.color, "#ffffff", "#000000"));
      context.shadowColor = `rgb(${r} ${g} ${b} / 55%)`;
      context.shadowBlur = slot.size * 0.45 * scale;
    }
    write(context, slot);
    context.restore();
  }
}

function write(context: CanvasRenderingContext2D, slot: Placed) {
  const { size, text, tracking } = slot;
  if (slot.vertical) {
    context.textAlign = "center";
    let y = 0;
    for (const letter of text) {
      const mark = /[.,]/.test(letter);
      context.fillText(letter, mark ? size * 0.3 : 0, y + size * (mark ? 0.24 : faceOf(slot.font).up + 0.02));
      y += stackStep(letter) * size;
    }
    return;
  }
  slot.lines.forEach((line, row) => {
    const y = row * LEADING * size;
    if (!tracking) {
      context.textAlign = slot.align;
      context.fillText(line, 0, y);
      return;
    }
    // 캔버스의 letterSpacing은 Safari에 없어서 글자마다 자리를 셈한다.
    context.textAlign = "left";
    const letters = [...line];
    const width = context.measureText(line).width + tracking * size * (letters.length - 1);
    const start = slot.align === "left" ? 0 : slot.align === "right" ? -width : -width / 2;
    letters.forEach((letter, i) => context.fillText(letter, start + context.measureText(letters.slice(0, i).join("")).width + tracking * size * i, y));
  });
}

/** 완성된 한 장. `width`는 픽셀. */
export function draw(design: Design, shape: Shape, width: number, laid: Laid = laidOut(design, shape)): HTMLCanvasElement {
  const canvas = drawArt(shape, design, width);
  drawLetters(canvas.getContext("2d")!, laid.placed, canvas.width / SHAPES[shape].w);
  return canvas;
}

export function jpegUrl(canvas: HTMLCanvasElement, quality = 0.88): string {
  const url = canvas.toDataURL("image/jpeg", quality);
  if (!url.startsWith("data:image/jpeg")) throw new Error("no jpeg");
  return url;
}

export const base64Of = (url: string) => url.slice(url.indexOf(",") + 1);
