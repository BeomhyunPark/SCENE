// 조직 › 플랜·결제 캡처 (#889). VITE_API_MOCK=1 Vite on :5199 (MSW 목업).
// 실행: NODE_PATH=<playwright 위치> node shots.cjs
const { chromium } = require("playwright");
const path = require("path");
const APP = "http://127.0.0.1:5199";
const out = (name) => path.join(__dirname, `${name}.png`);

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.evaluate(async () => {
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    await session.login({ userId: fx.localUsers[0].userId });
  });
  const go = (to) => page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, to);
  return { ctx, page, go, errors };
}

async function run(browser, viewport, suffix) {
  const { ctx, page, go, errors } = await open(browser, viewport);

  // 1. 플랜·결제 탭 전체
  await go("/organization/plan");
  await page.getByRole("region", { name: "현재 플랜" }).waitFor();
  await page.screenshot({ path: out(`1-plan-tab-${suffix}`), fullPage: true });

  // 2. 연 결제로 바꾸고 「스탠다드로 바꾸기」를 누른 뒤
  await page.getByRole("button", { name: /연 결제/ }).click();
  await page.getByRole("button", { name: "스탠다드로 바꾸기" }).click();
  const compare = page.getByRole("region", { name: "플랜 비교" });
  await compare.scrollIntoViewIfNeeded();
  await compare.screenshot({ path: out(`2-compare-yearly-${suffix}`) });

  // 3. 한도에 걸렸을 때 행사 만들기 안내 (목업이 409 PLAN_LIMIT_REACHED를 돌려주게 한다)
  await page.evaluate(async () => {
    const src = await (await fetch("/src/mocks/problem.ts")).text();
    const mswPath = src.match(/from\s+"([^"]*msw[^"]*)"/)[1];
    const { http } = await import(mswPath);
    const { problem } = await import("/src/mocks/problem.ts");
    const { worker } = await import("/src/mocks/browser.ts");
    worker.use(http.post("/api/v1/operator/spaces/:spaceId/events", () => problem(409, "PLAN_LIMIT_REACHED", { plan: "FREE", limit: 1 })));
  });
  await go("/events/new");
  await page.getByLabel(/행사명/).fill("2027 겨울 수련회");
  await page.getByRole("button", { name: "행사 만들기" }).click();
  await page.getByRole("dialog").waitFor();
  await page.screenshot({ path: out(`3-limit-dialog-${suffix}`) });

  await ctx.close();
  return errors;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [...(await run(browser, { width: 1440, height: 1024 }, "1440")), ...(await run(browser, { width: 390, height: 844 }, "390"))];
  await browser.close();
  console.log(errors.length ? `console errors:\n${errors.join("\n")}` : "no console errors");
})();
