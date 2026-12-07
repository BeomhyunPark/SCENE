// #668 시작 전 행사의 신청 기간: 지난 닫는 시각은 "행사를 시작할까요?" 창보다 먼저 막고 행사는 시작 전 그대로.
// 맞는 시각이면 지금처럼 창 → 시작하기 → 저장. VITE_API_MOCK=1 pnpm dev 위에서 1440·390으로 돌린다.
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
    await fetch(`/api/v1/operator/events/${event.eventId}/forms`, { method: "POST", headers: h, body: "{}" });
    return { eventId: event.eventId };
  }, { SPACE, OWNER });
  const status = async () => page.evaluate(async (id) => (await (await fetch(`/api/v1/operator/events/${id}`)).json()).lifecycleStatus, ids.eventId);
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
  const period = page.getByRole("region", { name: "신청 기간" });

  check(`${size} 시작 전 행사: ${await status()}`, (await status()) === "DRAFT");
  // 이슈 재현 단계: 닫는 시각만 2026-12-01 09:00(지난 때) → 저장
  await period.getByRole("button", { name: "기간 정하기" }).click();
  await period.getByLabel("닫는 시각").fill("2026-12-01T09:00");
  await period.getByRole("button", { name: "저장" }).click();
  await page.waitForTimeout(500);
  const alert = await period.getByRole("alert").innerText().catch(() => "");
  check(`${size} 지난 닫는 시각 안내: ${alert}`, alert === "닫는 시각은 지금보다 뒤여야 해요.");
  const dialog = await page.getByRole("button", { name: "시작하기" }).count();
  check(`${size} 시작 확인 창 안 뜸`, dialog === 0);
  check(`${size} 행사 상태 그대로: ${await status()}`, (await status()) === "DRAFT");
  await shootTop("1-passed-close");

  // 맞는 시각으로 고치면 지금처럼 창 → 시작하기 → 저장
  await period.getByLabel("닫는 시각").fill("2027-02-01T00:00");
  await period.getByRole("button", { name: "저장" }).click();
  await page.getByRole("button", { name: "시작하기" }).waitFor();
  await page.screenshot({ path: `${outDir}/2-confirm-${size}.png` });
  await page.getByRole("button", { name: "시작하기" }).click();
  await page.getByRole("button", { name: "신청 닫기" }).waitFor();
  await page.waitForTimeout(400);
  check(`${size} 맞는 시각은 시작 후 저장: ${await status()}`, (await status()) === "ACTIVE");
  const heading = (await page.locator("#registration-state-title").innerText()).trim();
  check(`${size} 상태 문구: ${heading}`, heading === "신청 받는 중");
  await shootTop("3-saved");
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/click-check.log`, `${log.join("\n")}\n`);
console.log(log.join("\n"));
