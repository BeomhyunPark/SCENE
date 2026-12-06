// B 운영 화면 전수 점검 캡처 (#648). Vite + VITE_API_MOCK=1, 개발 로그인으로 들어가 화면마다 앱 안에서 이동한다.
// 사용: node shots.mjs <appUrl> <outDir> [화면,화면]  · DARK=1 이면 data-theme=dark. playwright 경로는 환경에 맞게 바꾼다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("/opt/node-tools/node_modules/playwright/index.js");
const [APP, outDir, only] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const sizes = {
  m: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  d: { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 },
};
const SCREENS = [
  ["schedule", `/events/${EVENT}/schedule`],
  ["schedule-paste", `/events/${EVENT}/schedule/paste`],
  ["schedule-item", "ITEM"],
  ["groups", `/events/${EVENT}/groups`],
  ["rooms", `/events/${EVENT}/rooms`],
  ["meals", `/events/${EVENT}/meals`],
  ["field", `/events/${EVENT}/field`],
  ["notices", `/events/${EVENT}/notices`],
  ["notice-new", `/events/${EVENT}/notices/new`],
  ["tasks", `/events/${EVENT}/tasks`],
  ["notifications", `/events/${EVENT}/notifications`],
  ["history", `/events/${EVENT}/history`],
  ["retro", `/events/${EVENT}/retrospective`],
];
for (const [sz, opts] of Object.entries(sizes)) {
  for (const seed of ["full", "empty"]) {
    const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: process.env.DARK ? "dark" : "light" });
    await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("ERR", e.message));
    await page.goto(`${APP}/`);
    await page.waitForFunction(() => window.sceneMock?.schedule);
    const itemId = await page.evaluate(async ({ EVENT, OWNER, seed }) => {
      const { schedule, operator, demo } = window.sceneMock;
      let id = null;
      if (seed === "full") {
        try { demo.seedDemoRoster(40); } catch (e) { console.log(e); }
        operator.setLifecycle(EVENT, "ACTIVE", 2);
        schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
        id = schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
        schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", title: "집회", category: "WORSHIP" });
      }
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
      return id;
    }, { EVENT, OWNER, seed });
    await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/\/events\//);
    await page.waitForTimeout(800);
    for (const [name, p] of SCREENS) {
      if (only && !only.split(",").includes(name)) continue;
      if (name === "schedule-item" && !itemId) continue;
      if (name === "retro") await page.evaluate((E) => window.sceneMock.operator.setLifecycle(E, "ENDED", 9), EVENT);
      const path = p === "ITEM" ? `/events/${EVENT}/schedule/${itemId}` : p;
      await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
      if (process.env.DARK) await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${outDir}/${name}-${seed}-${sz}.png`, fullPage: true, clip: { x: 0, y: 0, width: sz === "m" ? 390 : 1440, height: sz === "m" ? 1500 : 2200 } });
    }
    await ctx.close();
  }
}
await browser.close();
