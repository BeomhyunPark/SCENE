// A13 신청 기간(DEC-095, #574): 운영자 신청 설정과 참가자 신청 화면을 열리기 전 / 받는 중 / 닫힌 뒤
// 세 경우로 1440·390에서 찍는다. VITE_API_MOCK=1 pnpm dev 위에서 돌린다(목업 서버, 서버 시각 대신 브라우저 시각).
// 기간 저장은 화면에서 실제로 누르고, "시간이 지난 것"은 목업 저장소의 시각을 옮겨 흉내 낸다.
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
  const setup = async () => { await nav("/events"); await page.waitForTimeout(300); await nav(`/events/${ids.eventId}/participants/setup`); await page.getByRole("region", { name: "받을 정보" }).waitFor(); await page.waitForTimeout(700); };
  const apply = async () => { await nav("/events"); await page.waitForTimeout(300); await nav(`/apply/${ids.eventId}/${ids.formId}`); await page.locator("h1").first().waitFor(); await page.waitForTimeout(700); };
  // The operator part is the top block; the rest of the page is unchanged.
  const shootTop = async (name) => {
    const block = page.locator(".registration-setup__status");
    await block.scrollIntoViewIfNeeded();
    const box = await block.boundingBox();
    const top = await page.locator(".event-home").boundingBox();
    await page.screenshot({ path: `${outDir}/${name}-${size}.png`, clip: { x: 0, y: 0, width: SIZES[size].viewport.width, height: Math.min(box.y + box.height + 24, top.y + 1400) } });
  };
  const shootFull = async (name) => page.screenshot({ path: `${outDir}/${name}-${size}.png`, fullPage: true });
  const heading = async () => (await page.locator("#registration-state-title").innerText()).trim();

  await setup();
  await shootTop("op-0-ready");
  // 기간 정하기 → 12/15 09:00 – 2/1 00:00 (1/31 밤 12시)
  await page.getByRole("button", { name: "기간 정하기" }).click();
  await page.getByLabel("여는 시각").fill("2026-12-15T09:00");
  await page.getByLabel("닫는 시각").fill("2027-02-01T00:00");
  await shootTop("op-1-edit");
  await page.getByRole("region", { name: "신청 기간" }).getByRole("button", { name: "저장" }).click();
  await page.getByRole("button", { name: "예약 취소" }).waitFor();
  await page.waitForTimeout(400);
  check(`${size} 열리기 전 운영자: ${await heading()}`, (await heading()) === "12월 15일 (화) 오전 9:00에 열려요");
  await shootTop("op-2-before");
  await apply();
  check(`${size} 열리기 전 참가자: ${await page.locator("h1").first().innerText()}`, await page.getByText("12월 15일 (화) 오전 9:00에 신청이 열려요.").isVisible());
  await shootFull("pt-2-before");

  // 12/15 09:00이 지났다
  await page.evaluate(({ eventId, formId }) => window.sceneMock.forms.setStoredPeriod(eventId, formId, "2026-12-01T09:00:00+09:00", "2027-02-01T00:00:00+09:00"), ids);
  await setup();
  check(`${size} 받는 중 운영자: ${await heading()}`, (await heading()) === "신청 받는 중" && (await page.getByText("1월 31일 (일) 밤 12:00에 닫혀요").isVisible()));
  await shootTop("op-3-open");
  await apply();
  check(`${size} 받는 중 참가자: 신청 폼`, await page.getByRole("button", { name: "신청하기" }).isVisible());
  await shootFull("pt-3-open");

  // 1/31 밤 12시가 지났다(신청이 들어온 뒤)
  await page.evaluate(({ eventId, formId }) => { window.sceneMock.forms.markSubmitted(eventId, formId); window.sceneMock.forms.setStoredPeriod(eventId, formId, "2026-11-15T09:00:00+09:00", "2026-12-02T00:00:00+09:00"); }, ids);
  await setup();
  check(`${size} 닫힌 뒤 운영자: ${await heading()}`, (await heading()) === "신청 닫힘" && (await page.getByText("12월 1일 (화) 밤 12:00에 닫혔어요").isVisible()));
  check(`${size} 닫힌 뒤 수정 받기 그대로`, await page.getByText("신청은 닫혔지만 이미 낸 신청은 고칠 수 있어요.").isVisible());
  await shootTop("op-4-closed");
  await apply();
  check(`${size} 닫힌 뒤 참가자: ${await page.locator("h1").first().innerText()}`, await page.getByText("지금은 신청을 받지 않아요.").isVisible());
  await shootFull("pt-4-closed");
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/click-check.log`, log.join("\n") + "\n");
console.log(log.join("\n"));
