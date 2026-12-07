// 진행 중 행사 홈에 "회고" 링크가 없고, 주소로 직접 열면 안내가 맞는지 (#714). VITE_API_MOCK=1 Vite 대상.
// Usage: NODE_PATH=<playwright> node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const mark = (l) => { log.push(l); console.log(l); };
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
    window.history.pushState({}, "", `/events/${EVENT}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, { EVENT, OWNER });
  const enter = page.getByRole("button", { name: "들어가기" });
  const badge = page.locator(".event-home__badge");
  await Promise.race([badge.waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await badge.waitFor({ timeout: 10000 });
  mark(`[${size}] 진행 중 홈 배지: ${await badge.textContent()}, "회고" 링크 수: ${await page.getByRole("link", { name: "회고", exact: true }).count()}`);
  await page.screenshot({ path: `${outDir}/${size}-01-running-home.png`, fullPage: true });
  await page.evaluate((EVENT) => {
    window.history.pushState({}, "", `/events/${EVENT}/retrospective`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, EVENT);
  await page.getByText("행사를 종료한 뒤에 회고를 쓸 수 있어요.").waitFor({ timeout: 10000 });
  mark(`[${size}] 주소로 직접 연 회고: "행사를 종료한 뒤에 회고를 쓸 수 있어요." 표시, "다시 연 행사" 문구 수: ${await page.getByText("다시 연 행사").count()}`);
  await page.screenshot({ path: `${outDir}/${size}-02-retrospective-direct.png`, fullPage: true });
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
