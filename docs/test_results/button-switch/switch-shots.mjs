// 켜짐/꺼짐 설정 전·후 화면. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node switch-shots.mjs <appUrl> <outDir> <prefix: before|after>
// 저장 중 화면은 PATCH/PUT 응답을 일부러 늦춰서 찍는다(서버 동작은 그대로).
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
// Writes wait until released, so the 저장 중 state stays on screen.
const holdWrites = (page) => page.evaluate(() => {
  const original = window.fetch;
  window.__release = [];
  window.fetch = (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "PATCH" || method === "PUT") return new Promise((resolve) => window.__release.push(() => resolve(original(input, init))));
    return original(input, init);
  };
});

async function setup(size, { status, edits, locked }) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT, OWNER, status, edits, locked }) => {
    const { operator, forms } = window.sceneMock;
    operator.setLifecycle(EVENT, status, 2);
    const form = forms.createForm(EVENT, OWNER, {});
    forms.addField(EVENT, form.formId, OWNER, { label: "식사", answerType: "MULTI_CHOICE", config: { options: [{ label: "점심" }, { label: "저녁" }] } });
    const cohort = forms.formFields(EVENT, form.formId).find((field) => field.systemKey === "COHORT");
    forms.updateField(EVENT, form.formId, cohort.fieldId, OWNER, { hidden: true });
    forms.setAccepting(EVENT, form.formId, OWNER, { acceptingEdits: edits });
    if (locked) forms.markSubmitted(EVENT, form.formId);
  }, { EVENT, OWNER, status, edits, locked });
  await login(page);
  return { ctx, page };
}

async function shot(page, locator, name, pad = 12) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const box = await locator.boundingBox();
  const vw = page.viewportSize().width;
  const x = Math.max(0, box.x - pad);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}.png`, clip: { x, y: Math.max(0, box.y - pad), width: Math.min(vw - x, box.width + pad * 2), height: box.height + pad * 2 } });
}

async function edits(size) {
  // 켜짐 → 저장 중 → 꺼짐
  let { ctx, page } = await setup(size, { status: "ACTIVE", edits: true, locked: false });
  await go(page, `/events/${EVENT}/participants/setup`);
  const panel = page.getByRole("region", { name: "신청 수정 받기" });
  await panel.getByText(/직접 고칠 수 있어요/).waitFor({ timeout: 15000 });
  await shot(page, panel, `edits-on-${size}`);
  await holdWrites(page);
  await panel.locator("button, [role=switch]").first().click();
  await shot(page, panel, `edits-saving-${size}`);
  await page.evaluate(() => window.__release.forEach((go) => go()));
  await panel.getByText(/보기만 해요/).waitFor();
  await shot(page, panel, `edits-off-${size}`);
  await ctx.close();
  // 켤 수 없음: 시작 전 행사
  ({ ctx, page } = await setup(size, { status: "DRAFT", edits: false, locked: false }));
  await go(page, `/events/${EVENT}/participants/setup`);
  const draft = page.getByRole("region", { name: "신청 수정 받기" });
  await draft.getByText(/보기만 해요/).waitFor({ timeout: 15000 });
  await shot(page, draft, `edits-cannot-open-${size}`);
  await ctx.close();
}

async function questions(size) {
  const { ctx, page } = await setup(size, { status: "ACTIVE", edits: true, locked: true });
  await go(page, `/events/${EVENT}/participants/setup`);
  const list = page.getByRole("region", { name: "받을 정보" });
  await list.getByText("식사").first().waitFor({ timeout: 15000 });
  const row = (label) => list.locator("li.registration-setup__question").filter({ has: page.locator(".registration-setup__label", { hasText: new RegExp(`^${label}$`) }) });
  // The phone tab bar is fixed at the bottom; hide it so the whole list shows.
  await page.evaluate(() => document.querySelectorAll("body *").forEach((el) => { if (getComputedStyle(el).position === "fixed") el.style.visibility = "hidden"; }));
  await shot(page, list.locator("ul").first(), `question-list-${size}`);
  await page.evaluate(() => document.querySelectorAll("body *").forEach((el) => { el.style.visibility = ""; }));
  await shot(page, row("또래"), `question-toggle-off-${size}`);
  await shot(page, row("식사"), `question-shown-${size}`);
  await holdWrites(page);
  await row("식사").locator('button:has-text("숨기기"), button:has-text("다시 보이기"), [role="switch"]').first().click();
  await shot(page, row("식사"), `question-saving-${size}`);
  await page.evaluate(() => window.__release.forEach((go) => go()));
  await row("식사").getByText("숨김").waitFor();
  await page.waitForTimeout(300);
  await shot(page, row("식사"), `question-hidden-${size}`);
  await row("또래").locator('button:has-text("켜기"), [role="switch"]').first().click();
  await page.waitForTimeout(800);
  await shot(page, row("또래"), `question-toggle-on-${size}`);
  await ctx.close();
}

async function roster(size) {
  const { ctx, page } = await setup(size, { status: "ACTIVE", edits: true, locked: false });
  await go(page, `/events/${EVENT}/groups`);
  const panel = page.getByRole("region", { name: "조원 명단 공개" });
  await panel.getByText(/같은 조 사람의/).waitFor({ timeout: 15000 });
  await shot(page, panel, `roster-on-${size}`);
  await holdWrites(page);
  await panel.locator("button, [role=switch]").first().click();
  await shot(page, panel, `roster-saving-${size}`);
  await page.evaluate(() => window.__release.forEach((go) => go()));
  await panel.getByText(/조 이름과 조장 이름만/).waitFor();
  await shot(page, panel, `roster-off-${size}`);
  await ctx.close();
}

for (const size of [1440, 390]) {
  await edits(size);
  await questions(size);
  await roster(size);
}
await browser.close();
