// 공지 다듬기 (DEC-099, #599) against Vite with VITE_API_MOCK=1. The mock returns a fixed rewrite; it
// calls no AI. Setup goes through `window.sceneMock`, moves are in-app (a reload clears the mock).
// Usage: NODE_PATH=<playwright> node polish-shots.mjs <appUrl> <outDir>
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

async function open(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { schedule, operator } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      add({ day: 1, startTime: "14:00", endTime: "15:00", title: "여는 예배", place: "본당", category: "WORSHIP" });
      add({ day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
      add({ day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "본당", category: "WORSHIP" });
      schedule.publishAsOtherOperator(EVENT);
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

async function enterIfAsked(page, ready) {
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([ready.waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await ready.waitFor({ timeout: 10000 });
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const noticeCount = (page) =>
  page.evaluate(async (EVENT) => (await (await fetch(`/api/v1/operator/events/${EVENT}/notices?status=DRAFT,PUBLISHED`)).json()).items.length, EVENT);
const fields = async (page) => ({ title: await page.getByLabel("제목").inputValue(), body: await page.getByLabel("내용").inputValue() });

for (const size of ["390", "1440"]) {
  // 1. Phone path: 저장하고 바로 공개 + 공지도 올리기 → the change draft → 다듬기 → 되돌리기 → 다듬기 → 발행.
  {
    const { ctx, page } = await open(size);
    await go(page, `/events/${EVENT}/schedule`);
    await enterIfAsked(page, page.getByRole("heading", { name: "일정표" }));
    await page.getByText("여는 예배").first().waitFor();
    await page.getByRole("link", { name: "18:00 저녁 고치기" }).click();
    await page.getByRole("heading", { name: "일정 고치기" }).waitFor();
    await page.getByRole("button", { name: "10분 미루기" }).click();
    await page.getByLabel("장소 (선택)").fill("본관 식당");
    await page.getByRole("checkbox", { name: /공지도 올리기/ }).check();
    await page.getByRole("button", { name: "저장하고 바로 공개" }).click();
    await page.getByLabel("제목").waitFor();
    await page.getByRole("button", { name: "다듬기" }).waitFor();
    await page.waitForTimeout(400);
    const before = await fields(page);
    mark(`[${size}] 일정 공개 뒤 공지 쓰기: 제목 "${before.title}", 내용 "${before.body}"`);
    await page.screenshot({ path: `${outDir}/${size}-01-draft-with-polish.png`, fullPage: true });

    await page.getByRole("button", { name: "다듬기" }).click();
    await page.getByText("다듬은 글로 바꿨어요.").waitFor();
    await page.waitForTimeout(400);
    const after = await fields(page);
    mark(`[${size}] 다듬기 뒤: 제목 "${after.title}"\n내용:\n${after.body}`);
    mark(`[${size}] 공유 문구:\n${await page.locator(".notice-polish__share .notice-text").innerText()}`);
    mark(`[${size}] 이때 공지 수 ${await noticeCount(page)} (저장·발행 없음), 가로 넘침 ${await overflow(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-02-polished.png` });
    await page.locator(".notice-polish__share").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${outDir}/${size}-02b-share-text.png` });

    await page.getByRole("button", { name: "되돌리기" }).click();
    const undone = await fields(page);
    mark(`[${size}] 되돌리기 뒤 원문과 같음: ${undone.title === before.title && undone.body === before.body}`);
    await page.screenshot({ path: `${outDir}/${size}-03-undone.png` });

    await page.getByRole("button", { name: "다듬기" }).click();
    await page.getByText("다듬은 글로 바꿨어요.").waitFor();
    await page.getByRole("button", { name: "발행" }).click();
    await page.getByRole("heading", { name: "일정이 바뀌었어요" }).waitFor();
    await page.waitForTimeout(500);
    mark(`[${size}] 발행 뒤 공지 상세, 공지 수 ${await noticeCount(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-04-published.png`, fullPage: true });
    await ctx.close();
  }
  // 2. A notice typed on the phone that cannot be polished (the mock fails on "실패").
  {
    const { ctx, page } = await open(size);
    await go(page, `/events/${EVENT}/notices/new`);
    await enterIfAsked(page, page.getByLabel("제목"));
    await page.getByLabel("제목").fill("내일 아침");
    await page.getByLabel("내용").fill("내일 아침 7시 식당 (실패 확인용)");
    await page.getByRole("button", { name: "다듬기" }).click();
    await page.getByRole("alert").waitFor();
    mark(`[${size}] 실패 줄: "${await page.getByRole("alert").innerText()}", 내용 그대로: ${(await page.getByLabel("내용").inputValue()) === "내일 아침 7시 식당 (실패 확인용)"}`);
    await page.screenshot({ path: `${outDir}/${size}-05-failed.png` });
    await ctx.close();
  }
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
