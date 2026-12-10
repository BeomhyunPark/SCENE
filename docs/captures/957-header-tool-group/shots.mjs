// 조 편성·숙소 머리줄 도구 묶음 전후 캡처 (#957). VITE_API_MOCK=1 목업 위에서만. 실제 서버 클릭 검증이 아니다.
// 사용: node shots.mjs <appUrl> <outDir>   · 라이트/다크 × 1440/390. 구역 머리줄(board-head)과 참가 현황 툴바만 잘라 찍는다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const { chromium } = pw;
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const sizes = {
  m: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  d: { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 },
};
for (const theme of ["light", "dark"]) for (const [sz, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: theme });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  const go = (to) => page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, to);
  const shot = async (name, selector) => {
    await page.evaluate((t) => { if (t === "dark") document.documentElement.setAttribute("data-theme", "dark"); }, theme);
    await page.waitForTimeout(700);
    const el = page.locator(selector).first();
    await el.scrollIntoViewIfNeeded();
    await el.screenshot({ path: `${outDir}/${name}-${theme}-${sz}.png` });
  };
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(40); } catch (e) { console.log(e); }
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  // 참가 현황 툴바(겉모양이 바뀌면 안 된다)
  await go(`/events/${EVENT}/participants`);
  await page.waitForTimeout(900);
  await shot("participants", ".roster__bar");
  // 숙소: 방이 없을 때(자동 배정이 안 보여 방 추가만 남는다) → 방이 생긴 뒤
  await go(`/events/${EVENT}/rooms`);
  await page.waitForTimeout(900);
  await shot("rooms-empty", ".event-groups__board-head");
  await page.evaluate(async (E) => {
    const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    for (let i = 1; i <= 4; i += 1) await fetch(`/api/v1/operator/events/${E}/rooms`, { method: "POST", headers: h, body: JSON.stringify({ name: `${100 + i}호`, capacity: 6 }) });
  }, EVENT);
  await go(`/events/${EVENT}/groups`);
  await page.waitForTimeout(500);
  await go(`/events/${EVENT}/rooms`);
  await page.waitForTimeout(900);
  await shot("rooms", ".event-groups__board-head");
  // 조 편성: 조 추가를 눌러 조를 만든 뒤(편성 초기화가 보인다)
  await go(`/events/${EVENT}/groups`);
  await page.waitForTimeout(900);
  await shot("groups-empty", ".event-groups__board-head");
  const add = page.getByRole("button", { name: "조 추가" }).first();
  if (await add.count()) { await add.click(); await page.waitForTimeout(500); await add.click(); await page.waitForTimeout(700); }
  await shot("groups", ".event-groups__board-head");
  await ctx.close();
}
await browser.close();
