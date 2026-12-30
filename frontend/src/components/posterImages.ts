import type { PosterImages } from "../api/shareCard";
import { drawPhoto, fitLongSide } from "./schedulePastePhotos";

/** The poster as shown on the apply page: no longer than this on its long side. */
const POSTER_LONG_SIDE = 1600;
/** KakaoTalk shows a wide picture at 2:1 and cuts the middle out of anything taller. */
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 600;
/** Space above and below a tall poster on the card. */
const CARD_PAD = 24;
const QUALITY = 0.85;

/**
 * A poster file as the two JPEGs that are kept (DEC-174): the poster itself, and the 2:1 card with the
 * whole poster in the middle over a blurred, darker copy of itself, so a messenger never cuts it.
 * Throws when the browser cannot draw the file.
 */
export async function posterImages(file: File): Promise<PosterImages> {
  const drawn = await drawPhoto(file);
  try {
    const size = fitLongSide(drawn.width, drawn.height, POSTER_LONG_SIDE);
    const poster = canvasOf(size.width, size.height);
    poster.context.fillStyle = "#fff";
    poster.context.fillRect(0, 0, size.width, size.height);
    poster.context.drawImage(drawn.image, 0, 0, size.width, size.height);
    return { poster: jpeg(poster.canvas), card: jpeg(card(poster.canvas)) };
  } finally {
    drawn.close();
  }
}

/** Where the whole poster goes on the card: the full card for a 2:1 picture, else centred with a margin. */
export function cardPlace(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const ratio = width / height;
  const wide = ratio >= 1.7 && ratio <= 2.2;
  if (wide) {
    // Close enough to 2:1: fill the card, a sliver at the edges goes.
    const scale = Math.max(CARD_WIDTH / width, CARD_HEIGHT / height);
    return centred(width * scale, height * scale);
  }
  const scale = Math.min(CARD_WIDTH / width, (CARD_HEIGHT - CARD_PAD * 2) / height);
  return centred(width * scale, height * scale);
}

function centred(width: number, height: number) {
  return { x: (CARD_WIDTH - width) / 2, y: (CARD_HEIGHT - height) / 2, width, height };
}

function card(poster: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, context } = canvasOf(CARD_WIDTH, CARD_HEIGHT);
  // Shrunk to a few pixels and stretched back: a blur every browser draws (Safari has no canvas filter).
  const tiny = canvasOf(16, 8);
  const cover = Math.max(16 / poster.width, 8 / poster.height);
  const width = poster.width * cover;
  const height = poster.height * cover;
  tiny.context.imageSmoothingQuality = "high";
  tiny.context.drawImage(poster, (16 - width) / 2, (8 - height) / 2, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(tiny.canvas, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  context.fillStyle = "rgb(0 0 0 / 35%)";
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const place = cardPlace(poster.width, poster.height);
  context.drawImage(poster, place.x, place.y, place.width, place.height);
  return canvas;
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  return { canvas, context };
}

function jpeg(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL("image/jpeg", QUALITY);
  if (!url.startsWith("data:image/jpeg")) throw new Error("no jpeg");
  return url.slice(url.indexOf(",") + 1);
}
