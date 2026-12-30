import { OCR_BASE } from "../ocrBase";

/**
 * Photos for 일정표 붙여넣기 (DEC-104 Follow-up 2026-12-09, #884). Each chosen photo is drawn onto a
 * canvas no longer than {@link PHOTO_LONG_SIDE} on its long side (the size Claude reads photos at). The
 * text on it is read on this device (Tesseract, English data from our own server, loaded only when a
 * photo is chosen), and every phone number or email address is painted over with a black box, by the
 * same rules as the server's `ContactMask`. Only that painted copy, as JPEG, ever leaves the device; the
 * unpainted canvas stays in memory so the operator can add or take away boxes before sending.
 */
export const PASTE_PHOTOS_MAX = 5;
export const PHOTO_LONG_SIDE = 1568;
const JPEG_QUALITY = 0.9;
/** Pixels added around a word box, so the edges of the digits do not show. */
const BOX_PAD = 4;

/** `label` is written on the box, so the AI can say whom it covers (DEC-191). */
export type MaskBox = { x: number; y: number; w: number; h: number; label?: string };

export type PastePhoto = {
  key: string;
  /** The shrunk photo before painting. Never sent; kept to repaint when boxes change. */
  source: HTMLCanvasElement;
  boxes: MaskBox[];
  mediaType: "image/jpeg";
  /** The painted copy as base64 without the `data:` prefix: what is sent. */
  data: string;
  /** Object URL of the painted copy, for the thumbnail. Revoke when the photo is replaced or removed. */
  url: string;
};

/** The shrunk size of a `width` × `height` picture: never larger than it was. */
export function fitLongSide(width: number, height: number, longSide = PHOTO_LONG_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Phone numbers and email addresses: the server's `ContactMask` pattern, plus any run of 9 or more
 * digits with dashes, dots or spaces between them (what a misread number looks like).
 */
const CONTACT =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|(?<![0-9])(?:\+82[- .]?)?0?1[016789][- .]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])|(?<![0-9])0[2-6][0-9]?[- .)]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])|(?<![0-9])1[5-9][0-9]{2}[- .]?[0-9]{4}(?![0-9])|(?<![0-9])[0-9](?:[- .]?[0-9]){8,}(?![0-9])/g;

/** "2026.08.06-08.08" is a run of digits too, and no number to call. */
const DATE = /^(?:19|20)[0-9]{2}([-. ])(?:0?[1-9]|1[0-2])\1(?:0?[1-9]|[12][0-9]|3[01])(?![0-9])/;

/**
 * Letters text readers mistake for digits, and dashes they read as other marks, one character for one
 * so positions stay put. Used only to decide what to paint, never to change what is sent.
 */
function forMatching(text: string): string {
  return text.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1").replace(/[–—−~_]/g, "-");
}

export type OcrWord = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } };

/** Boxes over the words of each line that a contact match touches. A line's words are joined by spaces. */
export function contactBoxes(lines: OcrWord[][], width: number, height: number): MaskBox[] {
  const boxes: MaskBox[] = [];
  for (const words of lines) {
    let text = "";
    const spans = words.map((word) => {
      const start = text.length;
      text += word.text + " ";
      return { word, start, end: start + word.text.length };
    });
    for (const match of forMatching(text).matchAll(CONTACT)) {
      if (DATE.test(match[0])) continue;
      const from = match.index;
      const to = from + match[0].length;
      const hit = spans.filter((span) => span.start < to && span.end > from);
      if (hit.length === 0) continue;
      const x0 = Math.max(0, Math.min(...hit.map((span) => span.word.bbox.x0)) - BOX_PAD);
      const y0 = Math.max(0, Math.min(...hit.map((span) => span.word.bbox.y0)) - BOX_PAD);
      const x1 = Math.min(width, Math.max(...hit.map((span) => span.word.bbox.x1)) + BOX_PAD);
      const y1 = Math.min(height, Math.max(...hit.map((span) => span.word.bbox.y1)) + BOX_PAD);
      boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }
  return boxes;
}

type Reader = { recognize: (image: HTMLCanvasElement) => Promise<OcrWord[][]> };
let reader: Promise<Reader> | null = null;

/** One reader for the page, made on first use. A failed start is forgotten so the next photo tries again. */
function textReader(): Promise<Reader> {
  reader ??= (async () => {
    const { createWorker, PSM } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, {
      workerPath: `${OCR_BASE}/worker.min.js`,
      corePath: `${OCR_BASE}/core`,
      langPath: `${OCR_BASE}/lang`,
      gzip: true,
    });
    // Text wherever it stands: a table or a poster is no block of lines.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    return {
      async recognize(image: HTMLCanvasElement) {
        const result = await worker.recognize(image, {}, { blocks: true });
        const lines: OcrWord[][] = [];
        for (const block of result.data.blocks ?? []) {
          for (const paragraph of block.paragraphs) {
            for (const line of paragraph.lines) lines.push(line.words.map((word) => ({ text: word.text, bbox: word.bbox })));
          }
        }
        return lines;
      },
    };
  })();
  reader.catch(() => {
    reader = null;
  });
  return reader;
}

/** Starts loading the reader early (when the operator opens the chooser), so the first photo waits less. */
export function warmTextReader(): void {
  void textReader().catch(() => undefined);
}

/** A capture this many times taller than wide is one long scroll, not a screen. */
const LONG_SCROLL = 2.5;

/**
 * Where to cut a long scroll capture, so its letters stay readable once each piece is no longer than
 * {@link PHOTO_LONG_SIDE}: pieces twice as tall as wide, each starting a little above the last one's
 * end, taller when `room` allows fewer. Anything shorter is one piece.
 */
export function pieces(width: number, height: number, room: number): { top: number; height: number }[] {
  if (room <= 1 || height <= width * LONG_SCROLL) return [{ top: 0, height }];
  const overlap = width * 0.15;
  const count = Math.min(room, Math.ceil((height - overlap) / (width * 2 - overlap)));
  const tall = (height + overlap * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => ({ top: index * (tall - overlap), height: tall }));
}

/** One chosen capture as up to `room` photos, a long scroll cut into {@link pieces}. */
export async function prepareCapture(file: File, key: string, room: number): Promise<PastePhoto[]> {
  const drawn = await drawPhoto(file);
  try {
    const out: PastePhoto[] = [];
    for (const [index, piece] of pieces(drawn.width, drawn.height, room).entries()) {
      out.push(await painted(shrink(drawn, piece), `${key}-${index}`));
    }
    return out;
  } finally {
    drawn.close();
  }
}

/** Shrinks, reads and paints one photo. Throws when the browser cannot draw it or the text cannot be read. */
export async function preparePhoto(file: File, key: string): Promise<PastePhoto> {
  const drawn = await drawPhoto(file);
  try {
    return await painted(shrink(drawn, { top: 0, height: drawn.height }), key);
  } finally {
    drawn.close();
  }
}

/** The boxes over the contacts read on `source`. */
export async function readContacts(source: HTMLCanvasElement): Promise<MaskBox[]> {
  return contactBoxes(await (await textReader()).recognize(source), source.width, source.height);
}

async function painted(source: HTMLCanvasElement, key: string): Promise<PastePhoto> {
  const boxes = await readContacts(source);
  return { key, source, boxes, mediaType: "image/jpeg", ...(await paint(source, boxes)) };
}

/** The same photo with other boxes: a new painted copy and thumbnail. The caller revokes the old URL. */
export async function repaint(photo: PastePhoto, boxes: MaskBox[]): Promise<PastePhoto> {
  return { ...photo, boxes, ...(await paint(photo.source, boxes)) };
}

/** Draws the source with the boxes filled black onto `canvas` (also used by the editor's preview). */
export function drawMasked(canvas: HTMLCanvasElement, source: HTMLCanvasElement, boxes: MaskBox[]): void {
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(source, 0, 0);
  context.fillStyle = "#000";
  for (const box of boxes) context.fillRect(box.x, box.y, box.w, box.h);
  context.fillStyle = "#fff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const { x, y, w, h, label } of boxes) {
    if (!label) continue;
    // As large as fits: the letters are as wide as they are high, the number about half.
    const size = Math.min(h * 0.86, (w * 0.96) / (label.replace(/\d/g, "").length + label.replace(/\D/g, "").length * 0.58));
    context.font = `700 ${size}px "Noto Sans KR", sans-serif`;
    context.fillText(label, x + w / 2, y + h / 2);
  }
}

export async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("no jpeg");
  return blob;
}

async function paint(source: HTMLCanvasElement, boxes: MaskBox[]): Promise<{ data: string; url: string }> {
  const canvas = document.createElement("canvas");
  drawMasked(canvas, source, boxes);
  const blob = await toJpeg(canvas);
  return { data: await base64(blob), url: URL.createObjectURL(blob) };
}

function shrink(drawn: Drawn, piece: { top: number; height: number }): HTMLCanvasElement {
  const size = fitLongSide(drawn.width, piece.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  // White under transparent PNG screenshots, so JPEG does not turn them black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(drawn.image, 0, piece.top, drawn.width, piece.height, 0, 0, size.width, size.height);
  return canvas;
}

type Drawn = { image: CanvasImageSource; width: number; height: number; close: () => void };

export async function drawPhoto(file: File): Promise<Drawn> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Safari draws some files (HEIC) through <img> only.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
