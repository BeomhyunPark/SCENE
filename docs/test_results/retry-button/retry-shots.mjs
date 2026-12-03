// "다시 시도"·"새로 고침" 전/후 화면. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node retry-shots.mjs <appUrl> <outDir> <prefix: before|after>
// 불러오기 실패는 페이지의 fetch를 감싸 정해진 주소만 네트워크 오류로 끊어 만든다(window.__failPattern).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();

async function open(size, path, fail) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript((pattern) => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (pattern && new RegExp(pattern).test(url)) return Promise.reject(new TypeError("Failed to fetch"));
      return original(input, init);
    };
  }, fail ?? "");
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-22T03:00:00Z"));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
  }, { EVENT });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  // 목업 저장소가 페이지 안에 있어 새로 읽지 않고 앱 안에서 옮긴다.
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  return { ctx, page };
}

async function shot(page, locator, name, pad = 24) {
  await locator.first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(300);
  const box = await locator.first().boundingBox();
  const vw = page.viewportSize().width;
  const left = Math.max(0, box.x - pad);
  const top = Math.max(0, box.y - pad);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}.png`, clip: { x: left, y: top, width: Math.min(vw - left, box.width + pad * 2), height: box.height + pad * 2 } });
}

async function full(page, name) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}.png` });
}

const cases = [
  // 1. 식수 현황 불러오기 실패(화면 본문), 데스크톱
  async () => {
    const { ctx, page } = await open(1440, `/events/${EVENT}/meals`, "/meal-counts");
    await page.getByText("식수 현황을 불러오지 못했어요.").waitFor({ timeout: 30000 });
    await full(page, "1-meals-error-1440");
    await ctx.close();
  },
  // 2. 식수 현황 "새로 고침"(읽은 시각 옆), 데스크톱
  async () => {
    const { ctx, page } = await open(1440, `/events/${EVENT}/meals`);
    await shot(page, page.locator(".meals__refresh"), "2-meals-refresh-1440", 32);
    await ctx.close();
  },
  // 3. 현장 체크인 현황 줄 안 "다시 시도"(32), 휴대폰
  async () => {
    const { ctx, page } = await open(390, `/events/${EVENT}/field`, "/check-ins/summary");
    await page.getByText("현황을 불러오지 못했어요.").waitFor({ timeout: 30000 });
    await full(page, "3-field-summary-390");
    await ctx.close();
  },
  // 4. 행사 목록 불러오기 실패, 휴대폰
  async () => {
    const { ctx, page } = await open(390, `/events`, "/spaces/[^/]+/events");
    await page.getByRole("button", { name: "다시 시도" }).waitFor({ timeout: 30000 });
    await full(page, "4-events-error-390");
    await ctx.close();
  },
  // 5. 공지 목록 불러오기 실패, 데스크톱
  async () => {
    const { ctx, page } = await open(1440, `/events/${EVENT}/notices`, "/events/[^/]+/notices");
    await page.getByRole("button", { name: "다시 시도" }).waitFor({ timeout: 30000 });
    await full(page, "5-notices-error-1440");
    await ctx.close();
  },
];
for (const run of cases) {
  try { await run(); } catch (error) { console.error(String(error).slice(0, 300)); }
}
await browser.close();
