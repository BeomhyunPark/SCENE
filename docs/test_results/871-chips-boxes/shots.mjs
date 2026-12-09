// 수 칩·빈 상태 박스·빈 알림 버튼 전/후 화면 (#871). VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir> <prefix: before|after>
// 로그인·시드는 docs/test_results/487-select/select-shots.mjs의 setup과 같다.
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
const login = (page) => page.evaluate(async (OWNER) => {
  const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  if (!r.ok) throw new Error(`login ${r.status}`);
}, OWNER);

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
  await login(page);
  return { ctx, page };
}

const shot = (page, name, size) => page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, fullPage: true });

for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  const visit = async (path, name, ready) => {
    await go(page, path);
    await page.getByText(ready).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);
    await shot(page, name, size);
  };
  await visit(`/events/${EVENT}/participants/summary`, "summary", "참석 방식");
  await visit(`/events/${EVENT}/operators`, "operators", "대기 중인 초대");
  await visit(`/events/${EVENT}/field`, "field", /기준/);
  await visit("/organization/members", "members", "대기 중인 초대");
  await visit("/notifications", "notifications", /아직 알림이 없어요/);
  // 빈 방 하나를 만들어 숙소 화면을 찍는다.
  await go(page, `/events/${EVENT}/rooms`);
  await page.getByRole("button", { name: "방 추가" }).first().click();
  await page.getByLabel("방 이름").first().fill("1호실");
  await page.getByRole("button", { name: "방 만들기" }).click();
  await page.getByText("1호실").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  await shot(page, "rooms", size);
  await ctx.close();
}
await browser.close();
