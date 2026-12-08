// 행사 목록을 묶인 목록으로 (#788). VITE_API_MOCK=1 pnpm dev 위에서 mock 행사를 채워 캡처한다.
// Usage: NODE_PATH=<playwright> node list-shots.mjs <appUrl> <outDir> <prefix>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const SPACE = "00000000-0000-4000-8000-000000000010";
const OWNER = "00000000-0000-4000-8000-000000000001";
const EVENTS = [
  ["겨울 수련회", "ACTIVE", "2026-12-20", "2026-12-22", "양평 수양관"],
  ["청년부 신년 모임", "DRAFT", "2027-01-09", "2027-01-09", "본당 2층"],
  ["일단행사", "DRAFT", null, null, null],
  ["ㅂㄷㄹㅂㄹㄷ", "DRAFT", null, null, null],
  ["가을 야외예배", "ENDED", "2026-10-23", "2026-10-24", "남한산성"],
  ["여름 캠프", "ENDED", "2026-07-28", "2026-07-30", "강원 홍천"],
  ["제주 비전 트립", "ENDED", null, null, null],
];
const browser = await chromium.launch();
const sizes = {
  "390": { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  "1440": { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};
for (const size of ["390", "1440"]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.operator);
  await page.evaluate(async ({ OWNER, SPACE, EVENTS }) => {
    await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId: OWNER }),
    });
    window.sceneMock.operator.eventById("00000000-0000-4000-8000-000000000020").lifecycleStatus = "ENDED";
    for (const [name, lifecycleStatus, startDate, endDate, place] of EVENTS) {
      window.sceneMock.operator.addEvent({ eventId: crypto.randomUUID(), spaceId: SPACE, name, lifecycleStatus, lifecycleVersion: 0, startDate, endDate, place, eventType: null });
    }
    window.history.pushState({}, "", "/events");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, { OWNER, SPACE, EVENTS });
  const enter = page.getByRole("button", { name: "들어가기" });
  const first = page.getByRole("link", { name: /겨울 수련회/ });
  await Promise.race([first.waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await first.waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  const heights = await page.$$eval(".event-list__row", (rows) => rows.map((r) => Math.round(r.getBoundingClientRect().height)));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`[${prefix} ${size}] 행 높이 ${JSON.stringify(heights)}, 가로 넘침 ${overflow}`);
  await page.screenshot({ path: `${outDir}/${size}-${prefix}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
