// #771 probe: what receives the press on the 시작일 field, and what happens after the press.
// Usage: node probe.cjs <before|after> [baseUrl]
// Needs the dev server with mocks: VITE_API_MOCK=1 pnpm exec vite --port 5173
const { chromium } = require("playwright");
const path = require("node:path");

const label = process.argv[2] ?? "run";
const base = process.argv[3] ?? "http://localhost:5173";
const out = (name) => path.join(__dirname, `${label}-${name}.png`);

async function signIn(page) {
  await page.goto(`${base}/login`);
  await page.getByRole("button", { name: "들어가기" }).click();
  await page.getByRole("link", { name: "새 행사" }).first().waitFor();
}

// The mock session lives in memory, so the form is opened by a click, not a reload.
async function openForm(page) {
  await page.getByRole("link", { name: "새 행사" }).first().click();
  await page.getByRole("heading", { name: "새 행사 만들기" }).waitFor();
}

// Counts showPicker() calls and records whether they threw, so the log can show the old path.
function instrument() {
  window.__picker = [];
  const original = HTMLInputElement.prototype.showPicker;
  HTMLInputElement.prototype.showPicker = function () {
    try {
      original.call(this);
      window.__picker.push(`${this.id}: showPicker ok`);
    } catch (error) {
      window.__picker.push(`${this.id}: showPicker threw ${error.name}`);
      throw error;
    }
  };
}

async function describePoint(page, x, y) {
  return page.evaluate(
    ([px, py]) => {
      const el = document.elementFromPoint(px, py);
      if (!el) return "nothing";
      const style = getComputedStyle(el);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.type ? `[type=${el.type}]` : ""} pointer-events=${style.pointerEvents}`;
    },
    [x, y],
  );
}

async function run(name, contextOptions, press) {
  const browser = await chromium.launch();
  const context = await browser.newContext(contextOptions);
  await context.addInitScript(instrument);
  const page = await context.newPage();
  await signIn(page);
  await openForm(page);
  await page.screenshot({ path: out(`${name}-form`), fullPage: true });

  const control = page.locator("#event-start").locator("xpath=..");
  const box = await control.boundingBox();
  const text = { x: box.x + 40, y: box.y + box.height / 2 };
  const icon = { x: box.x + box.width - 22, y: box.y + box.height / 2 };
  const lines = [`[${name}] viewport ${JSON.stringify(contextOptions.viewport)}`];
  lines.push(`  at text: ${await describePoint(page, text.x, text.y)}`);
  lines.push(`  at icon: ${await describePoint(page, icon.x, icon.y)}`);

  await press(page, text);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => {
    const active = document.activeElement;
    const picker = document.querySelector('#event-start-picker, input[type="date"]');
    let open = "n/a";
    try {
      open = String(picker.matches(":open"));
    } catch {
      /* :open not supported */
    }
    return {
      focused: `${active.tagName.toLowerCase()}#${active.id}${active.type ? `[type=${active.type}]` : ""}`,
      calls: window.__picker,
      open,
    };
  });
  lines.push(`  after press: focused ${after.focused}; date input :open=${after.open}; calls ${JSON.stringify(after.calls)}`);
  await page.screenshot({ path: out(`${name}-pressed`), fullPage: true });

  // Keyboard path stays: Tab to the 시작일 field and press Enter.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window.__picker = []));
  await page.getByRole("textbox", { name: "행사명" }).focus();
  await page.keyboard.press("Tab");
  const keyFocus = await page.evaluate(() => `${document.activeElement.tagName.toLowerCase()}#${document.activeElement.id}`);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  lines.push(`  keyboard: Tab from 행사명 focuses ${keyFocus}; Enter -> ${JSON.stringify(await page.evaluate(() => window.__picker))}`);

  // A chosen date shows as "2026. 10. 24" (set the value the way the native picker does).
  await page.locator("#event-start-picker").evaluate((input) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "2026-10-24");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  lines.push(`  shown after choosing 2026-10-24: "${await page.locator("#event-start").inputValue()}"`);
  await page.screenshot({ path: out(`${name}-chosen`), fullPage: true });
  console.log(lines.join("\n"));
  await browser.close();
}

(async () => {
  await run("pc", { viewport: { width: 1280, height: 800 } }, (page, p) => page.mouse.click(p.x, p.y));
  await run(
    "phone",
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    (page, p) => page.touchscreen.tap(p.x, p.y),
  );
})();
