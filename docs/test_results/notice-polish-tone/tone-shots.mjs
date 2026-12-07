// 공지 다듬기 말투 고르기 (#608, DEC-099 10) against Vite with VITE_API_MOCK=1. The mock returns a fixed
// rewrite and calls no AI. Usage: NODE_PATH=<playwright> node tone-shots.mjs <appUrl> <outDir>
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
for (const size of ["390", "1440"]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId: OWNER }),
    });
    window.history.pushState({}, "", `/events/${EVENT}/notices/new`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, { EVENT, OWNER });
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([page.getByLabel("제목").waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await page.getByLabel("제목").waitFor({ timeout: 10000 });
  await page.getByLabel("제목").fill("저녁 시간");
  await page.getByLabel("내용").fill("저녁 6시 10분으로 바뀜. 본관 식당.");
  await page.getByRole("group", { name: "말투" }).waitFor();
  const chips = page.getByRole("group", { name: "말투" }).getByRole("button");
  const boxes = await chips.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent, top: Math.round(r.top), right: Math.round(r.right) }; }));
  const oneRow = new Set(boxes.map((b) => b.top)).size === 1;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  mark(`[${size}] 칩 ${boxes.map((b) => b.text).join(" / ")}, 한 줄: ${oneRow}, 가장 오른쪽 ${Math.max(...boxes.map((b) => b.right))}px, 가로 넘침: ${overflow}`);
  await page.getByRole("button", { name: "다듬기" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${size}-01-chips.png`, fullPage: true });
  await page.getByRole("button", { name: "친근하게" }).click();
  await page.getByRole("button", { name: "다듬기" }).click();
  await page.getByText("다듬은 글로 바꿨어요.").waitFor();
  await page.waitForTimeout(400);
  mark(`[${size}] 친근하게로 다듬은 뒤 내용:\n${await page.getByLabel("내용").inputValue()}`);
  await page.screenshot({ path: `${outDir}/${size}-02-friendly-polished.png`, fullPage: true });
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
