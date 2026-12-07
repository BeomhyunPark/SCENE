// #711 일정 고치기: 아래 고정 영역 높이 측정 + 캡처 (VITE_API_MOCK=1). Usage: NODE_PATH=<playwright> node shots.mjs <appUrl> <outDir> <tag>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, tag] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date("2027-01-22T03:40:00Z"));
await page.goto(`${APP}/`);
await page.waitForFunction(() => window.sceneMock?.schedule);
await page.evaluate(async ({ EVENT, OWNER }) => {
  const { schedule, operator } = window.sceneMock;
  operator.setLifecycle(EVENT, "ACTIVE", 2);
  schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
  schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
  schedule.publishAsOtherOperator(EVENT);
  await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
}, { EVENT, OWNER });
await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/schedule`);
const enter = page.getByRole("button", { name: "들어가기" });
const head = page.getByRole("heading", { name: "일정표" });
await Promise.race([head.waitFor(), enter.waitFor()]);
if (await enter.count()) { await page.getByLabel("시드 사용자").click(); await page.getByRole("option", { name: "Local owner" }).click(); await enter.click(); }
await head.waitFor({ timeout: 10000 });
await page.getByRole("link", { name: "18:00 저녁 고치기" }).click();
await page.getByRole("heading", { name: "일정 고치기" }).waitFor();
const m = await page.evaluate(() => {
  const bar = document.querySelector(".event-schedule__actions").getBoundingClientRect();
  const nav = [...document.querySelectorAll("nav")].map((n) => n.getBoundingClientRect()).filter((r) => r.bottom >= innerHeight - 1 && r.height > 0).map((r) => r.height);
  return { barHeight: Math.round(bar.height), barTop: Math.round(bar.top), navHeight: nav[0] ?? 0, viewport: innerHeight };
});
console.log(tag, JSON.stringify(m), "covered≈", m.viewport - m.barTop, "px of", m.viewport);
await page.screenshot({ path: `${outDir}/390-${tag}-open.png` });
await page.getByRole("button", { name: "이 일정 지우기" }).scrollIntoViewIfNeeded();
await page.screenshot({ path: `${outDir}/390-${tag}-scrolled.png` });
await browser.close();
