import { assetBytes } from "../../api/client";
import { bannerPart, canvasOf, cover, drawLetters, laidOut, paintBanner, roomy, sizeOf, type Design, type Picture } from "../compose";
import { rgb } from "../color";
import { SHAPES, type Placed } from "../layout";
import { inkOf, type Table } from "./cmyk";
import { enlarge } from "./enlarge/enlarge";
import type { InkAsk } from "./ink.worker";
import { outline } from "./outline";
import { pdfOf, type Ink } from "./pdf";
import { PAPER, type PaperSize, type PrintShape } from "./sizes";
import tableUrl from "./cmyk.bin?url";

const INCH = 25.4;
/** 한 번에 그리는 줄. 여덟의 배수여야 JPEG 칸이 맞는다. */
const BAND = 256;
/** 캔버스 한 변의 한계(Firefox 32,767)와, JPG로 받는 업체의 한 변 한계(오프린트미 20,000). */
const WIDEST = 32_000;
const JPG_WIDEST = 20_000;
/** 큰 캔버스를 못 쓰는 기기(iPhone)에서 그릴 수 있는 점의 수. */
const SMALL = 16_000_000;
const JPG_DOTS = { banner: 100, poster: 300 } as const;

/** 인쇄할 때 쓰는 큰 그림으로 바꾼 디자인. 못 키우는 기기에서는 받은 그림 그대로다. */
export async function enlarged(design: Design, shape: PrintShape, onProgress: (done: number) => void, signal: AbortSignal): Promise<Design> {
  const { pictures } = design;
  // 더 긴 현수막은 그림을 더 키워 쓰므로 보이는 세로 구간이 이보다 좁다.
  const [top, bottom] = shape === "poster" ? [0, 1] : bannerPart(design);
  const large = (picture: Picture, part: [number, number]) => enlarge(picture, part, onProgress, signal);
  try {
    if (shape === "poster") return { ...design, pictures: { ...pictures, portrait: await large(pictures.portrait, [0, 1]) } };
    if (!pictures.banner) return { ...design, pictures: { ...pictures, landscape: await large(pictures.landscape!, [top, bottom]) } };
    // 보이는 띠만 남겨야 iPhone의 캔버스에 담긴다. 띠만 남겨도 `bannerY`가 가리키는 자리는 그대로다.
    const { w, h } = sizeOf(pictures.banner);
    const band = canvasOf(w, h * (bottom - top));
    band.context.drawImage(pictures.banner, 0, -h * top);
    return { ...design, pictures: { ...pictures, banner: await large(band.canvas, [0, 1]) } };
  } catch (error) {
    if (signal.aborted) throw error;
    return design;
  }
}

type Plan = { unit: number; grow: number; letters: Placed[]; place: (x: number, y: number) => [number, number] };

function planOf(design: Design, shape: PrintShape, size: PaperSize): Plan {
  const { w, h } = SHAPES[shape];
  const unit = size.height / h;
  const { placed } = laidOut(design, shape);
  if (shape === "poster") return { unit, grow: 1, letters: placed, place: (x, y) => [(x * size.width) / w, y * unit] };
  const grow = size.width / unit / w;
  return { unit, grow, letters: spread(placed, grow), place: (x, y) => [x * unit, y * unit] };
}

/** 이보다 가까이 나란히 놓인 글은 한 덩이다. */
const BESIDE = 200;

/** 600×90처럼 더 긴 현수막은 그림이 그만큼 커진다. 글자는 크기를 지키고, 덩이마다 그림에서 놓여 있던 자리로 옮긴다. */
export function spread(placed: Placed[], grow: number): Placed[] {
  const groups: { x0: number; x1: number }[] = [];
  for (const { box } of [...placed].sort((a, b) => a.box.x0 - b.box.x0)) {
    const last = groups.at(-1);
    if (last && box.x0 - last.x1 < BESIDE) last.x1 = Math.max(last.x1, box.x1);
    else groups.push({ x0: box.x0, x1: box.x1 });
  }
  return placed.map((slot) => {
    const { x0, x1 } = groups.find((group) => slot.box.x0 >= group.x0 && slot.box.x1 <= group.x1)!;
    const aside = ((x0 + x1) / 2) * (grow - 1);
    return { ...slot, x: slot.x + aside, box: { ...slot.box, x0: slot.box.x0 + aside, x1: slot.box.x1 + aside } };
  });
}

/** `px`는 1mm의 점 수, `top`은 이 띠가 시작하는 줄. */
function paint(context: CanvasRenderingContext2D, design: Design, shape: PrintShape, size: PaperSize, plan: Plan, letters: Placed[], bleed: number, px: number, top: number) {
  context.setTransform(px, 0, 0, px, 0, -top);
  if (shape === "banner") paintBanner(context, design, size.width, size.height, plan.grow);
  else cover(context, design.pictures.portrait, size.width + bleed * 2, size.height + bleed * 2);
  context.setTransform(1, 0, 0, 1, bleed * px, bleed * px - top);
  drawLetters(context, letters, plan.unit * px);
}

/**
 * 한 장을 인쇄소용 PDF로. 그림은 업체가 받는 해상도로 다시 그려 인쇄 색으로 바꾸고, 글자는 외곽선으로 얹어 아무리 커도 끝이 선명하다.
 * 외곽선을 못 뽑는 글자(글꼴에 없는 기호)와 그림에 묻힌 글자의 그늘은 그림에 함께 그린다.
 */
export async function printPdf(design: Design, shape: PrintShape, size: PaperSize, scale: number, signal: AbortSignal): Promise<Blob> {
  const { bleed, dots } = PAPER[shape];
  const table: Table = await assetBytes(tableUrl, signal);
  const plan = planOf(design, shape, size);
  const inks: Ink[] = [];
  const drawn: Placed[] = [];
  for (const slot of plan.letters) {
    const curves = await outline(slot);
    if (curves) inks.push({ curves, color: inkOf(table, rgb(slot.color)) });
    if (!curves || slot.calm) drawn.push(slot);
  }

  const [w, h] = [size.width + bleed * 2, size.height + bleed * 2];
  const px = Math.min(dots / INCH, WIDEST / w);
  const [width, height] = [Math.round(w * px), Math.round(h * px)];
  const { context } = canvasOf(width, Math.min(BAND, height));
  const ink = inkWorker(signal);
  try {
    ink.send({ table, width, height });
    for (let top = 0; top < height; top += BAND) {
      const rows = Math.min(BAND, height - top);
      paint(context, design, shape, size, plan, drawn, bleed, px, top);
      const rgba = context.getImageData(0, 0, width, rows).data;
      // 띠 하나를 다 셈한 뒤에 다음 띠를 보낸다. 쌓아 두면 한꺼번에 600MB가 된다.
      await ink.ask({ rgba, rows }, [rgba.buffer]);
    }
    const { parts } = (await ink.ask({ end: true })) as { parts: Uint8Array[] };
    return pdfOf({ ...size, bleed, scale }, { jpeg: parts, width, height }, inks, plan.place);
  } finally {
    ink.stop();
  }
}

function inkWorker(signal: AbortSignal) {
  const worker = new Worker(new URL("./ink.worker.ts", import.meta.url), { type: "module" });
  const send = (ask: InkAsk, move: Transferable[] = []) => worker.postMessage(ask, move);
  return {
    send,
    ask: (ask: InkAsk, move?: Transferable[]) =>
      new Promise<unknown>((done, fail) => {
        if (signal.aborted) return fail(signal.reason);
        worker.onmessage = ({ data }) => done(data);
        worker.onerror = (event) => fail(new Error(event.message || "ink worker"));
        send(ask, move);
      }),
    stop: () => worker.terminate(),
  };
}

/** PDF를 받지 않는 업체와 화면에 올릴 때 쓰는 JPG. 여백 없이 실제 크기의 해상도를 적어 둔다. */
export async function printJpg(design: Design, shape: PrintShape, size: PaperSize): Promise<Blob> {
  const full = Math.min(JPG_DOTS[shape] / INCH, JPG_WIDEST / size.width);
  const px = roomy(size.width * full, size.height * full) ? full : Math.min(full, Math.sqrt(SMALL / size.width / size.height));
  const { canvas, context } = canvasOf(size.width * px, size.height * px);
  const plan = planOf(design, shape, size);
  paint(context, design, shape, size, plan, plan.letters, 0, px, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  if (!blob) throw new Error("no jpeg");
  return dotted(new Uint8Array(await blob.arrayBuffer()), Math.round(px * INCH));
}

/** 캔버스가 만든 JPEG은 해상도 칸이 비어 있다. */
export function dotted(jpeg: Uint8Array<ArrayBuffer>, dots: number): Blob {
  const jfif = jpeg[2] === 0xff && jpeg[3] === 0xe0;
  if (jfif) jpeg.set([1, dots >> 8, dots & 255, dots >> 8, dots & 255], 13);
  return new Blob([jpeg], { type: "image/jpeg" });
}
