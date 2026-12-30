// Screenshots for #1489 (다른 조직 멤버의 새 교회·단체 등록, DEC-172) against Vite with VITE_API_MOCK=1.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const STAFF = "00000000-0000-4000-8000-000000000003";
const browser = await chromium.launch();
const sizes = {
  pc: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const errors = [];
async function shoot(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "dark" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript(() => localStorage.setItem("scene.operatorTheme", "dark"));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.operator);
  // The mock service worker may take a moment to control the page; until then Vite's proxy answers 502.
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  const status = await page.evaluate(async (userId) => {
    const response = await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId, email: "staff@example.com" }),
    });
    return response.status;
  }, STAFF);
  if (status !== 200) throw new Error(`login ${status}`);
  await page.evaluate(() => {
    window.history.pushState({}, "", "/events");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const enter = page.getByRole("button", { name: "들어가기" });
  await page.getByRole("heading", { name: "행사" }).or(enter).first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  const openMenu = async () => {
    if (size === "phone") await page.getByRole("button", { name: /메뉴/ }).first().click();
    await page.getByRole("button", { name: /^계정과 조직/ }).last().click();
    await page.getByRole("menu", { name: "계정과 조직" }).waitFor();
    await page.waitForTimeout(400);
  };
  await page.screenshot({ path: `${outDir}/${size}-0-list.png` });
  await openMenu();
  await page.screenshot({ path: `${outDir}/${size}-1-menu.png` });
  await page.getByRole("menuitem", { name: "새 교회·단체 등록" }).click();
  await page.getByRole("textbox", { name: "교회·단체명" }).fill("새빛교회");
  await page.getByRole("textbox", { name: "지역" }).fill("서울 강남구");
  await page.getByRole("textbox", { name: "대표 연락처" }).fill("02-123-4567");
  await page.getByRole("textbox", { name: "대표자 또는 담당 목회자 성명" }).fill("김목사");
  await page.screenshot({ path: `${outDir}/${size}-2-register.png` });
  await page.getByRole("button", { name: "교회·단체 만들기" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "권한이 있어요, 만들기" }).click();
  await page.waitForURL(/\/events$/);
  await openMenu();
  await page.screenshot({ path: `${outDir}/${size}-3-after.png` });
  await ctx.close();
}
await shoot("pc");
await shoot("phone");
await browser.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("ok");
