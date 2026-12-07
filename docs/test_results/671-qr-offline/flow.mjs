// 현장 운영: 오프라인이 된 뒤 처음 누른 "QR 스캔" (#671). VITE_API_MOCK=1 pnpm dev 위에서 실행한다.
// node flow.mjs <outDir> <prefix> [block]   block: QR 읽는 코드 요청을 처음부터 막는다(미리 받지 못한 경우)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = ".", prefix = "shot", mode = ""] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const isScanner = (url) => /qr-scanner/.test(url);

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  locale: "ko-KR", timezoneId: "Asia/Seoul", permissions: ["camera"],
});
await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await context.newPage();
const log = (line) => console.log(`[${prefix}${mode ? `-${mode}` : ""}] ${line}`);
page.on("request", (r) => isScanner(r.url()) && log(`요청 ${new URL(r.url()).pathname}`));
page.on("requestfailed", (r) => isScanner(r.url()) && log(`실패 ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
if (mode === "block") await context.route((url) => isScanner(url.href), (route) => route.abort("internetdisconnected"));

await page.goto(`${APP}/`);
await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15000 }).catch(() => {});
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
log("현장 운영을 열었다(QR 스캔은 아직 누르지 않음)");

await context.setOffline(true);
log(`오프라인 전환: navigator.onLine=${await page.evaluate(() => navigator.onLine)}`);
const scan = page.getByRole("button", { name: "QR 스캔" });
await scan.click();
const region = page.getByRole("region", { name: "QR 스캔" });
await region.waitFor();
await page.waitForTimeout(2500);
const alert = region.getByRole("alert");
if (await alert.count()) {
  log(`결과: 알림 "${(await alert.innerText()).replace(/\s+/g, " ")}"`);
} else {
  const playing = await region.locator("video").evaluate((v) => !!v.srcObject && !v.paused);
  log(`결과: 알림 없음, 카메라 영상 재생=${playing}`);
}
await page.screenshot({ path: `${outDir}/${prefix}${mode ? `-${mode}` : ""}-offline-first-scan.png` });

if (await alert.count()) {
  await alert.getByRole("button", { name: "다시 시도" }).click().catch(() => log("다시 시도 버튼 없음"));
  await page.waitForTimeout(2000);
  log(`다시 시도(오프라인): ${(await region.innerText()).replace(/\s+/g, " ").slice(0, 120)}`);
}
await browser.close();
