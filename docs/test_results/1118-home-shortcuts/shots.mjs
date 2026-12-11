// 행사 홈 바로가기 (#1118) 캡처. VITE_API_MOCK=1 pnpm dev 위에서 실행.
// node shots.mjs <outDir>  → home-{empty,three,picker}-{1440,390}.png
// 데이터: 테스트 시드 summarySeed의 수련회(참가자 3명). 바로가기는 브라우저 저장값이라 화면에서 직접 고른다.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "."] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000251";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();

for (const [label, viewport, mobile] of [["1440", { width: 1440, height: 900 }, false], ["390", { width: 390, height: 844 }, true]]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await context.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker?.controller != null, null, { timeout: 20000 });
  await page.evaluate(async ({ OWNER }) => {
    localStorage.clear();
    const seed = await import("/src/test/summarySeed.ts");
    const retreat = seed.seedRetreat();
    const full = { ATTENDANCE: { optionId: "opt_full" } };
    retreat.apply({ NAME: "김하늘", COHORT: "94", GENDER: { optionId: "opt_female" }, ...full });
    retreat.apply({ NAME: "이수아", COHORT: "95", GENDER: { optionId: "opt_female" }, ...full });
    retreat.apply({ NAME: "박서준", COHORT: "95", GENDER: { optionId: "opt_male" }, ...full });
    const res = await fetch("/api/v1/operator/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId: OWNER }), credentials: "include",
    });
    if (!res.ok) throw new Error(`login ${res.status}`);
  }, { OWNER });
  await page.evaluate((href) => { history.pushState({}, "", href); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}`);
  const row = page.getByRole("navigation", { name: "바로가기" });
  await row.getByRole("button", { name: "바로가기 추가" }).waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/home-empty-${label}.png` });

  await row.getByRole("button", { name: "바로가기 추가" }).click();
  const dialog = page.getByRole("dialog", { name: "바로가기" });
  for (const name of ["명찰", "현장 운영", "조 편성"]) await dialog.getByRole("checkbox", { name }).check();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/home-picker-${label}.png` });
  await dialog.getByRole("button", { name: "저장" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/home-three-${label}.png` });
  await context.close();
}
await browser.close();
