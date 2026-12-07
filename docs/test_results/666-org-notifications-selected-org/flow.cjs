// #666 실제 클릭: 로컬 서버(local 프로필) + Vite(VITE_API_MOCK=0).
// 시드 Local space에 둘째 조직 "나 조직"(Local owner = MEMBER, Local manager = OWNER, Local manager에게 읽지 않은 알림 1개)을
// DB로 더한 뒤(README 참고), 각 계정으로 조직·계정 칸에서 "나 조직"을 골라 메뉴의 알림과 숫자를 본다.
// Usage: node flow.cjs <outDir> <before|after>
const { chromium } = require("playwright");
const fs = require("fs");
const [OUT, TAG] = process.argv.slice(2);
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };

async function session(browser, userId, device) {
  const ctx = await browser.newContext(device);
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const res = await ctx.request.post(`${APP}/api/v1/operator/auth/login`, { headers: { "X-XSRF-TOKEN": "dev-csrf" }, data: { userId } });
  if (!res.ok()) throw new Error(`login ${res.status()}`);
  return ctx;
}

async function pickSecond(page, mobile) {
  await page.goto(`${APP}/events`);
  if (mobile) await page.getByRole("button", { name: "메뉴 열기" }).first().click();
  const scope = mobile ? page.getByRole("dialog") : page.locator(".operator-shell__sidebar");
  await scope.locator(".operator-account button[aria-haspopup=menu]").click();
  await page.getByRole("menuitemradio", { name: /나 조직/ }).click();
  await page.waitForTimeout(800);
}

async function report(page, who, scopeSel) {
  const nav = page.locator(scopeSel);
  const link = nav.getByRole("link").filter({ hasText: "알림" });
  const has = (await link.count()) > 0;
  const badge = has ? await nav.locator("[aria-label^='읽지 않은 알림']").first().getAttribute("aria-label").catch(() => null) : null;
  mark(`${TAG} ${who}: 알림 ${has ? "있음" : "없음"}${badge ? ` (${badge})` : ""}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  // (1) Local owner: 첫 조직 OWNER, 고른 "나 조직" MEMBER → 알림이 없어야 한다.
  let ctx = await session(browser, OWNER, desktop);
  let page = await ctx.newPage();
  await pickSecond(page, false);
  await report(page, "Local owner(나 조직 MEMBER) 데스크톱 사이드바", ".operator-shell__sidebar");
  await page.screenshot({ path: `${OUT}/${TAG}-1-owner-picks-member-org.png` });
  if (TAG === "after") {
    // 알림 주소를 직접 열면 Owner 아님 안내.
    await page.goto(`${APP}/notifications`);
    await page.waitForTimeout(800);
    mark(`${TAG} Local owner /notifications: ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 120)}`);
  }
  await ctx.close();
  // (2) Local manager: 첫 조직 MEMBER, 고른 "나 조직" OWNER(읽지 않은 1개) → 알림과 1이 보여야 한다.
  ctx = await session(browser, MANAGER, desktop);
  page = await ctx.newPage();
  await pickSecond(page, false);
  await report(page, "Local manager(나 조직 OWNER) 데스크톱 사이드바", ".operator-shell__sidebar");
  await page.screenshot({ path: `${OUT}/${TAG}-2-manager-picks-owner-org.png` });
  await ctx.close();
  ctx = await session(browser, MANAGER, phone);
  page = await ctx.newPage();
  await pickSecond(page, true);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await report(page, "Local manager(나 조직 OWNER) 휴대폰 아래 막대", ".operator-bottom-nav");
  await page.screenshot({ path: `${OUT}/${TAG}-3-manager-phone-bottom-nav.png` });
  await ctx.close();
  await browser.close();
  fs.appendFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
})().catch((e) => { console.error(e); process.exit(1); });
