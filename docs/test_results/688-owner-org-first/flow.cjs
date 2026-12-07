// #688 실제 클릭: 로컬 서버(local 프로필) + Vite(VITE_API_MOCK=0).
// 시드 Local space(Local manager = MEMBER)에 더해 "나 조직"(Local manager = OWNER)을 DB로 넣은 뒤(README 참고),
// 조직을 고른 적 없는 새 브라우저로 Local manager가 /events를 열 때 어느 조직이 열리는지 본다.
// 수정 뒤에는 메뉴에서 Local space를 고르고 새로고침해도 고른 조직이 유지되는지도 본다.
// Usage: node flow.cjs <outDir> <before|after>
const { chromium } = require("playwright");
const fs = require("fs");
const [OUT, TAG] = process.argv.slice(2);
const APP = "http://localhost:5173";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };

async function session(browser, device) {
  const ctx = await browser.newContext(device); // 새 브라우저: localStorage 비어 있음
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const res = await ctx.request.post(`${APP}/api/v1/operator/auth/login`, { headers: { "X-XSRF-TOKEN": "dev-csrf" }, data: { userId: MANAGER } });
  if (!res.ok()) throw new Error(`login ${res.status()}`);
  return ctx;
}

async function openedOrg(page, mobile) {
  if (mobile) {
    await page.getByRole("button", { name: "메뉴 열기" }).first().click();
    await page.waitForTimeout(800); // 서랍이 다 열린 뒤 캡처
  }
  const scope = mobile ? page.getByRole("dialog") : page.locator(".operator-shell__sidebar");
  const text = (await scope.locator(".operator-account button[aria-haspopup=menu]").innerText()).replace(/\s+/g, " ");
  return { scope, text };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, device, mobile] of [["데스크톱", desktop, false], ["휴대폰", phone, true]]) {
    const ctx = await session(browser, device);
    const page = await ctx.newPage();
    await page.goto(`${APP}/events`);
    await page.waitForTimeout(1200);
    const { scope, text } = await openedOrg(page, mobile);
    mark(`${TAG} ${name} 새 브라우저 /events: 조직·계정 칸 "${text}"`);
    await page.screenshot({ path: `${OUT}/${TAG}-${mobile ? "2-phone" : "1-desktop"}-fresh-browser.png` });
    if (TAG === "after" && !mobile) {
      // 고른 조직이 먼저다: Local space를 고르고 새로고침.
      await scope.locator(".operator-account button[aria-haspopup=menu]").click();
      await page.getByRole("menuitemradio", { name: /Local space/ }).click();
      await page.reload();
      await page.waitForTimeout(1200);
      const again = await openedOrg(page, false);
      mark(`${TAG} ${name} Local space 고른 뒤 새로고침: 조직·계정 칸 "${again.text}"`);
      await page.screenshot({ path: `${OUT}/${TAG}-3-desktop-picked-local-space-reload.png` });
    }
    await ctx.close();
  }
  await browser.close();
  fs.appendFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
})().catch((e) => { console.error(e); process.exit(1); });
