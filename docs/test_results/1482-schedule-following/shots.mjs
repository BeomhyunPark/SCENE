// Screenshots for #1482 (뒤 일정 함께 미루기, DEC-171) against Vite with VITE_API_MOCK=1.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2027-01-11T01:00:00Z");
const browser = await chromium.launch();
const sizes = {
  pc: { viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const errors = [];
async function shoot(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "dark" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript(() => localStorage.setItem("scene.operatorTheme", "dark"));
  const page = await ctx.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { schedule, operator } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-02-01", "2027-02-02");
      const add = (startTime, endTime, title, category, place = null) => schedule.seedScheduleItem(EVENT, { day: 1, startTime, endTime, title, category, place });
      add("09:30", "10:30", "여는 예배", "WORSHIP", "본당");
      add("11:00", "12:00", "특강", "PROGRAM", "본당");
      add("12:00", "13:00", "점심 식사", "MEAL", "식당");
      add("13:00", "14:00", "휴식", "FREE");
      add("14:00", "16:00", "조별 활동", "GROUP");
      add("18:00", "19:00", "저녁 식사", "MEAL", "식당");
      add("19:30", "21:00", "저녁 집회", "WORSHIP", "본당");
      schedule.publishAsOtherOperator(EVENT);
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER },
  );
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/events/${EVENT}/schedule`);
  const enter = page.getByRole("button", { name: "들어가기" });
  const talk = page.getByRole("link", { name: "11:00 특강 고치기" });
  await Promise.race([talk.waitFor(), enter.waitFor()]);
  if (await enter.count()) await enter.click();
  await talk.click();
  const dialog = page.getByRole("dialog", { name: "일정 고치기" });
  await dialog.getByLabel("끝 (선택)").fill("12:30");
  const snap = async (name) => {
    await dialog.getByText(/뒤 일정/).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/${size}-${name}.png` });
  };
  await snap("1-time-changed");
  await dialog.getByText("30분씩 미루기").click();
  await snap("2-all");
  await dialog.getByText("휴식 줄이기").click();
  await snap("3-break");
  await dialog.getByRole("button", { name: "저장만" }).click();
  await page.getByRole("link", { name: "12:30 점심 식사 고치기" }).waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/${size}-4-saved.png` });
  await ctx.close();
}
await Promise.all(Object.keys(sizes).map(shoot));
await browser.close();
console.log("page errors:", errors);
