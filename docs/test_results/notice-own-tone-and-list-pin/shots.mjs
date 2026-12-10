// "내 말투 + 이모지" 말투 칩과 공지 목록의 고정·고정 풀기, against Vite with VITE_API_MOCK=1 (no AI is called).
// Usage: node shots.mjs <appUrl> <outDir>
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
async function go(page, path) {
  await page.evaluate((path) => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
}
for (const size of ["390", "1440"]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify(body) });
    await post("/api/v1/operator/auth/login", { userId: OWNER });
  }, { EVENT, OWNER });
  await go(page, `/events/${EVENT}/notices`);
  const enter = page.getByRole("button", { name: "들어가기" });
  const pin = page.getByRole("button", { name: "저녁 시간 변경 고정" });
  await Promise.race([pin.waitFor({ timeout: 10000 }), enter.waitFor({ timeout: 10000 })]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await page.getByText("고정 0/3").waitFor({ timeout: 10000 });
  const statuses = await page.evaluate(async ({ EVENT }) => {
    const out = [];
    for (const [title, pinned] of [["둘째 날 집회 장소 안내", true], ["준비물 다시 확인해 주세요", false], ["저녁 시간 변경", false]]) {
      const r = await fetch(`/api/v1/operator/events/${EVENT}/notices`, { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ title, body: `${title}, 자세한 건 들어와서 확인해 주세요.`, important: false, pinned, audience: [{ type: "ALL" }], publish: true }) });
      out.push(r.status);
    }
    return out;
  }, { EVENT });
  mark(`[${size}] 공지 만들기 ${statuses.join(",")}`);
  await go(page, `/events/${EVENT}`);
  await go(page, `/events/${EVENT}/notices`);
  await pin.waitFor({ timeout: 10000 });
  await page.screenshot({ path: `${outDir}/${size}-01-list.png`, fullPage: true });
  await page.getByRole("button", { name: "저녁 시간 변경 고정" }).click();
  await page.getByText("고정했어요.").waitFor();
  await page.waitForTimeout(400);
  mark(`[${size}] 목록에서 고정 → ${await page.locator(".notices__head .notices__support").textContent()}`);
  await page.screenshot({ path: `${outDir}/${size}-02-list-pinned.png`, fullPage: true });

  await go(page, `/events/${EVENT}/notices/new`);
  await page.getByLabel("제목").waitFor({ timeout: 10000 });
  await page.getByLabel("제목").fill("저녁 시간");
  await page.getByLabel("내용").fill("얘들아 저녁 6시 10분으로 바뀜!\n본관 식당에서 먹을게");
  const chips = page.getByRole("group", { name: "말투" }).getByRole("button");
  await chips.first().waitFor();
  const boxes = await chips.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent, top: Math.round(r.top) }; }));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  mark(`[${size}] 칩 ${boxes.map((b) => b.text).join(" / ")}, 줄 수: ${new Set(boxes.map((b) => b.top)).size}, 가로 넘침: ${overflow}`);
  await page.getByRole("button", { name: "내 말투 + 이모지" }).click();
  await page.getByRole("button", { name: "다듬기" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${size}-03-own-chip.png`, fullPage: true });
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
