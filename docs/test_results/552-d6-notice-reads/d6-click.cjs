// D6 (#552) real click: publish notices, let participants open one on their phones, and watch the
// operator's "읽음 M/N" in the notice list and detail. Desktop 1440 and phone 390.
// Usage: NODE_PATH=<playwright> node d6-click.cjs <outDir>   (local backend + Vite with VITE_API_MOCK=0)
const fs = require("fs");
const { setup, overflow, APP } = require("../517-i5-event-menu/week4-setup.cjs");
const OUT = process.argv[2];
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

(async () => {
  const s = await setup("D6 읽음 수 확인");
  const post = (title, audience, important = false) =>
    s.api(s.op, "POST", `${s.ev}/notices`, { title, body: "오늘 저녁 집회는 소강당이 아니라 대강당에서 해요.\n7시 50분까지 와 주세요.", audience: [{ type: audience }], pinned: false, important, publish: true });
  const staff = await post("운영진 모임 9시", "STAFF");
  const leaders = await post("조장 모임 안내", "LEADERS");
  const main = await post("집회 장소 변경", "ALL", true);
  const noticeId = main.notice.noticeId;
  mark(`발행: 전체 공지 알림 ${main.notifiedCount}건, 조장 공지 ${leaders.notifiedCount}건, 운영진 공지 ${staff.notifiedCount}건`);
  mark(`발행 응답 reads: 전체 ${JSON.stringify(main.notice.reads)}, 조장 ${JSON.stringify(leaders.notice.reads)}, 운영진 ${JSON.stringify(staff.notice.reads)}`);

  // 1. Operator list right after publishing.
  const op = await s.op.newPage();
  await op.goto(`${APP}/events/${s.eventId}/notices`);
  await op.getByText("집회 장소 변경").waitFor({ timeout: 30000 });
  mark(`1440 목록: ${(await op.locator(".notice-row__meta").allInnerTexts()).join(" | ")}`);
  await op.screenshot({ path: `${OUT}/01-list-1440-after-publish.png`, fullPage: true });

  // 2. Two participants open it on their phones (seeing the list alone is not reading).
  for (const [i, person] of [s.mate1, s.lead].entries()) {
    const page = await person.ctx.newPage();
    await page.goto(`${APP}/participate/${s.eventId}/notices`);
    await page.getByText("집회 장소 변경").first().waitFor({ timeout: 30000 });
    if (i === 0) {
      const listed = await s.api(s.op, "GET", `${s.ev}/notices/${noticeId}`);
      mark(`참가자 ${person.name} 공지 탭만 봄 → 운영자 reads ${JSON.stringify(listed.reads)}`);
    }
    await page.getByText("집회 장소 변경").first().click();
    await page.getByRole("heading", { name: "집회 장소 변경" }).waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    const after = await s.api(s.op, "GET", `${s.ev}/notices/${noticeId}`);
    mark(`참가자 ${person.name} 공지 상세 엶 → 운영자 reads ${JSON.stringify(after.reads)}`);
    if (i === 0) await page.screenshot({ path: `${OUT}/02-participant-390-detail.png`, fullPage: true });
    await page.close();
  }

  // 3. Operator detail; a third participant reads while it is open, and the number follows within 30 s.
  await op.goto(`${APP}/events/${s.eventId}/notices/${noticeId}`);
  await op.getByText(/읽음 2\/5/).waitFor({ timeout: 30000 });
  mark(`1440 상세 메타: ${(await op.locator(".notice-detail__meta").innerText()).trim()}`);
  await op.screenshot({ path: `${OUT}/03-detail-1440.png`, fullPage: true });
  const started = Date.now();
  await s.api(s.mate2.ctx, "POST", "/api/v1/participant/notifications/read", { target: { type: "NOTICE", id: noticeId } });
  await op.getByText(/읽음 3\/5/).waitFor({ timeout: 45000 });
  mark(`상세를 연 채로 한 명 더 읽음 → ${Math.round((Date.now() - started) / 1000)}초 뒤 "읽음 3/5"`);
  mark(`1440 가로 넘침 ${await overflow(op)}`);

  // 4. Phone list and detail.
  const phoneCtx = await s.operator(s.phone);
  const phone = await phoneCtx.newPage();
  await phone.goto(`${APP}/events/${s.eventId}/notices`);
  await phone.getByText("집회 장소 변경").waitFor({ timeout: 30000 });
  mark(`390 목록: ${(await phone.locator(".notice-row__meta").allInnerTexts()).join(" | ")}`);
  mark(`390 목록 가로 넘침 ${await overflow(phone)}`);
  await phone.screenshot({ path: `${OUT}/04-list-390.png`, fullPage: true });
  await phone.goto(`${APP}/events/${s.eventId}/notices/${noticeId}`);
  await phone.getByText(/읽음 3\/5/).waitFor({ timeout: 30000 });
  mark(`390 상세 가로 넘침 ${await overflow(phone)}`);
  await phone.screenshot({ path: `${OUT}/05-detail-390.png`, fullPage: true });

  // 5. 다시 알림 makes it unread again; a quiet edit does not.
  let current = await s.api(s.op, "GET", `${s.ev}/notices/${noticeId}`);
  current = (await s.api(s.op, "PATCH", `${s.ev}/notices/${noticeId}`, { expectedVersion: current.version, title: "집회 장소 변경 (대강당)" })).notice;
  mark(`다시 알림 없이 제목 고침 → reads ${JSON.stringify(current.reads)}`);
  current = (await s.api(s.op, "PATCH", `${s.ev}/notices/${noticeId}`, { expectedVersion: current.version, body: "대강당 2층이에요.", notify: true })).notice;
  mark(`다시 알림으로 고침 → reads ${JSON.stringify(current.reads)}`);

  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await s.browser.close();
})().catch((e) => { console.error(e); fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nFAILED: " + e + "\n"); process.exit(1); });
