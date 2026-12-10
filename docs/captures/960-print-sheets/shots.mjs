// 전날 인쇄본 캡처 (#960). Vite + VITE_API_MOCK=1 위에서 Playwright. 목업 캡처이며 실제 서버 클릭 검증이 아니다.
// 사용: node shots.mjs <appUrl> <outDir>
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
  d: { viewport: { width: 1440, height: 1000 } },
  m: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
for (const [sz, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo, groups, rooms } = window.sceneMock;
    demo.seedDemoRoster(40);
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁 식사", place: "식당", category: "MEAL" });
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:00", title: "개회 예배", place: "대강당", category: "WORSHIP" });
    schedule.seedScheduleItem(EVENT, { day: 2, startTime: "09:00", title: "말씀 나눔", place: "조별 모임방", category: "PROGRAM" });
    schedule.seedScheduleItem(EVENT, { day: 2, startTime: "12:00", title: "점심 식사", category: "MEAL" });
    schedule.seedScheduleItem(EVENT, { day: 3, startTime: "10:00", title: "폐회 예배", place: "대강당", category: "WORSHIP" });
    schedule.publishAsOtherOperator(EVENT);
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    const board = await (await fetch(`/api/v1/operator/events/${EVENT}/group-board`)).json();
    await fetch(`/api/v1/operator/events/${EVENT}/groups/publish`, { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ expectedBoardVersion: board.boardVersion, confirmUnassigned: true }) });
    const people = board.participants.filter((p) => p.groupId).slice(0, 12);
    const rows = [0, 1, 2].map((i) => ({
      roomId: `demo-room-${i + 1}`, name: `${301 + i}호`, locationNote: i === 0 ? "본관 3층" : i === 1 ? "본관 3층 안쪽" : "별관 2층",
      members: people.filter((_, j) => j % 3 === i).map((p) => ({ participantId: p.participantId, name: p.name, cohort: p.cohort, gender: p.gender?.label ?? null })),
    }));
    rooms.publishParticipantRooms(EVENT, rows, new Date(), false);
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  const go = (to) => page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, to);
  await go(`/events/${EVENT}/field`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/0-field-entry-${sz}.png` });
  await go(`/events/${EVENT}/print`);
  for (const [i, [key, label]] of [["groups", "조별"], ["rooms", "방별"], ["schedule", "일정표"]].entries()) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/${i + 1}-${key}-${sz}.png`, fullPage: true });
    if (sz === "d") {
      await page.emulateMedia({ media: "print" });
      await page.pdf({ path: `${outDir}/print-${key}.pdf`, format: "A4", printBackground: true });
      await page.emulateMedia({ media: "screen" });
    }
  }
  await ctx.close();
}
await browser.close();
