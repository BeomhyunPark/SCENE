// #656 화면 점검 후속 캡처. VITE_API_MOCK=1 Vite(5173). 1440·390.
// 사용: node shots.mjs <outDir> <before|after> [op,opEmpty,list,apply,app]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("/opt/node-tools/node_modules/playwright/index.js");
const [outDir, prefix = "after", only] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 1000 } },
};
const browser = await chromium.launch();
const go = (page, to) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, to);
async function open(size) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  return { ctx, page };
}
async function shot(page, name, size, settle = 900) {
  await page.waitForTimeout(settle);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, fullPage: true, clip: { x: 0, y: 0, width: size, height: size === 390 ? 1400 : 1600 } });
  console.log("shot", name, size);
}
async function operatorLogin(page) {
  await page.evaluate(async (OWNER) => {
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, OWNER);
  await go(page, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(600);
}
const E = (s) => `/events/${EVENT}${s}`;
const SCREENS = {
  async op(size) {
    const { ctx, page } = await open(size);
    await page.evaluate(({ EVENT }) => {
      const { schedule, operator, demo } = window.sceneMock;
      try { demo.seedDemoRoster(40); } catch (e) { console.log(e); }
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
      schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    }, { EVENT });
    await operatorLogin(page);
    await page.evaluate(async (EVENT) => {
      const post = (data) => fetch(`/api/v1/operator/events/${EVENT}/notices`, { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify(data) });
      await post({ title: "첫날 집합 장소 안내", body: "본관 로비에서 모여요.", audience: [{ type: "ALL" }], publish: true, important: true });
      await post({ title: "준비물 안내", body: "성경, 세면도구, 개인 담요를 챙겨 주세요.", audience: [{ type: "ALL" }], publish: true });
    }, EVENT);
    for (const [name, p] of [["home", ""], ["settings", "/settings"], ["participants", "/participants"], ["summary", "/participants/summary"], ["setup", "/participants/setup"], ["schedule", "/schedule"], ["groups", "/groups"], ["rooms", "/rooms"], ["field", "/field"], ["meals", "/meals"], ["tasks", "/tasks"], ["operators", "/operators"], ["notices", "/notices"], ["history", "/history"]]) {
      await go(page, E(p));
      await shot(page, name, size);
    }
    await go(page, E("/tasks"));
    await page.waitForTimeout(700);
    const add = page.getByRole("button", { name: /업무 추가/ }).first();
    if (await add.count()) { await add.click(); await shot(page, "task-create", size); }
    await page.evaluate((E) => window.sceneMock.operator.setLifecycle(E, "ENDED", 9), EVENT);
    for (const [name, p] of [["end", "/end"], ["retro", "/retrospective"]]) { await go(page, E(p)); await shot(page, name, size); }
    if (size === 390) {
      await go(page, E("/schedule"));
      await page.waitForTimeout(700);
      await page.getByRole("button", { name: "메뉴 열기" }).click();
      await shot(page, "menu", size);
    }
    await ctx.close();
  },
  async opEmpty(size) {
    const { ctx, page } = await open(size);
    await operatorLogin(page);
    for (const [name, p] of [["participants-empty", "/participants"]]) { await go(page, E(p)); await shot(page, name, size); }
    await go(page, "/events");
    await shot(page, "event-list", size);
    await ctx.close();
  },
};
// participant screens: reuse #654's seed
const C = await import("./participant-seed.mjs");
Object.assign(SCREENS, C.screens({ open, go, shot }));
for (const [name, run] of Object.entries(SCREENS)) {
  if (only && !only.split(",").includes(name)) continue;
  for (const size of [1440, 390]) {
    try { await run(size); } catch (e) { console.log("FAIL", name, size, e.message.split("\n")[0]); }
  }
}
await browser.close();
