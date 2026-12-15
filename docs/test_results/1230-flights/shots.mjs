// 항공편 배정(#1230, DEC-134): 비전트립 목업 행사에 갈 때 차량·갈 때 항공편·올 때 항공편을 넣고, 배정판·추가 창·참가자 홈을
// PC(1440×900)와 휴대폰(iPhone 13)에서 찍는다. VITE_API_MOCK=1 pnpm dev --port 5187 위에서 돌린다.
// Usage: node shots.mjs [outDir]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const [outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5187";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";

const browser = await chromium.launch();

async function setup(context) {
  await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await context.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.rides && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const m = window.sceneMock;
      m.demo.seedDemoRoster(18);
      const event = m.operator.eventById(EVENT);
      Object.assign(event, { name: "2027 캄보디아 비전트립", eventType: "VISION_TRIP", startDate: "2027-03-02", endDate: "2027-03-06" });
      m.operator.setLifecycle(EVENT, "ACTIVE", 1);
      m.rides.seedFlightTrip(EVENT);
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    },
    { EVENT, OWNER },
  );
  return page;
}

async function go(page, url) {
  await page.evaluate((to) => {
    history.pushState({}, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, url);
}

async function shots(name, context, full) {
  const page = await setup(context);
  await go(page, `/events/${EVENT}/rides`);
  await page.getByRole("heading", { name: /갈 때 · 차량 1대/ }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/${name}-1-board-bus.png`, fullPage: full });
  await page.getByRole("group", { name: "구간" }).getByRole("button", { name: "갈 때 항공편" }).click();
  await page.getByRole("heading", { name: "갈 때 · 항공편 1편" }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}-2-board-flight-out.png`, fullPage: full });
  await page.getByRole("group", { name: "구간" }).getByRole("button", { name: "올 때 항공편" }).click();
  await page.getByRole("heading", { name: "올 때 · 항공편 1편" }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}-3-board-flight-back.png`, fullPage: full });
  await page.getByRole("button", { name: "항공편·차량 추가" }).click();
  const form = page.getByRole("form", { name: "항공편·차량 추가" });
  await form.waitFor();
  await form.getByLabel("편명").fill("VN941");
  await form.getByLabel("출발 공항").fill("PNH");
  await form.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await form.screenshot({ path: `${outDir}/${name}-4-add-flight.png` });
  await page.getByRole("group", { name: "종류" }).getByRole("button", { name: "차량" }).click();
  await page.waitForTimeout(200);
  await form.screenshot({ path: `${outDir}/${name}-5-add-vehicle.png` });
  await form.getByRole("button", { name: "취소" }).click();

  // 공개하고 참가자로 들어간다.
  const ids = await page.evaluate(async (EVENT) => {
    const board = await (await fetch(`/api/v1/operator/events/${EVENT}/ride-board`)).json();
    await fetch(`/api/v1/operator/events/${EVENT}/rides/publish`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ expectedBoardVersion: board.boardVersion, confirmUnassigned: true, notify: true }),
    });
    return board.participants.map((p) => p.participantId);
  }, EVENT);
  // The first person the bus and both flights carry who also has an application to sign in with.
  const entered = await page.evaluate((list) => list.some((id) => window.sceneMock.participants.enterAs(id)), ids);
  if (!entered) throw new Error("no participant to enter as");
  await go(page, `/participate/${EVENT}`);
  const card = page.getByRole("region", { name: "내 차량·항공편" });
  await card.waitFor({ timeout: 20000 });
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}-6-participant-home.png`, fullPage: full });
  await card.screenshot({ path: `${outDir}/${name}-7-participant-card.png` });
  await page.close();
}

const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await shots("pc", pc, false);
const phone = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await shots("phone", phone, true);
await browser.close();
