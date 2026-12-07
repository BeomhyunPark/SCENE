// #706: 390px 현장 운영의 거르기 칩·"확인 HH:MM" 칩 크기를 재고 실제로 눌러 본다.
// VITE_API_MOCK=1 pnpm dev 위에서: node chips.mjs <outDir> <prefix>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = ".", prefix = "shot"] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await context.newPage();
await page.goto(`${APP}/`);
await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15000 }).catch(() => {});
await page.evaluate(async ({ EVENT, OWNER }) => {
  const ops = await import("/src/mocks/operatorStore.ts");
  const checks = await import("/src/mocks/checkInStore.ts");
  ops.setLifecycle(EVENT, "ACTIVE", 2);
  const people = checks.seededParticipants();
  checks.seedCheckIn(EVENT, people[0].participantId);
  const res = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }), credentials: "include" });
  if (!res.ok) throw new Error(`login ${res.status}`);
  history.pushState({}, "", `/events/${EVENT}/field`);
  dispatchEvent(new PopStateEvent("popstate"));
}, { EVENT, OWNER });
await page.getByRole("list", { name: "체크인 명단" }).waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
const box = async (loc) => { const b = await loc.boundingBox(); return `${Math.round(b.width)}×${Math.round(b.height)}`; };
const filters = page.locator(".event-field__filter");
console.log("filters", await filters.count());
for (let i = 0; i < await filters.count(); i++) console.log(" ", (await filters.nth(i).innerText()).replace(/\s+/g, " "), await box(filters.nth(i)));
const read = page.locator(".event-field__read");
console.log("read", await read.innerText(), await box(read));
// 실제 누르기: 칩 가운데, 위·아래 끝 쪽(box 안쪽 2px)을 눌러 켜지는지 본다.
for (const name of ["미도착", "도착 예정", "도착", "전체"]) {
  const chip = page.locator(".event-field__filter", { hasText: new RegExp(`^${name}`) }).first();
  if (!(await chip.count())) { console.log("tap", name, "없음(이 상태에서는 칩이 보이지 않음)"); continue; }
  const b = await chip.boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + 2);
  console.log("tap", name, "pressed =", await chip.getAttribute("aria-pressed"));
}
await page.screenshot({ path: `${outDir}/${prefix}-390-chips.png`, clip: { x: 0, y: 0, width: 390, height: 420 } });
await browser.close();
