// D5 (#515) mock re-check (2026-12-03, after merging main): write and publish a notice in the operator screen,
// then 공유 문구 복사, and read the clipboard. 1440 and 390. A staff notice and a draft have no button.
// VITE_API_MOCK=1 Vite on :5199. Usage: NODE_PATH=<playwright> node d5-mock-click.cjs <outDir>
const fs = require("fs");
const { chromium, open, DESKTOP, PHONE } = require("../348-i6-applicant-detail/mock-setup.cjs");
const OUT = process.argv[2];
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

(async () => {
  const browser = await chromium.launch();
  for (const [label, viewport, tag] of [["1440", DESKTOP, "01-desktop"], ["390", PHONE, "02-phone"]]) {
    const s = await open(browser, viewport);
    const page = s.page;
    await s.go(`/events/${s.eventId}/notices/new`);
    await page.getByLabel("제목").waitFor({ timeout: 30000 });
    await page.getByLabel("제목").fill(`집회 장소 변경 (${label})`);
    await page.getByLabel("내용").fill("오늘 저녁 집회는 대강당에서 해요.\n7시 50분까지 와 주세요.");
    await page.getByRole("button", { name: "발행" }).click();
    await page.getByRole("status").filter({ hasText: "발행했어요" }).waitFor({ timeout: 30000 });
    mark(`${label}: 발행 → 상세 "${(await page.getByRole("status").filter({ hasText: "발행했어요" }).first().innerText()).trim()}"`);
    await page.getByRole("button", { name: "공유 문구 복사" }).click();
    await page.getByRole("status").filter({ hasText: "공유 문구를 복사했어요." }).waitFor({ timeout: 10000 });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    mark(`${label}: 클립보드 =\n${text}\n---`);
    mark(`${label}: 참가자 주소로 끝남 ${text.endsWith(`/participate/${s.eventId}`)}`);
    mark(`${label}: 가로 넘침 ${await s.overflow()}`);
    await page.screenshot({ path: `${OUT}/${tag}-published-copied.png`, fullPage: true });
    if (label === "1440") {
      // A staff notice and a draft (made through the mock store, as another operator would) have no button.
      const made = await page.evaluate(async (eventId) => {
        const notices = await import("/src/mocks/noticeStore.ts");
        const fx = await import("/src/mocks/fixtures/seed.ts");
        const owner = fx.localUsers[0].userId;
        const staff = notices.createOperatorNotice(eventId, owner, { title: "운영진 모임", body: "9시 소강당", audience: [{ type: "STAFF" }], pinned: false, important: false, publish: true });
        const draft = notices.createOperatorNotice(eventId, owner, { title: "초안", body: "아직", audience: [{ type: "ALL" }], pinned: false, important: false, publish: false });
        return [staff.notice.noticeId, draft.notice.noticeId];
      }, s.eventId);
      for (const [what, id] of [["초안", made[1]], ["운영진 공지", made[0]]]) {
        await s.go(`/events/${s.eventId}/notices/${id}`);
        await page.getByRole("button", { name: "고치기" }).waitFor({ timeout: 30000 });
        mark(`${what}: 공유 문구 복사 버튼 ${await page.getByRole("button", { name: "공유 문구 복사" }).count()}개`);
      }
      await page.screenshot({ path: `${OUT}/03-staff-notice-no-share.png`, fullPage: true });
    }
    mark(`${label}: 페이지 오류 ${s.errors.length}건`);
    await s.ctx.close();
  }
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nFAILED: " + e + "\n"); process.exit(1); });
