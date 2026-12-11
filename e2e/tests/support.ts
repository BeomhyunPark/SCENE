import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";

/** Seed owner from backend `db/seed/R__local_seed.sql` (local profile only). */
export const SEED_OWNER = "00000000-0000-4000-8000-000000000001";
/** Seed STAFF of the seed event and a MEMBER of its space (`db/seed`): an operator who is not an event Owner. */
export const SEED_STAFF = "00000000-0000-4000-8000-000000000003";
/** Double-submit CSRF: any value works when the cookie and the header match. */
const CSRF = "e2e-csrf";

export const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as const;
export const desktop = { viewport: { width: 1440, height: 900 } } as const;

export async function withCsrf(context: BrowserContext, baseURL: string): Promise<BrowserContext> {
  await context.addCookies([{ name: "XSRF-TOKEN", value: CSRF, url: baseURL }]);
  return context;
}

/**
 * Operator sign-in through the dev login route. That controller is `@Profile({"local","test"})`, so it
 * exists only because CI runs the backend on `local`; prod answers 404. Google sign-in is not used.
 */
export async function signInOperator(context: BrowserContext, baseURL: string, userId: string = SEED_OWNER): Promise<void> {
  await withCsrf(context, baseURL);
  await api(context.request, "POST", "/api/v1/operator/auth/login", { userId });
}

export async function api<T = unknown>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(path, { method, headers: { "X-XSRF-TOKEN": CSRF }, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${path} → ${res.status()} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** Date in Asia/Seoul, `offset` days from today, as YYYY-MM-DD. */
export function seoulDay(offset: number): string {
  return new Date(Date.now() + 9 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Turns the participant's QR (an inline SVG) into a Y4M clip that Chromium plays as its fake camera
 * (`--use-file-for-fake-video-capture`). The operator's field page then reads it through the real
 * getUserMedia + qr-scanner path. Drawing happens in the participant page, so nothing extra is installed.
 */
export async function writeQrCamera(page: Page, svgSelector: string, path: string): Promise<void> {
  const width = 640;
  const height = 480;
  const yuv = await page.evaluate(
    async ({ selector, width, height }) => {
      const svg = document.querySelector(selector);
      if (!svg) throw new Error(`no QR at ${selector}`);
      const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: "image/svg+xml" }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext("2d")!;
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, width, height);
      const side = 400;
      g.drawImage(img, (width - side) / 2, (height - side) / 2, side, side);
      URL.revokeObjectURL(url);
      const rgba = g.getImageData(0, 0, width, height).data;
      const out = new Uint8Array(width * height * 1.5);
      for (let i = 0; i < width * height; i += 1) {
        const r = rgba[i * 4], gr = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
        out[i] = Math.round(0.299 * r + 0.587 * gr + 0.114 * b);
      }
      out.fill(128, width * height); // grey chroma: the QR is black and white
      return Array.from(out);
    },
    { selector: svgSelector, width, height },
  );
  const frame = Buffer.from(yuv);
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`);
  const frames: Buffer[] = [header];
  for (let i = 0; i < 10; i += 1) frames.push(Buffer.from("FRAME\n"), frame);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat(frames));
}
