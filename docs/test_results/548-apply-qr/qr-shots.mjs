// A14(#548) 참가 현황 "주소·QR" 창의 신청 주소 QR. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node qr-shots.mjs <appUrl> <outDir>
// 로그인은 목업이라 전체 새로고침하면 풀린다. 첫 화면만 goto, 그다음은 화면 안 링크·버튼으로 간다.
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
  // 로그인 뒤 화면 안 이동: 행사 홈 → 참가 현황
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/participants`);
  await page.getByRole("button", { name: "주소·QR" }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/a14-1-participants-${size}.png` });

  await page.getByRole("button", { name: "주소·QR" }).first().click();
  const dialog = page.getByRole("dialog", { name: "주소·QR" });
  await dialog.waitFor();
  const qr = dialog.getByRole("img", { name: "신청 주소 QR" });
  await qr.waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/a14-2-dialog-${size}.png` });

  // 그림만 따로 떠서 디코드한다(화면에 보이는 그대로).
  await qr.screenshot({ path: `${outDir}/a14-qr-apply-${size}.png` });
  await dialog.getByRole("img", { name: "참가자 주소 QR" }).screenshot({ path: `${outDir}/a14-qr-participant-${size}.png` });

  // "QR 복사" → 클립보드의 PNG를 꺼내 저장한다.
  await dialog.getByRole("button", { name: "신청 주소 QR 복사" }).click();
  const status = await dialog.getByRole("status").first().textContent({ timeout: 5000 });
  const png = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const blob = await items[0].getType("image/png");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ""; bytes.forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s);
  }).catch((e) => `ERR ${e}`);
  if (!png.startsWith("ERR")) writeFileSync(`${outDir}/a14-qr-apply-copied-${size}.png`, Buffer.from(png, "base64"));
  await dialog.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/a14-3-copied-${size}.png` });
  result[size] = { expected: `${APP}/apply/${EVENT}/${formId}`, status, clipboard: png.startsWith("ERR") ? png : "png saved" };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 2));
