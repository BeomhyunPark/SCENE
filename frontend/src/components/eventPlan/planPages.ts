import { base64, drawMasked, toJpeg, type MaskBox } from "../schedulePastePhotos";
import type { PlanLine } from "./planMask";

/** Pages the server reads in one go, and the characters of a pasted plan. */
export const PLAN_PAGES_MAX = 20;
export const PLAN_TEXT_MAX = 30_000;

/** One page of the plan, kept as pictures: twenty canvases are more than a phone holds. */
export type PlanPage = {
  key: string;
  /** What is written on it and where. Null for a photo or a scan, whose names the operator covers. */
  lines: PlanLine[] | null;
  boxes: MaskBox[];
  width: number;
  height: number;
  /** The page as it is. Never sent; shown on this screen only. */
  source: Blob;
  sourceUrl: string;
  /** The page with its boxes: what is sent. */
  masked: Blob;
  maskedUrl: string;
};

async function cover(canvas: HTMLCanvasElement, boxes: MaskBox[]): Promise<Pick<PlanPage, "boxes" | "masked" | "maskedUrl">> {
  const copy = document.createElement("canvas");
  drawMasked(copy, canvas, boxes);
  const masked = await toJpeg(copy);
  return { boxes, masked, maskedUrl: URL.createObjectURL(masked) };
}

export async function makePage(key: string, canvas: HTMLCanvasElement, boxes: MaskBox[], lines: PlanLine[] | null): Promise<PlanPage> {
  const source = await toJpeg(canvas);
  return { key, lines, width: canvas.width, height: canvas.height, source, sourceUrl: URL.createObjectURL(source), ...(await cover(canvas, boxes)) };
}

/** The page's own picture again, to draw boxes on. */
export async function sourceCanvas(page: PlanPage): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = page.sourceUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  return canvas;
}

/** The same page with other boxes. The caller lets go of the old picture. */
export async function coverAgain(page: PlanPage, boxes: MaskBox[]): Promise<PlanPage> {
  return { ...page, ...(await cover(await sourceCanvas(page), boxes)) };
}

export function letGo(page: PlanPage): void {
  URL.revokeObjectURL(page.sourceUrl);
  URL.revokeObjectURL(page.maskedUrl);
}

export async function sentImages(pages: readonly PlanPage[]): Promise<{ mediaType: "image/jpeg"; data: string }[]> {
  return Promise.all(pages.map(async (page) => ({ mediaType: "image/jpeg" as const, data: await base64(page.masked) })));
}
