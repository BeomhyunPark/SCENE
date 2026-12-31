import { rgb } from "./color";
import { SHAPES, type Shape } from "./layout";
import { canvasOf, drawArt, drawLetters, laidOut, type Design } from "./compose";
import { outline } from "./outline";
import { pdfOf, type Ink, type Sheet } from "./pdf";

/** 바탕 그림의 촘촘함. 포스터는 가까이서, 현수막은 멀리서 본다. */
const DOTS = { near: 300, far: 80 } as const;
const INCH = 25.4;

/**
 * 한 장을 인쇄소용 PDF로. 그림은 여백까지 넓혀 깔고 글자는 외곽선으로 얹는다. 외곽선이 없는 글자와, 그림에 묻혀 그늘을 깔아 준 글자의
 * 그늘은 그림 쪽에 그린다.
 */
export async function printSheet(design: Design, shape: Shape, sheet: Sheet): Promise<Uint8Array> {
  const unit = sheet.width / SHAPES[shape].w;
  const dots = (sheet.width > 1000 ? DOTS.far : DOTS.near) / INCH;
  const { canvas, context } = canvasOf((sheet.width + sheet.bleed * 2) * dots, (sheet.height + sheet.bleed * 2) * dots);
  const art = drawArt(shape, design, canvas.width);
  // 여백을 뺀 자리와 여백까지의 비율이 조금 달라 가운데를 맞춰 덮는다.
  const cover = Math.max(1, canvas.height / art.height);
  context.drawImage(art, (canvas.width - art.width * cover) / 2, (canvas.height - art.height * cover) / 2, art.width * cover, art.height * cover);

  const inks: Ink[] = [];
  context.translate(sheet.bleed * dots, sheet.bleed * dots);
  for (const slot of laidOut(design, shape).placed) {
    const curves = await outline(slot);
    if (curves) inks.push({ curves, color: rgb(slot.color) as [number, number, number] });
    if (!curves || slot.calm) drawLetters(context, [slot], unit * dots);
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  if (!blob) throw new Error("no jpeg");
  return pdfOf(sheet, { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }, inks, unit);
}
