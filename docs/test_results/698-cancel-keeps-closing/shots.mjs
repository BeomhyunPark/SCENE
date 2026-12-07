// #698 예약 취소 뒤 신청 기간: 여는 12/20 09:00·닫는 12/25 00:00으로 예약 → 예약 취소 → 신청 열기를
// 1440·390에서 실제로 눌러 찍는다. VITE_API_MOCK=1 pnpm dev 위에서 돌린다(목업 서버, 브라우저 시각).
// Usage: node shots.mjs [outDir]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const SPACE = "00000000-0000-4000-8000-000000000010";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const log = [];
const check = (label, ok) => { log.push(`${ok ? "OK  " : "FAIL"} ${label}`); if (!ok) process.exitCode = 1; };

const browser = await chromium.launch();
for (const size of ["1440", "390"]) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const ids = await page.evaluate(async ({ SPACE, OWNER }) => {
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const event = await (await fetch(`/api/v1/operator/spaces/${SPACE}/events`, { method: "POST", headers: h, body: JSON.stringify({ name: "2027 겨울 수련회", startDate: "2027-02-26", endDate: "2027-02-28", place: "양평 수련원" }) })).json();
    window.sceneMock.operator.setLifecycle(event.eventId, "ACTIVE", 1);
    const form = await (await fetch(`/api/v1/operator/events/${event.eventId}/forms`, { method: "POST", headers: h, body: "{}" })).json();
    return { eventId: event.eventId, formId: form.formId };
  }, { SPACE, OWNER });
  const nav = async (to) => { await page.evaluate((url) => { history.pushState({}, "", url); dispatchEvent(new PopStateEvent("popstate")); }, to); };
  await nav("/events"); await page.waitForTimeout(300);
  await nav(`/events/${ids.eventId}/participants/setup`);
  await page.getByRole("region", { name: "받을 정보" }).waitFor(); await page.waitForTimeout(700);
  const shootTop = async (name) => {
    const block = page.locator(".registration-setup__status");
    await block.scrollIntoViewIfNeeded();
    const box = await block.boundingBox();
    await page.screenshot({ path: `${outDir}/${name}-${size}.png`, clip: { x: 0, y: 0, width: SIZES[size].viewport.width, height: box.y + box.height + 24 } });
  };
  const heading = async () => (await page.locator("#registration-state-title").innerText()).trim();
  const period = async () => (await page.getByRole("region", { name: "신청 기간" }).locator("p").first().innerText()).trim();

  await page.getByRole("button", { name: "기간 정하기" }).click();
  await page.getByLabel("여는 시각").fill("2026-12-20T09:00");
  await page.getByLabel("닫는 시각").fill("2026-12-25T00:00");
  await page.getByRole("region", { name: "신청 기간" }).getByRole("button", { name: "저장" }).click();
  await page.getByRole("button", { name: "예약 취소" }).waitFor(); await page.waitForTimeout(400);
  check(`${size} 예약: ${await heading()} / 기간 ${await period()}`, (await period()) === "12월 20일 (일) 오전 9:00 – 12월 24일 (목) 밤 12:00");
  await shootTop("1-reserved");

  await page.getByRole("button", { name: "예약 취소" }).click();
  await page.getByRole("button", { name: "신청 열기" }).waitFor(); await page.waitForTimeout(400);
  check(`${size} 예약 취소 뒤: ${await heading()} / 기간 ${await period()}`, (await period()) === "12월 24일 (목) 밤 12:00까지");
  await shootTop("2-cancelled");

  await page.getByRole("button", { name: "신청 열기" }).click();
  await page.getByRole("button", { name: "신청 닫기" }).waitFor(); await page.waitForTimeout(400);
  const lead = (await page.locator(".event-home__welcome-copy p").first().innerText()).trim();
  check(`${size} 신청 열기 뒤: ${await heading()} / ${lead} / 기간 ${await period()}`, lead === "12월 24일 (목) 밤 12:00에 닫혀요" && (await period()) === "12월 24일 (목) 밤 12:00까지");
  await shootTop("3-opened");
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/click-check.log`, log.join("\n") + "\n");
console.log(log.join("\n"));
