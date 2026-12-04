// 숙소 "자동 배정"(DEC-101) 화면. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir>
// 목업: 1조(김하늘·윤가은)를 공개하고 방 4개(301·303 남 2명, 302·304 여 2명)를 만든 뒤 누르기 전·후를 찍는다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();

async function open(size) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-10T03:00:00Z"));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const { operator, groups } = window.sceneMock;
    // 방 목업은 sceneMock에 없어 Vite가 앱과 같은 모듈을 그대로 준다.
    const rooms = await import("/src/mocks/roomBoardStore.ts");
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const people = groups.groupPeople(EVENT);
    const id = (name, cohort) => people.find((p) => p.name === name && p.cohort === cohort).participantId;
    const g = groups.seedGroup(EVENT, "1조");
    groups.moveAsOtherOperator(EVENT, id("김하늘", "94"), g);
    groups.moveAsOtherOperator(EVENT, id("윤가은", "97"), g);
    groups.publish(EVENT, OWNER, { expectedBoardVersion: 3, confirmUnassigned: true });
    rooms.seedRooms(EVENT, 4, 2);
  }, { EVENT, OWNER });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/rooms`);
  await page.getByRole("button", { name: "자동 배정" }).waitFor({ timeout: 30000 });
  return { ctx, page };
}

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true });
}

for (const size of [1440, 390]) {
  const { ctx, page } = await open(size);
  await shot(page, `${size}-1-before`);
  await page.getByRole("button", { name: "자동 배정" }).click();
  await page.getByText(/명을 방에 넣었어요/).waitFor({ timeout: 10000 });
  await shot(page, `${size}-2-after`);
  await ctx.close();
}
await browser.close();
