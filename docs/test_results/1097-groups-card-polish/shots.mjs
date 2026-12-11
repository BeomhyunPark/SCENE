import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire("/home/user/SCENE/frontend/package.json")("playwright");
const [outDir, prefix] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = { 1440: { viewport: { width: 1440, height: 1000 } }, 390: { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true } };
const browser = await chromium.launch();
for (const size of Object.keys(SIZES)) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?mockGroups=40&mockGroupCount=3`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 1);
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate(({ EVENT }) => {
    const g = window.sceneMock.groups;
    const list = g.groupPeople(EVENT);
    const ids = g.readBoard(EVENT, "00000000-0000-4000-8000-000000000001").groups.map((x) => x);
    list.slice(0, 24).forEach((p, i) => { const grp = ids[i % ids.length]; g.seedAssignment(EVENT, p.participantId, { groupId: grp.groupId, name: grp.name, leader: i < ids.length }); });
  }, { EVENT });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/groups`);
  await page.waitForSelector("[data-group-card]", { timeout: 20000 });
  await page.waitForTimeout(1200);
  const card = page.locator("[data-group-card]").first();
  await card.screenshot({ path: `${outDir}/${prefix}-card-${size}.png` });
  await card.locator(".event-groups__card-head").screenshot({ path: `${outDir}/${prefix}-head-${size}.png` });
  await page.locator('[aria-label$="조 메뉴"]').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${prefix}-menu-${size}.png` });
  await page.keyboard.press("Escape");
  await page.locator(".event-groups__member input[type=checkbox]").first().check();
  await page.waitForTimeout(300);
  const bar = page.locator(".event-groups__bar");
  await bar.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${prefix}-bar-${size}.png` });
  await ctx.close();
}
await browser.close();
