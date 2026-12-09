// 체크박스·라디오 전/후 화면. VITE_API_MOCK=1 Vite에 붙여 쓴다. 로그인·시드는 487-select/select-shots.mjs의 setup을 따른다.
// Usage: node shots.mjs <appUrl> <outDir> <prefix: before|after>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();
const go = (page, path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

async function setup(size) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT, OWNER }) => {
    const { schedule, operator, forms, participants } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    const form = forms.createForm(EVENT, OWNER, {});
    forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    ["김가람", "이나래", "박다온"].forEach((name, i) => {
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: name }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: `010-2222-33${i}0` }] : []);
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    });
  }, { EVENT, OWNER });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  return { ctx, page };
}

for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  for (const [name, path] of [["setup", "participants/setup"], ["rooms", "rooms"], ["groups", "groups"]]) {
    await go(page, `/events/${EVENT}/${path}`);
    await page.waitForTimeout(1200);
    if (name === "rooms") {
      // 방 추가 패널을 열어 라디오를 보여 준다.
      const add = page.getByRole("button", { name: /방 추가|추가/ }).first();
      if (await add.count()) await add.click().catch(() => {});
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, fullPage: false });
  }
  await ctx.close();
}
await browser.close();
