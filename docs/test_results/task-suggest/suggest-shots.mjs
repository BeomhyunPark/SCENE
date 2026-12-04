// 준비 업무 추천 (DEC-100, #620) against Vite with VITE_API_MOCK=1. The mock returns a fixed list and
// calls no AI. Setup goes through `window.sceneMock`; moves are in-app (a reload clears the mock).
// Usage: NODE_PATH=<playwright> node suggest-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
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
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.taskSuggest);
  await page.evaluate(
    async ({ OWNER }) => {
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { OWNER },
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
const list = (page) =>
  page.evaluate(async (EVENT) => (await (await fetch(`/api/v1/operator/events/${EVENT}/tasks?page=0&size=50`)).json()).items.map((t) => `${t.title}(${t.checklist.done}/${t.checklist.total}${t.dueDate ? ", " + t.dueDate : ""})`), EVENT);

for (const size of ["390", "1440"]) {
  const { ctx, page } = await open(size);
  await go(page, `/events/${EVENT}/tasks`);
  await enterIfAsked(page, page.getByRole("heading", { name: "준비 업무" }));
  await page.getByRole("button", { name: "추천 업무 보기" }).click();
  await page.getByRole("button", { name: "추천 받기" }).waitFor();
  await page.waitForTimeout(500);
  mark(`[${size}] 추천 영역: 추천 받기 버튼 있음, 업무 ${JSON.stringify(await list(page))}, 가로 넘침 ${await overflow(page)}`);
  await page.getByRole("button", { name: "추천 받기" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${size}-01-before.png`, fullPage: true });

  await page.getByRole("button", { name: "추천 받기" }).click();
  await page.getByRole("checkbox", { name: /숙소·식당 예약 확인/ }).waitFor();
  await page.waitForTimeout(400);
  mark(`[${size}] 추천 뒤: 고른 것 없음 ${(await page.getByRole("checkbox", { checked: true }).count()) === 0}, 업무 수 변화 없음 ${JSON.stringify(await list(page))}, 가로 넘침 ${await overflow(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-02-suggested.png`, fullPage: true });

  await page.getByRole("checkbox", { name: /숙소·식당 예약 확인/ }).check();
  await page.getByRole("checkbox", { name: /차량 배차/ }).check();
  await page.screenshot({ path: `${outDir}/${size}-03-picked.png`, fullPage: true });

  await page.getByRole("button", { name: "선택한 업무 추가 (2)" }).click();
  await page.getByText("업무 2개를 추가했어요.").waitFor();
  await page.waitForTimeout(500);
  mark(`[${size}] 추가 뒤 업무: ${JSON.stringify(await list(page))}`);
  await page.screenshot({ path: `${outDir}/${size}-04-added.png`, fullPage: true });

  await page.evaluate(() => (window.sceneMock.taskSuggest.taskSuggestState.mode = "failed"));
  await page.getByRole("button", { name: "추천 받기" }).click();
  await page.getByText("추천을 받지 못했어요. 직접 추가해 주세요.").waitFor();
  mark(`[${size}] 실패 줄: "${await page.getByRole("alert").first().innerText()}", 업무 수 그대로 ${(await list(page)).length}`);
  await page.screenshot({ path: `${outDir}/${size}-05-failed.png`, fullPage: true });
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
