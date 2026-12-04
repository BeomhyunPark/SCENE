// #587 기록·짧은 주소 화면 "다시 시도"·"더 보기" 전/후. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node leftover-shots.mjs <appUrl> <outDir> <prefix: before|after>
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
      // 기록 데모가 50줄보다 적어 "더 보기"가 나오도록 한 쪽을 5줄로 줄인다.
      if (url.includes("/history") && url.includes("limit=50")) {
        const next = url.replace("limit=50", "limit=5");
        return original(input instanceof Request ? new Request(next, input) : next, init);
      }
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
  // 1. 기록 불러오기 실패, 데스크톱
  async () => {
    const { ctx, page } = await open(1440, `/events/${EVENT}/history`, "/history");
    await page.getByText("기록을 불러오지 못했어요.").waitFor({ timeout: 30000 });
    await full(page, "1-history-error-1440");
    await ctx.close();
  },
  // 2. 기록 목록 끝 "더 보기", 휴대폰
  async () => {
    const { ctx, page } = await open(390, `/events/${EVENT}/history`);
    const more = page.getByRole("button", { name: "더 보기" });
    await more.waitFor({ timeout: 30000 });
    await more.scrollIntoViewIfNeeded();
    await full(page, "2-history-more-390");
    await ctx.close();
  },
  // 3. 짧은 주소(/e/코드) 불러오기 실패, 휴대폰
  async () => {
    const { ctx, page } = await open(390, `/e/ABCD1234`, "/public/entries/");
    await page.getByText("열지 못했어요").first().waitFor({ timeout: 30000 });
    await full(page, "3-entry-error-390");
    await ctx.close();
  },
];
for (const run of cases) await run();
await browser.close();
