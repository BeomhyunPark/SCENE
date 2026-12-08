// #802 screenshots against Vite with VITE_API_MOCK=1: the same screens on an ACTIVE and an ENDED event.
// Usage: node event-write-guard-shots.mjs <outDir>   (run with playwright resolvable from cwd)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const sizes = {
  1440: { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" },
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" },
};

async function open(options, status, path) {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock);
  await page.evaluate(({ EVENT, OWNER, status }) => {
    const m = window.sceneMock;
    const day = (o) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() + o * 86400000));
    m.schedule.setSchedulePeriod(EVENT, day(0), day(2));
    const form = m.forms.createForm(EVENT, OWNER, {});
    const f = Object.fromEntries(form.fields.map((x) => [x.systemKey, x.fieldId]));
    ["김가람", "이나래", "박서연"].forEach((name, i) =>
      m.participants.seedApplication(EVENT, form.formId, new Date().toISOString(), [
        { fieldId: f.NAME, value: { text: name } },
        { fieldId: f.PHONE, value: { text: `010-4242-00${10 + i}` } },
      ]),
    );
    m.operator.setLifecycle(EVENT, status, 3);
  }, { EVENT, OWNER, status });
  await page.getByRole("button", { name: /로그인|들어가기/ }).first().click();
  await page.waitForURL(/\/events/);
  await page.evaluate((href) => { history.pushState({}, "", href); dispatchEvent(new PopStateEvent("popstate")); }, path);
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const screens = [
  ["setup", `/events/${EVENT}/participants/setup`, null],
  ["info", `/events/${EVENT}/settings`, null],
  ["sheet", `/events/${EVENT}/participants`, null],
  ["drawer", `/events/${EVENT}/participants`, async (page) => {
    await page.getByText("미도착", { exact: true }).first().click();
    await page.keyboard.press("e");
    await page.waitForTimeout(800);
  }],
];
for (const [width, options] of Object.entries(sizes)) {
  for (const [name, path, after] of screens.filter(([n]) => !process.env.ONLY || n === process.env.ONLY)) {
    if (width === "390" && name === "sheet") continue;
    if (width === "390" && name === "drawer") continue;
    for (const status of ["ACTIVE", "ENDED"]) {
      const { ctx, page } = await open(options, status, path);
      try { if (after) await after(page); } catch (e) { console.log("skip action", name, status, e.message.split("\n")[0]); }
      const file = `${outDir}/${name}-${status.toLowerCase()}-${width}.png`;
      await page.screenshot({ path: file, fullPage: true });
      console.log(file);
      await ctx.close();
    }
  }
}
await browser.close();
