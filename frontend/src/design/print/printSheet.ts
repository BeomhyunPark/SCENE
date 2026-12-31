import { bannerReach, canvasOf, drawLetters, laidOut, paintBanner, type Design } from "../compose";
import { rgb } from "../color";
import { SHAPES, type Placed } from "../layout";
import { inkOf, toCmyk, type Table } from "./cmyk";
import { cmykJpeg } from "./jpeg";
import { outline } from "./outline";
import { pdfOf, type Ink } from "./pdf";
import { PAPER, type PaperSize, type PrintShape } from "./sizes";
import tableUrl from "./cmyk.bin?url";

const INCH = 25.4;
/** 한 번에 그리는 줄. 여덟의 배수여야 JPEG 칸이 맞는다. */
const BAND = 256;
/** 캔버스 한 변의 한계(Firefox 32,767). */
const WIDEST = 32000;

/**
 * 한 장을 인쇄소용 PDF로. 그림은 업체가 받는 해상도로 다시 그려 인쇄 색으로 바꾸고, 글자는 외곽선으로 얹어 아무리 커도 끝이 선명하다.
 * 외곽선을 못 뽑는 글자(글꼴에 없는 기호)와 그림에 묻힌 글자의 그늘은 그림에 함께 그린다.
 */
export async function printSheet(design: Design, shape: PrintShape, size: PaperSize, scale: number): Promise<Blob> {
  const { bleed, dots } = PAPER[shape];
  const table: Table = new Uint8Array(await (await fetch(tableUrl)).arrayBuffer());
  const { w, h } = SHAPES[shape];
  const banner = shape === "banner";
  const unit = size.height / h;
  // 600×90처럼 더 긴 현수막은 그림을 그만큼 키우고, 글자는 덩어리째 늘어난 빈 자리의 가운데로 옮긴다.
  const grow = size.width / unit / w;
  const reach = banner ? bannerReach(design.pictures, size.height, grow) : size.width;
  const aside = banner ? ((grow - 1) * (size.width - reach)) / grow / 2 : 0;
  const place = (x: number, y: number): [number, number] => [banner ? x * unit + aside : (x * size.width) / w, y * unit];

  const inks: Ink[] = [];
  const drawn: Placed[] = [];
  for (const slot of laidOut(design, shape).placed) {
    const curves = await outline(slot);
    if (curves) inks.push({ curves, color: inkOf(table, rgb(slot.color)) });
    if (!curves || slot.calm) drawn.push(slot);
  }

  const px = Math.min(dots / INCH, WIDEST / (size.width + bleed * 2));
  const [wide, tall] = [Math.round((size.width + bleed * 2) * px), Math.round((size.height + bleed * 2) * px)];
  const jpeg = cmykJpeg(wide, tall, 90);
  const { context } = canvasOf(wide, BAND);
  const cmyk = new Uint8Array(wide * BAND * 4);
  for (let top = 0; top < tall; top += BAND) {
    const rows = Math.min(BAND, tall - top);
    context.setTransform(px, 0, 0, px, bleed * px, bleed * px - top);
    if (banner) paintBanner(context, design, size.width, size.height, grow);
    else paintPoster(context, design.pictures.portrait, size, bleed);
    context.setTransform(1, 0, 0, 1, (aside + bleed) * px, bleed * px - top);
    drawLetters(context, drawn, unit * px);
    const seen = context.getImageData(0, 0, wide, rows).data;
    const out = cmyk.subarray(0, wide * rows * 4);
    toCmyk(table, seen, out);
    jpeg.rows(out, rows);
    await new Promise((next) => setTimeout(next));
  }
  return pdfOf({ ...size, bleed, scale }, { jpeg: jpeg.end(), width: wide, height: tall }, inks, place);
}

function paintPoster(context: CanvasRenderingContext2D, image: HTMLImageElement, { width, height }: PaperSize, bleed: number) {
  const k = Math.max((width + bleed * 2) / image.naturalWidth, (height + bleed * 2) / image.naturalHeight);
  const [w, h] = [image.naturalWidth * k, image.naturalHeight * k];
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}
