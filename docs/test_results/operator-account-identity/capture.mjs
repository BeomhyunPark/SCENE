// Operator menu account/organization block (#606) on the mock server (VITE_API_MOCK=1 pnpm dev).
// Usage: node capture.mjs <outDir> [popover]. With "popover", adds a second organization and opens the menu.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "before", mode = ""] = process.argv.slice(2);
const popover = mode === "popover";
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SECOND = "00000000-0000-4000-8000-0000000000b2";
const browser = await chromium.launch();
const runs = [
  ["1440", { viewport: { width: 1440, height: 900 } }, false, false],
  ["1440-collapsed", { viewport: { width: 1440, height: 900 } }, true, false],
  ["390-drawer", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, false, false],
];
if (popover) {
  runs.push(["1440-open", { viewport: { width: 1440, height: 900 } }, false, true]);
  runs.push(["1440-collapsed-open", { viewport: { width: 1440, height: 900 } }, true, true]);
  runs.push(["390-drawer-open", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, false, true]);
}
for (const [label, opts, collapsed, open] of runs) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.addInitScript((c) => { try { if (c) localStorage.setItem("scene.operatorSidebar.collapsed", "1"); } catch {} }, collapsed);
  await page.goto(`${APP}/login?next=%2Fevents`);
  if (popover) {
    await page.waitForFunction(() => window.sceneMock?.operator, null, { timeout: 20000 });
    await page.evaluate(({ SECOND, OWNER }) => {
      window.sceneMock.operator.addSpace(SECOND, "지구촌교회 드림공동체 청년2부");
      window.sceneMock.operator.addMembership(SECOND, OWNER, "MEMBER");
    }, { SECOND, OWNER });
  }
  await page.getByLabel("이메일 (선택)").fill("owner@example.com");
  await page.getByRole("button", { name: "들어가기" }).click();
  await page.waitForURL(/\/events/);
  await page.waitForSelector(".operator-shell__title");
  // The mock-data banner (mock server only) pushes the sidebar bottom off screen; hide it for the capture.
  await page.addStyleTag({ content: ".mock-banner{display:none!important}" });
  await page.waitForTimeout(2500);
  const scope = label.includes("drawer") ? ".operator-drawer__panel" : ".operator-shell__sidebar";
  if (label.includes("drawer")) {
    await page.locator(".operator-shell__menu-button:visible, .operator-bottom-nav__item:has-text(\"전체 메뉴\")").first().click();
    await page.waitForTimeout(400);
  }
  if (open) {
    await page.locator(`${scope} .operator-account__trigger`).click();
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: `${outDir}/${label}.png` });
  await ctx.close();
}
await browser.close();
