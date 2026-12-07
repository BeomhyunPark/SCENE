// #715: 숙소 방 카드 "•••" 메뉴의 "삭제" 색을 실제로 눌러 확인한다.
// VITE_API_MOCK=1 pnpm dev 위에서: node menu.mjs <outDir>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "."] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
for (const [name, vp, mobile] of [["desktop", { width: 1280, height: 800 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const res = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }), credentials: "include" });
    if (!res.ok) throw new Error(`login ${res.status}`);
    history.pushState({}, "", `/events/${EVENT}/rooms`);
    dispatchEvent(new PopStateEvent("popstate"));
  }, { EVENT, OWNER });
  await page.waitForTimeout(1500);
  // 방이 없으면 하나 만든다.
  if (!(await page.getByRole("button", { name: /방 메뉴$/ }).count())) {
    await page.getByRole("button", { name: "방 추가", exact: true }).first().click();
    const form = page.getByRole("form", { name: "방 만들기" });
    await form.getByLabel("방 이름").fill("302호");
    await form.getByRole("button", { name: "방 만들기" }).click();
    await page.waitForTimeout(800);
  }
  await page.getByRole("button", { name: "302호 방 메뉴" }).click();
  const del = page.getByRole("button", { name: "302호 지우기" });
  const edit = page.getByRole("button", { name: "302호 고치기" }).last();
  await del.waitFor();
  const color = (l) => l.evaluate((e) => getComputedStyle(e).color);
  console.log(name, "삭제", await color(del), "고치기", await color(edit));
  await page.getByRole("article").first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${name}-menu.png` });
  await context.close();
}
await browser.close();
