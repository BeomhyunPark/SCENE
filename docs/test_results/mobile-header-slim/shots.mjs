// 좁은 폭 운영자 머리글 한 줄·톱니 버튼 캡처. VITE_API_MOCK=1 Vite(5173). 390·1440.
// 사용: node shots.mjs <outDir> <prefix> [extraCssFile]   (before-*: main, after-*·candidate-a: 이 브랜치)
//   extraCssFile을 주면 그 CSS를 페이지에 더해 찍는다(후보 비교용).
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("/opt/node-tools/node_modules/playwright/index.js");
const [outDir, prefix = "after", cssFile] = process.argv.slice(2);
const extraCss = cssFile ? readFileSync(cssFile, "utf8") : "";
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 1000 } },
};
// 긴 행사 이름 확인: EVENT_NAME="..." node shots.mjs . long
const NAME = process.env.EVENT_NAME || "일단행사";
// 날짜·장소 없는 행사: NO_DATES=1 node shots.mjs . nodates
const NO_DATES = process.env.NO_DATES === "1";
const sizes = cssFile ? [390] : [390, 1440];
const browser = await chromium.launch();
const go = (page, to) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, to);
for (const size of sizes) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT, NAME, NO_DATES }) => {
    const { operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(12); } catch (e) { console.log(e); }
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const ev = operator.eventById(EVENT);
    ev.name = NAME;
    if (NO_DATES) Object.assign(ev, { startDate: null, endDate: null, place: null });
  }, { EVENT, NAME, NO_DATES });
  await page.evaluate(async (OWNER) => {
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, OWNER);
  await go(page, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  if (extraCss) await page.addStyleTag({ content: extraCss });
  const screens = [["home", ""], ["participants", "/participants"], ["setup", "/participants/setup"], ["settings", "/settings"]];
  for (const [name, p] of cssFile ? screens.slice(0, 1) : screens) {
    await go(page, `/events/${EVENT}${p}`);
    await page.waitForTimeout(1000);
    const h = size === 390 ? 844 : 1000;
    await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, clip: { x: 0, y: 0, width: size, height: h } });
    if (size === 390) await page.screenshot({ path: `${outDir}/${prefix}-${name}-header-390.png`, clip: { x: 0, y: 0, width: 390, height: 120 } });
    console.log("shot", name, size);
  }
  await ctx.close();
}
await browser.close();
