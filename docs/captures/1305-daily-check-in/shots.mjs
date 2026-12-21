// 날마다 도착·귀가 캡처 (#1305). 목업 서버(VITE_API_MOCK=1 vite)에서 성경학교를 만들고 수련회(목업 기본 행사)와 나란히 찍는다.
// 사용: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, out] = process.argv.slice(2);
const OWNER = "00000000-0000-4000-8000-000000000001";
const SPACE = "00000000-0000-4000-8000-000000000010";
const RETREAT = "00000000-0000-4000-8000-000000000020";
const browser = await chromium.launch();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
  await page.goto(`${APP}/login`);
  await page.waitForTimeout(1500);
  const eventId = await page.evaluate(async ({ OWNER, SPACE, today, end }) => {
    const csrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? "";
    const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": decodeURIComponent(csrf) };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const made = await (await fetch(`/api/v1/operator/spaces/${SPACE}/events`, { method: "POST", headers: h,
      body: JSON.stringify({ name: "여름 성경학교", eventType: "BIBLE_SCHOOL", startDate: today, endDate: end, place: "본당", checkInDaily: true }) })).json();
    await fetch(`/api/v1/operator/events/${made.eventId}/features/checkin`, { method: "PUT", headers: h });
    await fetch(`/api/v1/operator/events/${made.eventId}/activate`, { method: "POST", headers: h, body: JSON.stringify({ expectedLifecycleVersion: 0 }) });
    return made.eventId;
  }, { OWNER, SPACE, today, end: plus(today, 2) });
  return { ctx, page, eventId };
}

async function go(page, path) {
  await page.evaluate((path) => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
}

for (const [tag, w, h] of [["pc", 1440, 960], ["phone", 390, 844]]) {
  const { ctx, page, eventId } = await open(w, h);
  for (const [name, id] of [["bible-school", eventId], ["retreat", RETREAT]]) {
    await go(page, `/events/${id}/settings`);
    await page.getByRole("combobox", { name: "시간대" }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(700);
    await page.getByRole("combobox", { name: "시간대" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${tag}-settings-${name}.png`, fullPage: false });
    await go(page, `/events/${id}/field`);
    await page.locator(".event-field__head").waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${tag}-field-${name}.png`, fullPage: false });
  }
  await ctx.close();
}
await browser.close();
