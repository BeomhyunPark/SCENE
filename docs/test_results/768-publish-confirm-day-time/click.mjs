// #768: 일정 추가의 "저장하고 바로 공개" 확인 창 목록에 일차·시각이 붙는지 실제로 눌러 확인한다.
// VITE_API_MOCK=1 vite dev 로컬 에뮬. 사용: node click.mjs <appUrl> <outDir> <prefix>
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const [APP, outDir, prefix] = process.argv.slice(2);
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/`);
await page.waitForFunction(() => window.sceneMock?.schedule);
await page.evaluate(async ({ EVENT, OWNER }) => {
  const { schedule, operator } = window.sceneMock;
  operator.setLifecycle(EVENT, "ACTIVE", 2);
  schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
  schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", category: "MEAL" });
  schedule.seedScheduleItem(EVENT, { day: 2, startTime: "09:30", title: "오전 집회", category: "WORSHIP" });
  schedule.publishAsOtherOperator(EVENT);
  schedule.seedScheduleItem(EVENT, { day: 1, startTime: "20:00", title: "레크리에이션" }); // 다른 운영자의 미공개 새 일정
  schedule.editAsOtherOperator(EVENT, schedule.scheduleItemIds(EVENT)[1], { startTime: "09:45" }); // 미공개 바뀐 일정
  await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
}, { EVENT, OWNER });
await page.evaluate((to) => { window.history.pushState({}, "", to); window.dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/schedule`);
const enter = page.getByRole("button", { name: "들어가기" });
await Promise.race([page.getByRole("heading", { name: "일정표" }).waitFor(), enter.waitFor()]);
if (await enter.count()) await enter.click();
await page.getByRole("heading", { name: "일정표" }).waitFor();
await page.getByText("일정 추가", { exact: true }).first().click();
const form = page.getByRole("form", { name: "일정 추가" });
await form.getByLabel("시작").fill("21:00");
await form.getByLabel("제목").fill("간식");
const btn = form.getByRole("button", { name: "저장하고 바로 공개" });
// 휴대폰에서는 아래 버튼 줄이 하단 탭에 가려진다(#766 범위). 여기서는 확인 창 표기만 보므로 DOM 클릭으로 누른다.
await btn.evaluate((el) => el.click());
const dialog = page.getByRole("dialog", { name: /함께 공개돼요/ });
await dialog.waitFor();
console.log(prefix, "dialog lines:", JSON.stringify(await dialog.locator("li").allInnerTexts()));
await page.screenshot({ path: `${outDir}/${prefix}-phone-confirm-other-changes.png` });
await browser.close();
