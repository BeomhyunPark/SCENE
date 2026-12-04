// 조직 menu (#625) on the mock server (VITE_API_MOCK=1 pnpm dev).
// Usage: node capture.mjs <outDir> <appUrl> <before|after>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir, APP, mode] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const OWNER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000005";
const desk = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const runs =
  mode === "before"
    ? [
        ["1440-settings", desk, OWNER, "/settings"],
        ["1440-members", desk, OWNER, "/members"],
        ["1440-settings-member", desk, MEMBER, "/settings"],
        ["390-members", phone, OWNER, "/members"],
      ]
    : [
        ["1440-organization", desk, OWNER, "/organization"],
        ["1440-organization-members", desk, OWNER, "/organization/members"],
        ["1440-organization-member", desk, MEMBER, "/organization"],
        ["390-organization", phone, OWNER, "/organization"],
        ["390-drawer", phone, OWNER, "/organization", true],
      ];
const browser = await chromium.launch();
for (const [label, opts, user, path, drawer] of runs) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?next=%2Fevents`);
  await page.locator("#dev-user").click();
  await page.getByRole("option", { name: "직접 입력" }).click();
  await page.getByLabel("사용자 id").fill(user);
  await page.getByRole("button", { name: "들어가기" }).click();
  await page.waitForURL(/\/events/);
  await page.evaluate((p) => {
    history.pushState({}, "", p);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await page.addStyleTag({ content: ".mock-banner{display:none!important}" });
  await page.waitForTimeout(2500);
  if (drawer) {
    await page.locator('.operator-bottom-nav__item:has-text("전체 메뉴")').first().click();
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: `${outDir}/${label}.png` });
  await ctx.close();
}
await browser.close();
