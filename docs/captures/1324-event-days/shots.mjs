// 띄엄띄엄 날짜 캡처 (#1324). 목업 서버(VITE_API_MOCK=1 vite)에서 1월 9~10일 행사를 만들고, 행사 설정에서
// "+ 날짜 더하기"로 17일을 붙인 뒤 일정표·행사 목록과 새 행사 만들기를 찍는다.
// 사용: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, out] = process.argv.slice(2);
const OWNER = "00000000-0000-4000-8000-000000000001";
const SPACE = "00000000-0000-4000-8000-000000000010";
const browser = await chromium.launch();

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
  await page.goto(`${APP}/login`);
  await page.waitForTimeout(1500);
  const eventId = await page.evaluate(async ({ OWNER, SPACE }) => {
    const csrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? "";
    const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": decodeURIComponent(csrf) };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const made = await (await fetch(`/api/v1/operator/spaces/${SPACE}/events`, { method: "POST", headers: h,
      body: JSON.stringify({ name: "겨울 제자훈련", eventType: "WORKSHOP", startDate: "2027-01-09", endDate: "2027-01-10", place: "본당" }) })).json();
    await fetch(`/api/v1/operator/events/${made.eventId}/features/schedule`, { method: "PUT", headers: h });
    return made.eventId;
  }, { OWNER, SPACE });
  return { ctx, page, eventId };
}

async function go(page, path) {
  await page.evaluate((path) => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
}

for (const [tag, w, h] of [["pc", 1440, 960], ["phone", 390, 844]]) {
  const { ctx, page, eventId } = await open(w, h);
  await go(page, `/events/${eventId}/settings`);
  const add = page.getByRole("button", { name: "+ 날짜 더하기" });
  await add.waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  await add.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${tag}-1-settings-period.png` });
  await add.click();
  await page.getByRole("button", { name: "1월 17일" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${tag}-2a-calendar.png` });
  await add.click();
  await page.getByRole("button", { name: "17일 (일) 빼기" }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${tag}-2-settings-added.png` });
  await page.getByRole("button", { name: "저장" }).first().click();
  await page.getByText("저장했어요.").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  await go(page, `/events/${eventId}/schedule`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${tag}-3-schedule.png` });
  await go(page, `/events`);
  await page.getByText("겨울 제자훈련").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${tag}-4-event-list.png` });
  await go(page, `/events/new`);
  await page.getByRole("button", { name: "수련회" }).first().click();
  await page.locator("#event-start-picker").fill("2027-02-25");
  await page.locator("#event-end-picker").fill("2027-02-27");
  await page.getByRole("button", { name: "+ 날짜 더하기" }).waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${tag}-5-create-retreat.png` });
  await ctx.close();
}
await browser.close();
