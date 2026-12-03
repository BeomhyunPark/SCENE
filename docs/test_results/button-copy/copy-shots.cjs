// 복사 버튼 정리 (#557) before/after: 주소·QR 창, 공지 상세 "공유 문구 복사", 운영자 초대 링크 복사.
// Each in its default state, right after a copy (복사됨), and with the clipboard refusing (실패).
// VITE_API_MOCK=1 Vite: base commit on one port, this branch on another.
// Usage: NODE_PATH=<playwright> node copy-shots.cjs <appUrl> <outDir> <prefix>
const fs = require("fs");
const { chromium } = require("playwright");
const [APP, OUT, PREFIX] = process.argv.slice(2);
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  const eventId = await page.evaluate(async () => {
    const seed = await import("/src/test/summarySeed.ts");
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    const mail = await import("/src/mocks/mailOutbox.ts");
    seed.seedRetreat();
    mail.setMockMailDelivery("LINK");
    await session.login({ userId: fx.localUsers[0].userId });
    return seed.RETREAT;
  });
  const go = (path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  return { ctx, page, go, errors, eventId };
}

const refuse = (page) => page.evaluate(() => {
  navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
});
const allow = (page) => page.evaluate(() => { delete navigator.clipboard.writeText; });
const settle = (page) => page.waitForTimeout(250);

(async () => {
  const browser = await chromium.launch();
  for (const [vp, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]]) {
    const s = await open(browser, viewport);
    const { page } = s;
    const shot = async (locator, name) => {
      await locator.screenshot({ path: `${OUT}/${PREFIX}-${vp}-${name}.png` });
    };

    // 주소·QR
    await s.go(`/events/${s.eventId}/participants`);
    await page.getByRole("button", { name: "주소·QR" }).click();
    const dialog = page.getByRole("dialog", { name: "주소·QR" });
    await dialog.getByTestId("apply-address").waitFor({ timeout: 30000 });
    await shot(dialog, "1-address-default");
    await dialog.getByRole("button", { name: "참가자 주소 복사" }).click();
    await settle(page);
    mark(`${vp} 참가자 주소 클립보드: ${await page.evaluate(() => navigator.clipboard.readText())}`);
    await shot(dialog, "2-address-copied");
    await page.waitForTimeout(2300);
    await refuse(page);
    await dialog.getByRole("button", { name: "신청 주소 복사" }).click();
    await settle(page);
    await shot(dialog, "3-address-failed");
    await allow(page);
    await page.keyboard.press("Escape");

    // 공지 상세: publish one notice through the mock store, then open it.
    const noticeId = await page.evaluate(async (eventId) => {
      const notices = await import("/src/mocks/noticeStore.ts");
      const fx = await import("/src/mocks/fixtures/seed.ts");
      const made = notices.createOperatorNotice(eventId, fx.localUsers[0].userId, {
        title: "집회 장소 변경", body: "오늘 저녁 집회는 대강당에서 해요.\n7시 50분까지 와 주세요.",
        audience: [{ type: "ALL" }], pinned: false, important: false, publish: true,
      });
      return made.notice.noticeId;
    }, s.eventId);
    await s.go(`/events/${s.eventId}/notices/${noticeId}`);
    const share = page.getByRole("button", { name: "공유 문구 복사" });
    await share.waitFor({ timeout: 30000 });
    const article = page.locator(".notice-detail");
    await shot(article, "4-notice-default");
    await share.click();
    await settle(page);
    mark(`${vp} 공유 문구 클립보드:\n${await page.evaluate(() => navigator.clipboard.readText())}\n---`);
    await shot(article, "5-notice-copied");
    await page.waitForTimeout(2300);
    await refuse(page);
    await share.click();
    await settle(page);
    await shot(article, "6-notice-failed");
    await allow(page);

    // 운영자 초대 (mail off: the link comes back once with a copy button).
    if (vp === "1440") {
      await s.go(`/events/${s.eventId}/operators`);
      await page.getByRole("button", { name: "운영자 추가" }).click();
      const add = page.getByRole("dialog", { name: "운영자 추가" });
      await add.getByText("외부 협력자 초대").click();
      await add.getByLabel("이메일").fill("helper@example.com");
      await add.getByRole("button", { name: "초대 메일 보내기" }).click();
      const issued = page.locator(".event-home__issued");
      await issued.waitFor({ timeout: 30000 });
      const link = await page.getByRole("textbox", { name: "초대 링크" }).inputValue();
      await shot(issued, "7-invite-default");
      await issued.getByRole("button").first().click();
      await settle(page);
      mark(`${vp} 초대 링크 클립보드 같음: ${(await page.evaluate(() => navigator.clipboard.readText())) === link}`);
      await shot(issued, "8-invite-copied");
      await page.waitForTimeout(2300);
      await refuse(page);
      await issued.getByRole("button").first().click();
      await settle(page);
      await shot(issued, "9-invite-failed");
    }
    mark(`${vp} 페이지 오류 ${s.errors.length}건 ${s.errors.join(" | ")}`);
    await s.ctx.close();
  }
  fs.writeFileSync(`${OUT}/${PREFIX}-click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
