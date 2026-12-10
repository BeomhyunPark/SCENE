// 버튼 모양 통일 전후 캡처 (#913). Vite + VITE_API_MOCK=1, 개발 로그인으로 들어가 화면마다 앱 안에서 이동한다.
// 사용: node shots.mjs <appUrl> <outDir> [화면,화면]   · DARK=1 이면 data-theme=dark
// 방법은 docs/test_results/648-b-ops-audit/shots.mjs를 따른다. 목업 캡처이며 실제 서버 클릭 검증이 아니다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const { chromium } = pw;
const [APP, outDir, only] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const DARK = Boolean(process.env.DARK);
const theme = DARK ? "dark" : "light";
const browser = await chromium.launch();
const sizes = {
  m: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  d: { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 },
};
const SCREENS = [
  ["tasks", `/events/${EVENT}/tasks`],
  ["participants", `/events/${EVENT}/participants`],
  ["setup", `/events/${EVENT}/participants/setup`],
  ["schedule", `/events/${EVENT}/schedule`],
  ["schedule-item", "ITEM"],
  ["groups", `/events/${EVENT}/groups`],
  ["rooms", `/events/${EVENT}/rooms`],
  ["field", `/events/${EVENT}/field`],
  ["notices", `/events/${EVENT}/notices`],
  ["notice-new", `/events/${EVENT}/notices/new`],
  ["event-new", `/events/new`],
  ["event-settings", `/events/${EVENT}/settings`],
  ["org-plan", `/organization/plan`],
  ["org-members", `/organization/members`],
  ["history", `/events/${EVENT}/history`],
];
const setTheme = (page) => page.evaluate((t) => { if (t === "dark") document.documentElement.setAttribute("data-theme", "dark"); }, theme);
const want = (name) => !only || only.split(",").includes(name);
for (const [sz, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: theme });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  const height = sz === "m" ? 1600 : 1300;
  const width = sz === "m" ? 390 : 1440;
  const shot = async (name) => {
    await setTheme(page);
    await page.waitForTimeout(900);
    const full = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.screenshot({ path: `${outDir}/${name}-${theme}-${sz}.png`, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, full) } });
  };
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  if (want("login")) await shot("login");
  const itemId = await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(40); } catch (e) { console.log(e); }
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
    const id = schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", title: "집회", category: "WORSHIP" });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    return id;
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  for (const [name, p] of SCREENS) {
    if (!want(name)) continue;
    const path = p === "ITEM" ? `/events/${EVENT}/schedule/${itemId}` : p;
    await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await shot(name);
  }
  await ctx.close();
}
await browser.close();
