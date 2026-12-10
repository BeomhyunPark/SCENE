// 종료된 행사의 조 편성(조원 명단 공개)·숙소(참가자가 보는 범위) 읽기 전용 캡처 (#906).
// VITE_API_MOCK=1 pnpm dev 위에서 돌린다(목업 서버). Usage: node shots.mjs [outDir]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const check = (label, ok) => { log.push(`${ok ? "OK  " : "FAIL"} ${label}`); if (!ok) process.exitCode = 1; };
const browser = await chromium.launch();
for (const [size, opts] of [["1440", { viewport: { width: 1440, height: 900 } }], ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(async ({ OWNER, EVENT }) => {
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    window.sceneMock.operator.setLifecycle(EVENT, "ENDED", 2);
  }, { OWNER, EVENT });
  const nav = async (to) => { await page.evaluate((url) => { history.pushState({}, "", url); dispatchEvent(new PopStateEvent("popstate")); }, to); };
  await nav(`/events/${EVENT}/groups`);
  const roster = page.getByRole("region", { name: "조원 명단 공개" });
  await roster.waitFor(); await page.waitForTimeout(800);
  check(`${size} 조 편성: 종료 문구`, await roster.getByText("종료된 행사라 바꿀 수 없어요.").isVisible());
  check(`${size} 조 편성: 스위치 없음`, (await roster.getByRole("switch").count()) === 0);
  await roster.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/groups-ended-${size}.png` });
  await nav(`/events/${EVENT}/rooms`);
  const scope = page.getByRole("radiogroup", { name: "방 배정표 공개 범위" });
  await scope.waitFor(); await page.waitForTimeout(800);
  check(`${size} 숙소: 라디오 모두 잠김`, (await scope.getByRole("radio").evaluateAll((els) => els.every((e) => e.disabled))));
  check(`${size} 숙소: 종료 문구`, await page.getByText("종료된 행사라 바꿀 수 없어요.").first().isVisible());
  await scope.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/rooms-ended-${size}.png` });
  await ctx.close();
}
await browser.close();
console.log(log.join("\n"));
