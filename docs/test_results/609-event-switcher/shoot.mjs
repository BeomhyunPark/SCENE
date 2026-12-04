// #609 event switcher shots (VITE_API_MOCK=1 pnpm dev on :5173). Usage: node shoot.mjs <outDir>
import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/SCENE/frontend/")("playwright");
const [outDir] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SPACE = "00000000-0000-4000-8000-000000000010";
const browser = await chromium.launch();
const runs = [["1440", { width: 1440, height: 900 }, false], ["1440c", { width: 1440, height: 900 }, true], ["phone", { width: 390, height: 844 }, false]];
for (const [label, vp, collapsed] of runs) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.addInitScript((c) => { try { if (c) localStorage.setItem("scene.operatorSidebar.collapsed", "1"); else localStorage.removeItem("scene.operatorSidebar.collapsed"); } catch {} }, collapsed);
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const ids = await page.evaluate(async ({ EVENT, OWNER, SPACE }) => {
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const made = [];
    for (const name of ["2027 겨울 수련회", "청년부 MT"]) made.push(await (await fetch(`/api/v1/operator/spaces/${SPACE}/events`, { method: "POST", headers: h, body: JSON.stringify({ name, startDate: "2027-01-15", endDate: "2027-01-17" }) })).json());
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 1);
    return made.map((e) => e.eventId);
  }, { EVENT, OWNER, SPACE });
  const go = async (p) => { await page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, p); await page.waitForTimeout(1200); };
  await go(`/events/${EVENT}/groups`);
  await page.evaluate(() => document.querySelector("[class*=mock-banner]")?.remove());
  const scope = label === "phone" ? ".operator-drawer" : ".operator-shell__sidebar";
  if (label === "phone") { await page.getByRole("button", { name: "메뉴 열기" }).first().click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: `${outDir}/after-groups-${label}.png` });
  if (label !== "1440c") {
    await page.locator(`${scope} .event-switcher__current`).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/after-open-${label}.png` });
    const hrefs = await page.locator(`${scope} .event-switcher__option`).evaluateAll((els) => els.map((e) => `${e.textContent} -> ${e.getAttribute("href")}`));
    console.log(label, hrefs);
    // real click: switch to 2027 겨울 수련회
    await page.locator(`${scope} .event-switcher__option`, { hasText: "2027 겨울 수련회" }).click();
    await page.waitForTimeout(1200);
    console.log(label, "after click url", new URL(page.url()).pathname, "drawer open:", await page.locator(".operator-drawer:not([hidden])").count());
    await page.screenshot({ path: `${outDir}/after-switched-${label}.png` });
    await go(`/events/${EVENT}`);
    console.log(label, "home leading links:", await page.locator(".operator-shell__heading a").count());
    await page.screenshot({ path: `${outDir}/after-home-${label}.png` });
  }
  await ctx.close();
}
await browser.close();
