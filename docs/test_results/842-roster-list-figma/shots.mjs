// 참가현황 목록 보기 Figma 맞춤 (#842) 저장된 프로토타입 캡처. VITE_API_MOCK=1 Vite에 붙여 쓴다.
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
  await page.getByRole("grid", { name: "신청자 명단" }).or(page.getByRole("table", { name: "신청자 목록" })).waitFor();
  return { ctx, page };
}

const { ctx, page } = await open({ width: 1440, height: 1100 }, "list");
const table = page.getByRole("table", { name: "신청자 목록" });
await table.waitFor();
await page.mouse.move(0, 0);
await page.screenshot({ path: `${outDir}/1-list-1440.png` });
await table.screenshot({ path: `${outDir}/2-list-table-1440.png` });
await table.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
await table.screenshot({ path: `${outDir}/3-list-table-scrolled-right.png` });
await table.evaluate((el) => { el.scrollLeft = 0; });
const status = table.getByRole("columnheader", { name: "현재 상태" });
await status.getByRole("button").click();
await page.waitForFunction(() => document.querySelector('[role="columnheader"][aria-sort="ascending"]'));
await status.getByRole("button").click();
await page.waitForFunction(() => document.querySelector('[role="columnheader"][aria-sort="descending"]'));
await page.evaluate(() => window.scrollTo(0, 0));
await page.mouse.move(0, 0);
await page.screenshot({ path: `${outDir}/4-list-sorted-status-desc.png` });
await table.screenshot({ path: `${outDir}/4b-list-table-sorted.png` });
await page.getByRole("radio", { name: "스프레드시트" }).click();
await page.getByRole("grid", { name: "신청자 명단" }).waitFor();
await page.screenshot({ path: `${outDir}/5-sheet-same-sort.png` });
await ctx.close();

const mobile = await open({ width: 390, height: 844 }, "list");
await mobile.page.screenshot({ path: `${outDir}/6-list-390.png` });
await mobile.ctx.close();


// 스프레드시트 '현재 상태'도 같은 Status (#858 후속): 줄 간격 두 가지 모두.
{
  const sheet = await open({ width: 1440, height: 1100 }, "sheet");
  const grid = sheet.page.getByRole("grid", { name: "신청자 명단" });
  await grid.waitFor();
  await sheet.page.mouse.move(0, 0);
  await sheet.page.screenshot({ path: `${outDir}/7-sheet-status-comfortable.png` });
  await sheet.page.getByRole("radio", { name: "촘촘하게" }).click();
  await sheet.page.waitForSelector(".roster__table--compact");
  await sheet.page.mouse.move(0, 0);
  await sheet.page.screenshot({ path: `${outDir}/8-sheet-status-compact.png` });
  await sheet.ctx.close();
}
await browser.close();
