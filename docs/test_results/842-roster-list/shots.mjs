// 참가현황 명단 보기 방식 (#842) 저장된 프로토타입 클릭 캡처. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const go = (page, path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

async function open(viewport, layout) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  if (layout) await ctx.addInitScript((value) => localStorage.setItem("scene.roster.layout", value), layout);
  const page = await ctx.newPage();
  page.on("pageerror", (error) => console.log("pageerror", error.message));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.demo && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    window.sceneMock.demo.seedDemoRoster(40, EVENT);
  }, { EVENT });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  await go(page, `/events/${EVENT}/participants`);
  await page.getByRole("grid", { name: "신청자 명단" }).or(page.getByRole("list", { name: "신청자 목록" })).waitFor();
  return { ctx, page };
}

const { ctx, page } = await open({ width: 1440, height: 900 });
await page.getByRole("radio", { name: "스프레드시트로 보기" }).click();
await page.getByRole("grid", { name: "신청자 명단" }).waitFor();
await page.screenshot({ path: `${outDir}/1-sheet.png` });
await page.getByRole("radio", { name: "목록으로 보기" }).click();
await page.getByRole("list", { name: "신청자 목록" }).waitFor();
await page.screenshot({ path: `${outDir}/2-list.png` });
await page.getByRole("button", { name: /^미도착/ }).click();
await page.getByRole("searchbox").fill("김");
await page.screenshot({ path: `${outDir}/3-list-filtered.png` });
await ctx.close();

const mobile = await open({ width: 390, height: 844 }, "list");
await mobile.page.screenshot({ path: `${outDir}/4-list-mobile.png` });
await mobile.ctx.close();
await browser.close();
