// 참가 현황 '수정됨' 운영자별 읽음 캡처 (#844, 2026-12-09). VITE_API_MOCK=1 Vite on :5173 (MSW 목, 서버 아님).
// Usage: node capture.cjs <outDir>
const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const log = [];
  p.on("pageerror", (e) => log.push("pageerror " + e.message));
  await p.goto("http://localhost:5173/");
  await p.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  const EVENT = await p.evaluate(async () => {
    const demo = await import("/src/mocks/fixtures/demoRoster.ts");
    const ps = await import("/src/mocks/participantStore.ts");
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    const { fields } = demo.seedDemoRoster(8);
    const age = fields.find((f) => f.label === "나이");
    const rows = ps.tableApplications(fx.localEvent.eventId);
    ps.reviseApplication(fx.localEvent.eventId, rows[1].applicationId, { [age.fieldId]: { number: 41 } });
    ps.reviseApplication(fx.localEvent.eventId, rows[4].applicationId, { [age.fieldId]: { number: 52 } });
    window.__age = age.fieldId;
    await session.login({ userId: fx.localUsers[0].userId });
    return fx.localEvent.eventId;
  });
  const go = async (path) => { await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path); };
  const count = () => p.locator(".roster__tag--edited", { hasText: "수정됨" }).count();
  await go(`/events/${EVENT}/participants`);
  await p.getByRole("grid", { name: "신청자 명단" }).waitFor();
  await p.waitForTimeout(800);
  log.push(`1) 처음: 수정됨 ${await count()}개`);
  await p.screenshot({ path: `${out}/01-table-before.png` });

  const first = p.locator("td", { has: p.locator(".roster__tag--edited", { hasText: "수정됨" }) }).first();
  const name = (await first.locator("a").innerText()).trim();
  await first.locator("a").click();
  await p.getByText(/^41/).first().waitFor();
  log.push(`2) ${name} 신청 상세 열기`);
  await p.screenshot({ path: `${out}/02-detail-opened.png` });

  await p.getByRole("link", { name: "신청자 목록" }).click();
  await p.getByRole("grid", { name: "신청자 명단" }).waitFor();
  await p.waitForTimeout(800);
  log.push(`3) 목록으로 돌아옴: 수정됨 ${await count()}개 (${name} 사라짐)`);
  await p.screenshot({ path: `${out}/03-table-after-open.png` });

  await p.evaluate(async (eventId) => {
    const ps = await import("/src/mocks/participantStore.ts");
    const row = ps.tableApplications(eventId).find((r) => r.revision === 2);
    ps.reviseApplication(eventId, row.applicationId, { [window.__age]: { number: 43 } });
  }, EVENT);
  await go(`/events/${EVENT}`);
  await p.waitForTimeout(500);
  await go(`/events/${EVENT}/participants`);
  await p.getByRole("grid", { name: "신청자 명단" }).waitFor();
  await p.waitForTimeout(1200);
  log.push(`4) ${name}이 다시 고친 뒤: 수정됨 ${await count()}개`);
  await p.screenshot({ path: `${out}/04-table-after-reedit.png` });
  console.log(log.join("\n"));
  await b.close();
})();
