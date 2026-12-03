// C7 (#572) against Vite with VITE_API_MOCK=1. Mock stores live in the page: the event and items are
// seeded through `window.sceneMock` and the app moves with in-app navigation (a full reload would clear
// the mock and the login). Clock: 12:40 on day 1 in Seoul.
// Usage: NODE_PATH=<playwright> node c7-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2027-01-22T03:40:00Z");
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

const browser = await chromium.launch();
const sizes = {
  "390": { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  "1440": { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 },
};

async function open(size, { pendingChanges }) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER, pendingChanges }) => {
      const { schedule, operator } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      const setup = add({ day: 1, startTime: "13:00", endTime: "14:00", title: "본당 세팅", place: "본당", category: "OTHER", audience: "STAFF", description: "담당 김하늘" });
      add({ day: 1, startTime: "14:00", endTime: "15:00", title: "여는 예배", place: "본당", category: "WORSHIP" });
      const walk = add({ day: 1, startTime: "16:00", endTime: "17:00", title: "산책", place: "호숫가", category: "FREE" });
      add({ day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
      const night = add({ day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "본당", category: "WORSHIP" });
      add({ day: 2, startTime: "09:00", endTime: "10:30", title: "말씀과 묵상", place: "본당", category: "WORSHIP" });
      schedule.publishAsOtherOperator(EVENT);
      if (pendingChanges) {
        // What another operator changed during the retreat, not yet published.
        schedule.editAsOtherOperator(EVENT, night, { startTime: "20:00", endTime: "22:00", place: "대강당" });
        schedule.editAsOtherOperator(EVENT, setup, { startTime: "12:30" });
        add({ day: 1, startTime: "16:00", endTime: "17:00", title: "레크리에이션", place: "운동장", category: "PROGRAM" });
        schedule.deleteScheduleItem(EVENT, walk, OWNER, new URL("http://mock/?expectedVersion=1"));
      }
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER, pendingChanges },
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
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await page.getByRole("heading", { name: "일정표" }).waitFor({ timeout: 10000 });
  await page.getByText("여는 예배").first().waitFor();
  await page.waitForTimeout(600);
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const noticeCount = (page) =>
  page.evaluate(async (EVENT) => (await (await fetch(`/api/v1/operator/events/${EVENT}/notices?status=DRAFT,PUBLISHED`)).json()).items.length, EVENT);

for (const size of ["1440", "390"]) {
  // 1. The board's 공개 dialog: "공지도 올리기" → notice editor with the draft → 발행.
  {
    const { ctx, page } = await open(size, { pendingChanges: true });
    await board(page);
    await page.getByRole("button", { name: "공개", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "일정표를 공개할까요?" });
    await dialog.waitFor();
    const choice = dialog.getByRole("checkbox", { name: /공지도 올리기/ });
    mark(`[${size}] 공개 확인 창: '공지도 올리기' 기본 ${await choice.isChecked() ? "켬" : "끔"}`);
    await choice.check();
    await page.screenshot({ path: `${outDir}/${size}-01-publish-dialog.png` });
    await dialog.getByRole("button", { name: "공개", exact: true }).click();
    await page.getByLabel("제목").waitFor();
    await page.waitForTimeout(400);
    const lead = await page.locator(".notice-form__from-schedule").innerText();
    const body = await page.getByLabel("내용").inputValue();
    mark(`[${size}] 공지 쓰기 화면 위 줄: "${lead}"`);
    mark(`[${size}] 제목 "${await page.getByLabel("제목").inputValue()}", 대상 전체 ${await page.getByRole("radio", { name: "전체" }).isChecked()}`);
    mark(`[${size}] 내용:\n${body}`);
    mark(`[${size}] 운영진 항목 '본당 세팅'이 내용에 있음: ${body.includes("본당 세팅")}, 이때 공지 수 ${await noticeCount(page)} (자동 발행·저장 없음), 가로 넘침 ${await overflow(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-02-notice-draft.png`, fullPage: true });
    await page.getByRole("button", { name: "발행" }).click();
    await page.getByRole("heading", { name: "일정 변경 안내" }).waitFor();
    await page.waitForTimeout(600);
    mark(`[${size}] 발행 뒤 공지 상세, 공지 수 ${await noticeCount(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-03-notice-published.png`, fullPage: true });
    await ctx.close();
  }
  // 2. The phone path: 저장하고 바로 공개 in the item editor with "공지도 올리기".
  {
    const { ctx, page } = await open(size, { pendingChanges: false });
    await board(page);
    await page.getByRole("link", { name: "18:00 저녁 고치기" }).click();
    await page.getByRole("heading", { name: "일정 고치기" }).waitFor();
    await page.getByRole("button", { name: "10분 미루기" }).click();
    await page.getByLabel("장소 (선택)").fill("본관 식당");
    await page.getByRole("checkbox", { name: /공지도 올리기/ }).check();
    await page.getByRole("checkbox", { name: /공지도 올리기/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${outDir}/${size}-04-item-editor.png` });
    await page.getByRole("button", { name: "저장하고 바로 공개" }).click();
    await page.getByLabel("제목").waitFor();
    await page.waitForTimeout(400);
    mark(`[${size}] 저장하고 바로 공개 → 공지 쓰기: "${await page.locator(".notice-form__from-schedule").innerText()}"`);
    mark(`[${size}] 내용:\n${await page.getByLabel("내용").inputValue()}`);
    await page.screenshot({ path: `${outDir}/${size}-05-item-notice-draft.png`, fullPage: true });
    await ctx.close();
  }
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
