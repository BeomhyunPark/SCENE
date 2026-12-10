// Screenshots for #987 (PC 설치 안내 한 줄) against Vite with VITE_API_MOCK=1. The dev server has no
// manifest or install worker, so the browser's `beforeinstallprompt` is sent from the page with a fake
// `prompt()`: these shots check where the line shows and that a phone never shows it, not real install.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";

const browser = await chromium.launch();
const sizes = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

for (const size of ["desktop", "phone"]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(
    ({ EVENT, OWNER }) => {
      const { operator, forms, participants } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      const form = forms.createForm(EVENT, OWNER, {});
      forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: "김가람" }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: "010-2222-3300" }] : [],
      );
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
      window.history.pushState({}, "", `/participate/${EVENT}`);
      window.dispatchEvent(new PopStateEvent("popstate"));
      const event = new Event("beforeinstallprompt", { cancelable: true });
      event.prompt = () => { window.__prompted = true; return Promise.resolve(); };
      window.dispatchEvent(event);
    },
    { EVENT, OWNER },
  );
  await page.getByRole("navigation", { name: "참가자 메뉴" }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  const shown = await page.getByRole("button", { name: "설치" }).count();
  console.log(`${size}: 설치 버튼 ${shown}`);
  await page.screenshot({ path: `${outDir}/${size}-${shown ? "shown" : "hidden"}.png` });
  if (shown) {
    await page.getByRole("button", { name: "설치" }).click();
    console.log(`${size}: prompt() called = ${await page.evaluate(() => window.__prompted === true)}`);
  }
  await ctx.close();
}
await browser.close();
