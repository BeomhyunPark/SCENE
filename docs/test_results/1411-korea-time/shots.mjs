// Screenshots for #1411 (해외 행사의 한국 시간) against Vite with VITE_API_MOCK=1. A 캄보디아 비전트립
// (Asia/Phnom_Penh, two hours behind Seoul): day 1 starts at Incheon in Korea time, the last day ends
// there. Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
// 2027-02-01 04:00 in Seoul (02:00 in Phnom Penh): between 공항 집합 and 인천 출발.
const NOW = new Date("2027-01-31T19:00:00Z");

const browser = await chromium.launch();
const sizes = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  pc: { viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 },
  narrow: { viewport: { width: 1024, height: 900 }, deviceScaleFactor: 2 },
};

async function open(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "dark" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript(() => localStorage.setItem("scene.operatorTheme", "dark"));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { schedule, operator, forms, participants } = window.sceneMock;
      operator.eventById(EVENT).timeZone = "Asia/Phnom_Penh";
      operator.eventById(EVENT).name = "2027 청년2부 캄보디아 비전트립";
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-02-01", "2027-02-04");
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      add({ day: 1, startTime: "02:30", endTime: "03:30", title: "공항 집합", place: "인천공항 1터미널", category: "MOVE", koreaTime: true });
      add({ day: 1, startTime: "05:00", endTime: "10:00", title: "인천 출발", category: "MOVE", koreaTime: true });
      add({ day: 1, startTime: "10:00", endTime: "11:30", title: "프놈펜 도착 · 숙소 이동", category: "MOVE" });
      add({ day: 1, startTime: "12:00", endTime: "13:00", title: "점심 식사", place: "숙소 식당", category: "MEAL" });
      add({ day: 1, startTime: "14:00", endTime: "17:00", title: "현지 교회 방문", category: "PROGRAM" });
      add({ day: 1, startTime: "18:00", endTime: "19:00", title: "저녁 식사", place: "숙소 식당", category: "MEAL" });
      add({ day: 1, startTime: "19:30", endTime: "21:00", title: "여는 예배", category: "WORSHIP" });
      for (const day of [2, 3]) {
        add({ day, startTime: "07:00", endTime: "08:00", title: "아침 식사", place: "숙소 식당", category: "MEAL" });
        add({ day, startTime: "09:00", endTime: "12:00", title: "오전 사역", category: "PROGRAM" });
        add({ day, startTime: "12:00", endTime: "13:30", title: "점심 식사", category: "MEAL" });
        add({ day, startTime: "14:00", endTime: "17:30", title: "오후 사역", category: "PROGRAM" });
        add({ day, startTime: "18:00", endTime: "19:00", title: "저녁 식사", category: "MEAL" });
        add({ day, startTime: "19:30", endTime: "21:00", title: "저녁 예배", category: "WORSHIP" });
      }
      // A Korea-time item in the middle of the local morning (09:00 in Seoul is 07:00 there).
      add({ day: 2, startTime: "09:00", endTime: "09:30", title: "본교회 영상 인사", category: "PROGRAM", koreaTime: true });
      add({ day: 4, startTime: "07:00", endTime: "08:00", title: "아침 식사", place: "숙소 식당", category: "MEAL" });
      add({ day: 4, startTime: "09:00", endTime: "11:30", title: "마무리 예배", category: "WORSHIP" });
      add({ day: 4, startTime: "12:00", endTime: "13:00", title: "공항 이동", category: "MOVE" });
      add({ day: 4, startTime: "14:00", endTime: "19:30", title: "프놈펜 출발", category: "MOVE" });
      add({ day: 4, startTime: "21:30", endTime: "22:00", title: "인천 도착 · 해산", place: "인천공항 1터미널", category: "MOVE", koreaTime: true });
      schedule.publishAsOtherOperator(EVENT);
      const form = forms.createForm(EVENT, OWNER, {});
      forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: "김가람" }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: "010-2222-3300" }] : [],
      );
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER },
  );
  return { ctx, page };
}

async function go(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function board(page) {
  await go(page, `/events/${EVENT}/schedule`);
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([page.getByRole("heading", { name: "일정표" }).waitFor(), enter.waitFor()]);
  if (await enter.count()) await enter.click();
  await page.getByRole("heading", { name: "일정표" }).waitFor({ timeout: 8000 });
  await page.getByText("공항 집합").first().waitFor();
  await page.waitForTimeout(600);
}

for (const size of (process.env.SIZES ?? "pc,narrow,phone").split(",")) {
  const { ctx, page } = await open(size);
  await board(page);
  const all = page.getByRole("button", { name: "행사 전체" });
  if (size !== "phone" && (await all.count())) await all.click();
  await page.locator(".timetable__block", { hasText: "공항 집합" }).first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -160));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${size}-1-first-day.png` });
  if (size !== "phone") await page.locator(".timetable__block", { hasText: "인천 도착" }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  if (size === "phone") {
    await page.getByText("2월 4일 (목)", { exact: true }).first().click();
    await page.waitForTimeout(400);
    await page.locator(".timetable__block", { hasText: "인천 도착" }).first().scrollIntoViewIfNeeded();
  }
  await page.screenshot({ path: `${outDir}/${size}-2-last-day.png` });
  if (size === "narrow") {
    await ctx.close();
    continue;
  }

  // The editor of an item in Korea time.
  await board(page);
  await page.locator(".timetable__block", { hasText: "인천 출발" }).first().click();
  await page.getByText("시간 기준").first().waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${size}-3-editor.png` });

  // AI로 만들기: rows the model wrote in Korea time come marked, and a tap switches one.
  await page.keyboard.press("Escape");
  await board(page);
  await page.getByText("AI로 만들기", { exact: true }).first().click();
  await page.locator("textarea").first().fill(
    ["1일차", "02:30~03:30 공항 집합 [한국 시간]", "05:00~10:00 인천 출발 [한국 시간]", "10:00~11:30 프놈펜 도착", "12:00~13:00 점심 식사", "4일차", "14:00~19:30 프놈펜 출발", "21:30 인천 도착 [한국 시간]"].join("\n"),
  );
  await page.getByRole("button", { name: /AI로 일정표 짜기/ }).click();
  await page.getByText("인천 도착").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${size}-4-ai-draft.png`, fullPage: size === "pc" });

  await ctx.close();
}
await browser.close();
