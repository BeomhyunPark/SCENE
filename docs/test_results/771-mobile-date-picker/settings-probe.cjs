// #771: the 행사 설정 date boxes (same DateField). Usage: node settings-probe.cjs <label> [baseUrl]
const { chromium } = require("playwright");
const path = require("node:path");
const label = process.argv[2] ?? "run";
const base = process.argv[3] ?? "http://localhost:5173";

(async () => {
  for (const [name, options, press] of [
    ["pc", { viewport: { width: 1280, height: 800 } }, (page, p) => page.mouse.click(p.x, p.y)],
    ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, (page, p) => page.touchscreen.tap(p.x, p.y)],
  ]) {
    const browser = await chromium.launch();
    const page = await browser.newPage(options);
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "들어가기" }).click();
    await page.getByRole("link", { name: /Local event/ }).first().click();
    await page.waitForURL(/\/events\/[^/]+$/);
    const eventPath = new URL(page.url()).pathname;
    // In-app navigation keeps the in-memory mock session.
    await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `${eventPath}/settings`);
    const field = page.locator("#event-info-end");
    await field.waitFor();
    await field.scrollIntoViewIfNeeded();
    const box = await field.locator("xpath=..").boundingBox();
    const point = { x: box.x + 30, y: box.y + box.height / 2 };
    const hit = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return `${el.tagName.toLowerCase()}#${el.id}${el.type ? `[type=${el.type}]` : ""}`;
    }, [point.x, point.y]);
    await press(page, point);
    await page.waitForTimeout(300);
    const open = await page.locator("#event-info-end-picker").evaluate((el) => el.matches(":open"));
    console.log(`[${name}] 종료일 press lands on ${hit}; date input :open=${open}; shown "${await field.inputValue()}"`);
    await page.screenshot({ path: path.join(__dirname, `${label}-settings-${name}-pressed.png`), fullPage: false });
    await browser.close();
  }
})();
