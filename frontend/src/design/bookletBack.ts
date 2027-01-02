import { COVER_HEIGHT as H, COVER_WIDTH as W, darkFoot } from "../booklet/coverArt";
import { readsOn } from "./color";
import { canvasOf, cover, groundOf, jpegUrl, sizeOf, type Picture, type Pictures } from "./compose";

/** 행사 디자인으로 저장할 수 있는 그림의 크기(1.5MB)를 base64 길이로. */
const URL_MAX = 1_900_000;
/** 그림을 견주어 볼 때의 크기. */
const [SMALL_W, SMALL_H] = [32, 45];
/** 이보다 다르면(0~255의 평균) 앞표지를 그대로 두고 이어 그린 것이 아니다. */
const SAME_MAX = 32;
const TONE_MAX = 48;

/**
 * 책자 뒤표지: 앞표지의 그림이 등을 지나 이어진다 (DEC-190 §15). AI가 펼친 표지를 그렸으면 그 왼쪽 절반이고, 없거나 앞표지와 맞지
 * 않으면 글자 없는 포스터 그림을 거울처럼 뒤집는다. 어느 쪽이든 접히는 선에서 앞표지와 만난다.
 */
export function bookletBack({ portrait, cover: spread }: Pick<Pictures, "portrait" | "cover">): string {
  const { canvas, context } = canvasOf(W, H);
  const gap = spread && toneGap(thumb(portrait, 0, 1), thumb(spread, 0.5, 1));
  if (spread && gap) {
    const own = sizeOf(spread);
    const width = (own.w / 2) * Math.max(H / own.h, W / (own.w / 2));
    context.drawImage(spread, 0, 0, own.w / 2, own.h, W - width, 0, width, H);
    const half = context.getImageData(W / 2, 0, W / 2, H);
    meet(half, gap);
    context.putImageData(half, W / 2, 0);
  } else {
    context.save();
    context.translate(W, 0);
    context.scale(-1, 1);
    cover(context, portrait, W, H);
    context.restore();
  }
  calmFoot(canvas, context);
  const small = [0.86, 0.76, 0.64].map((quality) => () => jpegUrl(canvas, quality));
  return small.map((make) => make()).find((url) => url.length < URL_MAX) ?? jpegUrl(canvas, 0.5);
}

/** 그림의 가로 `from`~`to`(0~1)를 작게. */
function thumb(picture: Picture, from: number, to: number): Uint8ClampedArray {
  const { w, h } = sizeOf(picture);
  // 한 번에 줄이면 사이 색을 건너뛰므로 나눠 줄인다.
  const big = canvasOf(SMALL_W * 8, SMALL_H * 8);
  big.context.drawImage(picture, w * from, 0, w * (to - from), h, 0, 0, big.canvas.width, big.canvas.height);
  const middle = canvasOf(SMALL_W * 2, SMALL_H * 2);
  middle.context.drawImage(big.canvas, 0, 0, middle.canvas.width, middle.canvas.height);
  const { context } = canvasOf(SMALL_W, SMALL_H);
  context.drawImage(middle.canvas, 0, 0, SMALL_W, SMALL_H);
  return context.getImageData(0, 0, SMALL_W, SMALL_H).data;
}

type Tone = [number, number, number];

/** 접히는 선에서 앞표지(`front`)가 AI가 다시 그린 앞표지(`painted`)보다 얼마나 밝은지, 높이마다. 둘이 다른 그림이면 null. */
export function toneGap(front: ArrayLike<number>, painted: ArrayLike<number>): Tone[] | null {
  let apart = 0;
  for (let at = 0; at < front.length; at++) if (at % 4 !== 3) apart += Math.abs(front[at] - painted[at]);
  if (apart / (SMALL_W * SMALL_H * 3) > SAME_MAX) return null;
  const rows = Array.from({ length: SMALL_H }, (_, y) => [0, 1, 2].map((c) => [0, 1].reduce((sum, x) => sum + front[(y * SMALL_W + x) * 4 + c] - painted[(y * SMALL_W + x) * 4 + c], 0) / 2) as Tone);
  // 높이마다 튀지 않게 위아래 둘씩과 섞는다.
  return rows.map((_, y) => {
    const near = rows.slice(Math.max(0, y - 2), y + 3);
    return [0, 1, 2].map((c) => Math.max(-TONE_MAX, Math.min(TONE_MAX, near.reduce((sum, row) => sum + row[c], 0) / near.length))) as Tone;
  });
}

/** 오른쪽 끝(접히는 선)의 색을 앞표지에 맞춘다. 왼쪽으로 갈수록 그대로 둔다. */
export function meet({ data, width, height }: Pick<ImageData, "data" | "width" | "height">, gap: readonly Tone[]) {
  for (let y = 0; y < height; y++) {
    const at = Math.max(0, Math.min(gap.length - 1, ((y + 0.5) / height) * gap.length - 0.5));
    const [above, below] = [gap[Math.floor(at)], gap[Math.ceil(at)]];
    const tone = above.map((v, c) => v + (below[c] - v) * (at % 1));
    for (let x = 0; x < width; x++) {
      const much = ((x + 1) / width) ** 2;
      for (let c = 0; c < 3; c++) data[(y * width + x) * 4 + c] += tone[c] * much;
    }
  }
}

/** 교회 이름이 놓이는 왼쪽 아래가 복잡하면 은은하게 가라앉힌다. 접히는 선까지는 닿지 않는다. */
function calmFoot(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const dark = darkFoot(canvas);
  const reads = readsOn(groundOf(canvas, { w: 1000, h: 1419 })({ x0: 80, x1: 560, y0: 1270, y1: 1345 }));
  if (reads(dark ? "#ffffff" : "#111111") >= 4.5) return;
  const tone = dark ? "0 0 0" : "255 255 255";
  context.save();
  context.translate(W * 0.28, H * 0.925);
  context.scale(W * 0.62, H * 0.13);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (let i = 0; i <= 6; i++) glow.addColorStop(i / 6, `rgb(${tone} / ${0.7 * (1 - (i / 6) ** 2 * (3 - (2 * i) / 6))})`);
  context.fillStyle = glow;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}
