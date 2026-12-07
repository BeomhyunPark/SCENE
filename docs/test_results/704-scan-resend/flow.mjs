// 현장 운영: 오프라인에서 QR을 스캔한 뒤 연결됐을 때 스캔 칸 (#704). VITE_API_MOCK=1 pnpm dev 위에서 실행한다.
// node flow.mjs <outDir> <prefix>
// 1) 목업 참가자 "한지우"의 체크인 QR을 그려 가짜 카메라 영상(Y4M)으로 만든다.
// 2) 현장 운영을 열고 오프라인으로 바꾼 뒤 "QR 스캔"을 눌러 그 QR을 읽힌다 → "오프라인이에요".
// 3) 다시 온라인으로 바꾸고 위 안내와 스캔 칸을 캡처한다.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = ".", prefix = "shot"] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const NAME = "한지우";
const VIDEO = resolve(outDir, ".qr-camera.y4m");
const log = (line) => console.log(`[${prefix}] ${line}`);
const contextOptions = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  locale: "ko-KR", timezoneId: "Asia/Seoul", permissions: ["camera"],
};

async function openApp(browser) {
  const context = await browser.newContext(contextOptions);
  await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15000 }).catch(() => {});
  return { context, page };
}

// 1) QR → Y4M (e2e/tests/support.ts writeQrCamera와 같은 방식)
{
  const browser = await chromium.launch();
  const { page } = await openApp(browser);
  const { width, height, yuv } = await page.evaluate(async ({ EVENT, NAME }) => {
    const store = await import("/src/mocks/checkInStore.ts");
    const { qrPath } = await import("/src/components/qrPath.ts");
    const person = store.seededParticipants().find((item) => item.name === NAME);
    const { size, d } = qrPath(store.checkInCodeFor(EVENT, person.participantId));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}"/></svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const width = 640, height = 480, side = 400;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, width, height);
    g.drawImage(img, (width - side) / 2, (height - side) / 2, side, side);
    const rgba = g.getImageData(0, 0, width, height).data;
    const out = new Uint8Array(width * height * 1.5);
    for (let i = 0; i < width * height; i += 1) out[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    out.fill(128, width * height);
    return { width, height, yuv: Array.from(out) };
  }, { EVENT, NAME });
  const frame = Buffer.from(yuv);
  const parts = [Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < 10; i += 1) parts.push(Buffer.from("FRAME\n"), frame);
  writeFileSync(VIDEO, Buffer.concat(parts));
  await browser.close();
}

// 2) 오프라인 스캔 → 3) 연결
const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${VIDEO}`],
});
const { context, page } = await openApp(browser);
await page.evaluate(async ({ EVENT, OWNER }) => {
  const ops = await import("/src/mocks/operatorStore.ts");
  ops.setLifecycle(EVENT, "ACTIVE", 2);
  const res = await fetch("/api/v1/operator/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
    body: JSON.stringify({ userId: OWNER }), credentials: "include",
  });
  if (!res.ok) throw new Error(`login ${res.status}`);
  history.pushState({}, "", `/events/${EVENT}/field`);
  dispatchEvent(new PopStateEvent("popstate"));
}, { EVENT, OWNER });
await page.getByRole("list", { name: "체크인 명단" }).waitFor({ timeout: 15000 });
await page.waitForTimeout(1500);

await context.setOffline(true);
log(`오프라인 전환: navigator.onLine=${await page.evaluate(() => navigator.onLine)}`);
await page.getByRole("button", { name: "QR 스캔" }).click();
const region = page.getByRole("region", { name: "QR 스캔" });
await region.getByText("오프라인이에요").waitFor({ timeout: 15000 }).catch(async (e) => { await page.screenshot({ path: `${outDir}/debug.png` }); log(await region.innerText()); throw e; });
const text = async (locator) => (await locator.innerText()).replace(/\s+/g, " ").trim();
log(`오프라인 스캔 칸: ${await text(region.locator(".event-field__scan-result-slot"))}`);
await page.screenshot({ path: `${outDir}/${prefix}-1-offline-scan.png` });

await context.setOffline(false);
log(`온라인 전환: navigator.onLine=${await page.evaluate(() => navigator.onLine)}`);
await page.waitForTimeout(3000);
const notice = page.locator(".event-field").getByText(/체크인했어요/).first();
log(`위 안내: ${(await notice.count()) ? await text(notice) : "(없음)"}`);
log(`연결 뒤 스캔 칸: ${await text(region.locator(".event-field__scan-result-slot"))}`);
await page.screenshot({ path: `${outDir}/${prefix}-2-after-reconnect.png`, fullPage: true });
await browser.close();
