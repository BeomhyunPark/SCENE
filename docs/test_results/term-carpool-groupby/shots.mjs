// 공용 Select 전/후 화면. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node select-shots.mjs <appUrl> <outDir> <prefix: before|after>
// before(기본 <select>)는 펼친 목록이 OS가 그리는 창이라 헤드리스 스크린샷에 나오지 않는다. 닫힘·포커스만 남는다.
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
const after = true;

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
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "대강당", category: "WORSHIP" });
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

const out = outDir;
async function run() {
  const { ctx, page } = await setup(1440);
  await go(page, `/events/${EVENT}/participants`);
  const control = page.getByRole("combobox", { name: "분류 기준" });
  await control.waitFor({ timeout: 10000 });
  await page.screenshot({ path: `${out}/groupby-closed.png`, clip: await (async () => { const b = await control.boundingBox(); return { x: b.x - 140, y: b.y - 24, width: b.width + 420, height: b.height + 48 }; })() });
  await control.click(); await page.waitForTimeout(200);
  const b = await control.boundingBox(); const lb = await page.locator('[role="listbox"]:visible').first().boundingBox();
  await page.screenshot({ path: `${out}/groupby-open.png`, clip: { x: b.x - 140, y: b.y - 24, width: Math.max(b.width, lb.width) + 200, height: lb.y + lb.height - b.y + 48 } });
  await page.keyboard.press("Escape");
  await go(page, `/events/${EVENT}/participants/setup`);
  const hint = page.getByText("'자차 (직접 운전)'과 '카풀'을 따로 보여요", { exact: false }).first();
  await hint.waitFor({ timeout: 10000 }); await hint.scrollIntoViewIfNeeded();
  const hb = await hint.boundingBox();
  await page.screenshot({ path: `${out}/setup-car.png`, clip: { x: Math.max(0, hb.x - 80), y: hb.y - 90, width: 760, height: 170 } });
  const make = page.getByRole("button", { name: "질문 만들기" });
  if (await make.count()) { await make.first().click(); await page.waitForTimeout(800); }
  const preview = page.getByRole("region", { name: "참가자 화면 미리보기" });
  const radio = preview.getByRole("radio", { name: "카풀 (다른 사람 차를 타요)" }).first();
  await radio.scrollIntoViewIfNeeded({ timeout: 10000 });
  const rb = await radio.boundingBox();
  await page.screenshot({ path: `${out}/apply-preview-carpool.png`, clip: { x: Math.max(0, rb.x - 40), y: rb.y - 220, width: 520, height: 380 } });
  await ctx.close();
}
try { await run(); } catch (e) { console.log("실패:", e.message.split("\n")[0]); }
await browser.close();
