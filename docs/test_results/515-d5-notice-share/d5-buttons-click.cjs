// D5 (#515) notice detail buttons after the user's 2026-12-03 feedback ("구별도 안 되고 디자인도 맘에 안 들어"):
// 고치기 and a ⋯ menu (고정·보관·지우기) beside the title, 공유 문구 복사 as the one primary button below.
// VITE_API_MOCK=1 Vite on :5199. Usage: NODE_PATH=<playwright> node d5-buttons-click.cjs <outDir>
const fs = require("fs");
const { chromium, open, DESKTOP, PHONE } = require("../348-i6-applicant-detail/mock-setup.cjs");
const OUT = process.argv[2];
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

(async () => {
  const browser = await chromium.launch();
  for (const [label, viewport] of [["1440", DESKTOP], ["390", PHONE]]) {
    const s = await open(browser, viewport);
    const page = s.page;
    await s.go(`/events/${s.eventId}/notices/new`);
    await page.getByLabel("제목").waitFor({ timeout: 30000 });
    await page.getByLabel("제목").fill("집회 장소 변경");
    await page.getByLabel("내용").fill("오늘 저녁 집회는 대강당에서 해요.\n7시 50분까지 와 주세요.");
    await page.getByRole("button", { name: "발행" }).click();
    await page.getByRole("status").filter({ hasText: "발행했어요" }).waitFor({ timeout: 30000 });
    await page.screenshot({ path: `${OUT}/04-detail-buttons-${label}.png`, fullPage: true });
    await page.getByRole("button", { name: "공지 더보기" }).click();
    const items = await page.getByRole("menuitem").allInnerTexts();
    mark(`${label}: ⋯ 메뉴 = ${items.join(", ")}`);
    await page.screenshot({ path: `${OUT}/05-detail-menu-${label}.png`, fullPage: true });
    await page.getByRole("menuitem", { name: "고정" }).click();
    await page.getByRole("status").filter({ hasText: "고정했어요." }).waitFor({ timeout: 10000 });
    mark(`${label}: 메뉴에서 고정 → "고정했어요."`);
    await page.getByRole("button", { name: "공유 문구 복사" }).click();
    await page.getByRole("status").filter({ hasText: "공유 문구를 복사했어요." }).waitFor({ timeout: 10000 });
    mark(`${label}: 공유 문구 복사 → 클립보드 ${(await page.evaluate(() => navigator.clipboard.readText())).split("\n")[0]} …`);
    mark(`${label}: 가로 넘침 ${await s.overflow()}, 페이지 오류 ${s.errors.length}건`);
    await s.ctx.close();
  }
  fs.writeFileSync(`${OUT}/buttons-click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
