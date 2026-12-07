// 조 편성 · 신청 취소 목록 확인 (#672). Vite + VITE_API_MOCK=1. 사용: node click.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/opt/node-tools/node_modules/playwright/index.js");
const [APP, out] = process.argv.slice(2);
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
for (const [sz, opts] of Object.entries({ d: { viewport: { width: 1440, height: 1000 } }, m: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } })) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.groups);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const { groups, operator, demo } = window.sceneMock;
    demo.seedDemoRoster(10);
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const g = groups.seedGroup(EVENT, "1조");
    const p = groups.groupPeople(EVENT)[0];
    groups.moveAsOtherOperator(EVENT, p.participantId, g);
    groups.withdrawFromBoard(EVENT, p.participantId);
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}/groups`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/groups/);
  const list = page.getByRole("list", { name: "신청 취소" });
  await list.waitFor();
  console.log(sz, "row:", (await list.innerText()).replace(/\n/g, " "), "| buttons:", await list.getByRole("button").count());
  await list.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/withdrawn-after-${sz}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
