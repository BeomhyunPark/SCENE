// #555·A14 짧은 참가 주소와 QR. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir>
// 로그인은 목업이라 전체 새로고침하면 풀린다. 첫 화면만 goto, 그다음은 화면 안 이동(pushState)과 버튼으로 간다.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();
const go = (page, to) => page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, to);
const result = {};

for (const size of [1440, 390]) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const formId = await page.evaluate(({ EVENT, OWNER }) => {
    const { forms, participants, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const form = forms.createForm(EVENT, OWNER, {});
    if (!form.formId) throw new Error(`createForm ${JSON.stringify(form)}`);
    const opened = forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    if (!opened.formId) throw new Error(`setAccepting ${JSON.stringify(opened)}`);
    ["김가람", "이나래"].forEach((name, i) => {
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: name }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: `010-2222-33${i}0` }] : []);
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    });
    return form.formId;
  }, { EVENT, OWNER });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  // 신청을 넣은 목업은 참가자 세션도 연다. 신청자 화면은 세션 없는 사람으로 본다.
  await page.evaluate(() => fetch("/api/v1/participant/auth/logout", { method: "POST", headers: { "X-XSRF-TOKEN": "dev-csrf" } }));

  // 1. 운영자: 참가 현황 → 주소·QR
  await go(page, `/events/${EVENT}/participants`);
  const button = page.getByRole("button", { name: "주소·QR" }).first();
  await button.waitFor({ timeout: 15000 });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "주소·QR" });
  const qr = dialog.getByRole("img", { name: "참가 주소 QR" });
  await qr.waitFor();
  const address = (await dialog.getByTestId("entry-address").textContent()).trim();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/1-address-dialog-${size}.png` });
  await qr.screenshot({ path: `${outDir}/qr-screen-${size}.png` });
  await dialog.getByRole("button", { name: "참가 주소 QR 복사" }).click();
  const status = await dialog.getByRole("status").first().textContent({ timeout: 5000 });
  const png = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const bytes = new Uint8Array(await (await items[0].getType("image/png")).arrayBuffer());
    let s = ""; bytes.forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s);
  }).catch((e) => `ERR ${e}`);
  if (!png.startsWith("ERR")) writeFileSync(`${outDir}/qr-copied-${size}.png`, Buffer.from(png, "base64"));
  await page.keyboard.press("Escape");

  // 2. 신청 받는 중: 짧은 주소 → 신청서
  const path = new URL(address).pathname;
  await go(page, path);
  await page.getByRole("link", { name: "들어가기" }).waitFor({ timeout: 15000 });
  const applyUrl = new URL(page.url()).pathname;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/2-open-apply-${size}.png` });

  // 3. 신청 닫은 뒤: 같은 주소 → 들어오기
  await page.evaluate(({ EVENT, OWNER, formId }) => window.sceneMock.forms.setAccepting(EVENT, formId, OWNER, { acceptingApplications: false }), { EVENT, OWNER, formId });
  await go(page, path);
  await page.getByRole("heading", { name: "내 신청 보기" }).waitFor({ timeout: 15000 });
  const closedUrl = new URL(page.url()).pathname;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/3-closed-signin-${size}.png` });

  result[size] = { address, length: address.length, status, clipboard: png.startsWith("ERR") ? png : "png saved", openGoesTo: applyUrl, closedGoesTo: closedUrl, formId };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 2));
