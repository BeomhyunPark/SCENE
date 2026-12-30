import { PDF_BASE } from "../../ocrBase";
import { PHOTO_LONG_SIDE } from "../schedulePastePhotos";
import { linesOf, type PlanLine } from "./planMask";

/** One page of a PDF as it looks and what is written on it, in the pixels of `canvas`. */
export type PdfPage = { lines: PlanLine[]; draw: () => Promise<HTMLCanvasElement> };

/** A PDF that asks for a password. */
export class LockedPdf extends Error {}

/** pdf.js, loaded when the first PDF is chosen. The legacy build also runs on phones some years old. */
async function reader() {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = `${PDF_BASE}/worker.min.js`;
  return pdf;
}

/** Opens a PDF on this device and reads the text of up to `room` pages; `draw` makes the picture of one. */
export async function openPdf(file: File, room: number): Promise<{ pages: PdfPage[]; total: number; close: () => void }> {
  const pdf = await reader();
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${PDF_BASE}/cmaps/`,
    wasmUrl: `${PDF_BASE}/wasm/`,
  });
  const close = () => void task.destroy();
  try {
    const document_ = await task.promise;
    const pages: PdfPage[] = [];
    for (let number = 1; number <= Math.min(room, document_.numPages); number++) {
      const page = await document_.getPage(number);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PHOTO_LONG_SIDE / Math.max(natural.width, natural.height) });
      const { items } = await page.getTextContent();
      const pieces = items.flatMap((item) => {
        if (!("str" in item) || item.width === 0) return [];
        const [a, b, c, d, x, y] = pdf.Util.transform(viewport.transform, item.transform) as number[] as [number, number, number, number, number, number];
        const along = Math.hypot(a, b) || 1;
        const height = Math.hypot(c, d);
        const width = item.width * viewport.scale;
        // The letters stand from a little under their line to about their own height over it.
        const corners = [0, width].flatMap((w) =>
          [-0.24, 0.92].map((h) => ({ x: x + (a / along) * w + c * h, y: y + (b / along) * w + d * h })),
        );
        return height === 0
          ? []
          : [
              {
                text: item.str,
                x0: Math.min(...corners.map((at) => at.x)),
                x1: Math.max(...corners.map((at) => at.x)),
                y0: Math.min(...corners.map((at) => at.y)),
                y1: Math.max(...corners.map((at) => at.y)),
              },
            ];
      });
      pages.push({
        lines: linesOf(pieces),
        async draw() {
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          await page.render({ canvas, viewport }).promise;
          page.cleanup();
          return canvas;
        },
      });
    }
    return { pages, total: document_.numPages, close };
  } catch (error) {
    close();
    throw error instanceof Error && error.name === "PasswordException" ? new LockedPdf() : error;
  }
}
