/**
 * Photos for 일정표 붙여넣기 (DEC-104 Follow-up 2026-12-09, #884). Each chosen photo is drawn onto a
 * canvas no longer than {@link PHOTO_LONG_SIDE} on its long side and sent as JPEG: the size Claude reads
 * photos at, a few hundred KB, and the same type whatever the phone gave (HEIC included, where the
 * browser can draw it). Nothing is uploaded or kept until "표로 만들기".
 */
export const PASTE_PHOTOS_MAX = 5;
export const PHOTO_LONG_SIDE = 1568;
const JPEG_QUALITY = 0.9;

export type PastePhoto = {
  key: string;
  mediaType: "image/jpeg";
  /** base64 without the `data:` prefix. */
  data: string;
  /** Object URL of the shrunk photo, for the thumbnail. Revoke when the photo is removed. */
  url: string;
};

/** The shrunk size of a `width` × `height` picture: never larger than it was. */
export function fitLongSide(width: number, height: number, longSide = PHOTO_LONG_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Throws when the browser cannot draw the file. */
export async function shrinkPhoto(file: File, key: string): Promise<PastePhoto> {
  const source = await draw(file);
  const size = fitLongSide(source.width, source.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  // White under transparent PNG screenshots, so JPEG does not turn them black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(source.image, 0, 0, size.width, size.height);
  source.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("no jpeg");
  return { key, mediaType: "image/jpeg", data: await base64(blob), url: URL.createObjectURL(blob) };
}

type Drawn = { image: CanvasImageSource; width: number; height: number; close: () => void };

async function draw(file: File): Promise<Drawn> {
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

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
