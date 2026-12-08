// 행사 종료·종료일 경과 뒤 신청 닫힘(DEC-109, #803): 운영자 신청 설정 상단을 1440·390에서 찍는다.
// VITE_API_MOCK=1 pnpm dev 위에서 돌린다(목업 서버). 종료일 경과는 화면이 행사 종료일로 판단해 보이고,
// 실제 거절(FORM_CLOSED·EDITS_CLOSED)은 서버 통합 테스트(EventEndRegistrationHttpIT)가 지킨다.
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
const seoulDay = (offset) => new Date(Date.now() + 9 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);

const browser = await chromium.launch();
for (const size of ["1440", "390"]) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const make = (name, startDate, endDate) => page.evaluate(async ({ SPACE, OWNER, name, startDate, endDate }) => {
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const event = await (await fetch(`/api/v1/operator/spaces/${SPACE}/events`, { method: "POST", headers: h, body: JSON.stringify({ name, startDate, endDate, place: "양평 수련원" }) })).json();
    window.sceneMock.operator.setLifecycle(event.eventId, "ACTIVE", 1);
    const form = await (await fetch(`/api/v1/operator/events/${event.eventId}/forms`, { method: "POST", headers: h, body: "{}" })).json();
    await fetch(`/api/v1/operator/events/${event.eventId}/forms/${form.formId}`, { method: "PATCH", headers: h, body: JSON.stringify({ acceptingApplications: true }) });
    return { eventId: event.eventId, formId: form.formId };
  }, { SPACE, OWNER, name, startDate, endDate });
  const nav = async (to) => { await page.evaluate((url) => { history.pushState({}, "", url); dispatchEvent(new PopStateEvent("popstate")); }, to); };
  const setup = async (ids) => { await nav("/events"); await page.waitForTimeout(300); await nav(`/events/${ids.eventId}/participants/setup`); await page.getByRole("region", { name: "받을 정보" }).waitFor(); await page.waitForTimeout(700); };
  const shootTop = async (name) => {
    const block = page.locator(".registration-setup__status");
    await block.scrollIntoViewIfNeeded();
    const box = await block.boundingBox();
    await page.screenshot({ path: `${outDir}/${name}-${size}.png`, clip: { x: 0, y: 0, width: SIZES[size].viewport.width, height: box.y + box.height + 24 } });
  };
  const heading = async () => (await page.locator("#registration-state-title").innerText()).trim();
  const hint = "마감 시각이 없으면 행사 종료일까지 받아요";

  // 1. 진행 중, 마감 시각 없이 받는 중: 안내 한 줄
  const running = await make("2027 겨울 수련회", "2027-01-22", "2027-01-24");
  await setup(running);
  check(`${size} 받는 중: ${await heading()}`, (await heading()) === "신청 받는 중");
  check(`${size} 마감 시각 없음 안내`, await page.getByText(hint).isVisible());
  await shootTop("op-1-no-close");
  // 닫는 시각을 넣으면 안내가 사라진다
  await page.getByRole("button", { name: "기간 정하기" }).click();
  await page.getByLabel("닫는 시각").fill("2027-01-20T00:00");
  check(`${size} 닫는 시각을 넣으면 안내 없음`, !(await page.getByText(hint).isVisible()));
  await shootTop("op-2-edit-close");

  // 2. ACTIVE인데 종료일이 어제: 닫힘, 신청 열기·기간 줄 없음, 수정 받기도 닫힘
  const past = await make("12월 청년 수련회", seoulDay(-3), seoulDay(-1));
  await setup(past);
  check(`${size} 종료일 지남: ${await heading()}`, (await heading()) === "행사 종료일이 지나 신청을 받지 않아요.");
  check(`${size} 종료일 지남: 신청 닫기·열기 버튼 없음`, (await page.getByRole("button", { name: /신청 (열기|닫기)/ }).count()) === 0);
  check(`${size} 종료일 지남: 신청 기간 줄 없음`, (await page.getByRole("region", { name: "신청 기간" }).count()) === 0);
  check(`${size} 종료일 지남: 수정 안내`, await page.getByText("행사 종료일이 지나 신청을 고칠 수 없어요.").isVisible());
  await shootTop("op-3-past-end");
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/click-check.log`, log.join("\n") + "\n");
console.log(log.join("\n"));
