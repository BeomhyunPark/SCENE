import { IMAGE_BYTES_MAX } from "./template";

/**
 * 배경·로고 올리기 (#990): a PNG, JPEG or WebP becomes a data URL the template keeps inline. A big photo is scaled
 * down (long edge 2400 px is about 400 dpi on an A6 card) until it is under the server's 1.5 MB per image. PNG stays
 * PNG so a logo keeps its transparent background; SVG is never taken (it can carry script).
 */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
const LONG_EDGE = 2400;

export class ImageTooLarge extends Error {}
export class ImageUnreadable extends Error {}

export async function readImage(file: File): Promise<string> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) throw new ImageUnreadable();
  const original = await asDataUrl(file);
  if (file.size <= IMAGE_BYTES_MAX * 0.95 && file.size > 0) {
    const size = await naturalSize(original).catch(() => null);
    if (size && Math.max(size.width, size.height) <= LONG_EDGE) return original;
  }
  return shrink(original, file.type === "image/png" ? "image/png" : "image/jpeg");
}

/** A picture the page already shows (the event's poster), as a data URL a template can keep. */
export function embedImage(url: string): Promise<string> {
  return shrink(url, "image/jpeg");
}

/** Base64 length → bytes. */
export function dataUrlBytes(url: string): number {
  const comma = url.indexOf(",");
  const data = comma < 0 ? url : url.slice(comma + 1);
  return Math.floor((data.length * 3) / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
}

function asDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new ImageUnreadable()));
    reader.onerror = () => reject(new ImageUnreadable());
    reader.readAsDataURL(file);
  });
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ImageUnreadable());
    image.src = url;
  });
}

async function naturalSize(url: string): Promise<{ width: number; height: number }> {
  const image = await load(url);
  return { width: image.naturalWidth, height: image.naturalHeight };
}

async function shrink(url: string, type: "image/png" | "image/jpeg"): Promise<string> {
  const image = await load(url);
  let scale = Math.min(1, LONG_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new ImageUnreadable();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL(type, 0.88);
    if (dataUrlBytes(out) <= IMAGE_BYTES_MAX) return out;
    scale *= 0.75;
  }
  throw new ImageTooLarge();
}

/** A photo for the AI (JPEG·PNG·WebP, base64 without the `data:` prefix), scaled under 3 MB. */
export async function readPhotoForAi(file: File): Promise<{ mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string }> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) throw new ImageUnreadable();
  let url = await asDataUrl(file);
  if (dataUrlBytes(url) > 2_900_000) url = await shrink(url, "image/jpeg");
  const mediaType = url.slice(5, url.indexOf(";")) as "image/jpeg" | "image/png" | "image/webp";
  return { mediaType, data: url.slice(url.indexOf(",") + 1) };
}
