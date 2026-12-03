// 보기 전환·쪽 번호 정리(claude/button-segmented)의 전·후 캡처. Vite를 VITE_API_MOCK=1로 띄우고 실행한다.
// 목업 저장소는 페이지 안에 있으므로 window.sceneMock으로 준비하고 화면 안 이동만 한다.
// Usage: node shots.mjs <appUrl> <outDir> <prefix>   (prefix: before | after)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const sizes = {
  wide: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();

async function go(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

for (const [size, options] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...options, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { schedule, operator } = window.sceneMock;
      // 쪽 번호가 보이도록 단체 행사를 한 쪽(50개)보다 많게 만든다.
      const base = operator.eventById(EVENT);
      for (let i = 1; i <= 55; i += 1) {
        operator.addEvent({ ...base, eventId: `00000000-0000-4000-8000-1${String(i).padStart(11, "0")}`, name: `수련회 준비 ${i}` });
      }
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
      schedule.seedScheduleItem(EVENT, { day: 1, startTime: "14:00", endTime: "15:00", title: "여는 예배", place: "대강당", category: "WORSHIP" });
      schedule.seedScheduleItem(EVENT, { day: 2, startTime: "09:00", endTime: "10:30", title: "말씀과 묵상", place: "대강당", category: "WORSHIP" });
      schedule.seedScheduleItem(EVENT, { day: 3, startTime: "11:00", endTime: "12:00", title: "정리 · 귀가", category: "MOVE" });
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER },
  );

  // 1. 행사 목록 쪽 번호
  await go(page, "/events");
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([page.locator(".event-list__pages").waitFor({ timeout: 10000 }), enter.waitFor({ timeout: 10000 })]).catch(() => {});
  if (await enter.count()) await enter.click();
  const pages = page.locator(".event-list__pages");
  await pages.waitFor({ timeout: 10000 });
  await pages.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${prefix}-event-list-pages-${size}.png` });
  await pages.screenshot({ path: `${outDir}/crop-${prefix}-pages-${size}.png` });
  console.log(`${prefix} ${size} pages current:`, await page.locator('.event-list__pages [aria-current="page"]').allInnerTexts());

  // 2. 일정표 보기 전환(넓은 화면에서만 보인다)
  await go(page, `/events/${EVENT}/schedule`);
  await page.getByRole("heading", { name: "일정표" }).waitFor({ timeout: 10000 });
  await page.getByText("여는 예배").first().waitFor();
  await page.waitForTimeout(400);
  const views = page.locator(".event-schedule__views");
  if (await views.count()) await views.evaluate((node) => node.scrollIntoView({ block: "center" }));
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${prefix}-schedule-${size}.png` });
  if (await views.count()) await views.screenshot({ path: `${outDir}/crop-${prefix}-schedule-${size}.png` });
  const day = page.getByRole("button", { name: "하루 보기" });
  if (await day.count()) {
    await day.click();
    await page.waitForTimeout(300);
    await views.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${outDir}/${prefix}-schedule-day-${size}.png` });
  }
  console.log(`${prefix} ${size} schedule switch buttons:`, await day.count());

  // 3. 준비 업무: 목록/월 전환과 추천 업무의 행사 유형 칩
  await go(page, `/events/${EVENT}/tasks`);
  await page.getByRole("button", { name: "월" }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  const openPanel = page.getByRole("button", { name: "추천 업무 보기" });
  if (await openPanel.count()) await openPanel.click();
  await page.getByRole("button", { name: "다른 추천도 보기" }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${prefix}-tasks-${size}.png` });
  await page.locator(".event-tasks__toolbar").screenshot({ path: `${outDir}/crop-${prefix}-tasks-toolbar-${size}.png` });
  const type = page.getByRole("button", { name: "캠프" }).first();
  if (await type.count()) {
    await type.click();
    await page.waitForTimeout(300);
  }
  await page.getByRole("button", { name: "다른 추천도 보기" }).click();
  await page.getByRole("button", { name: "공통" }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${prefix}-tasks-more-${size}.png` });
  await page.locator(".task-suggest").screenshot({ path: `${outDir}/crop-${prefix}-suggest-${size}.png` });
  await page.getByRole("button", { name: "월" }).click();
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${outDir}/${prefix}-tasks-month-${size}.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`${prefix} ${size} tasks horizontal overflow: ${overflow}`);
  await ctx.close();
}
await browser.close();
