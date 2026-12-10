// 신청 상세 바뀐 질문 강조 캡처 (#859, 2026-12-09). VITE_API_MOCK=1 Vite on :5173 (MSW 목, 서버 아님).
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
    const f = (label) => fields.find((x) => x.label === label).fieldId;
    const rows = ps.tableApplications(fx.localEvent.eventId);
    // 참가자가 두 번 고친다: 운영자는 처음 판 → 지금 판의 누적 차이를 본다.
    ps.reviseApplication(fx.localEvent.eventId, rows[1].applicationId, { [f("나이")]: { number: 41 } });
    const now = ps.tableApplications(fx.localEvent.eventId).find((r) => r.participantId === rows[1].participantId);
    ps.reviseApplication(fx.localEvent.eventId, now.applicationId, {
      [f("나이")]: { number: 42 },
      [f("알레르기·건강")]: { text: "견과류 알레르기가 있어요" },
    });
    await session.login({ userId: fx.localUsers[0].userId });
    return fx.localEvent.eventId;
  });
  const go = async (path) => { await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path); };
  const openFromNotification = async () => {
    await go(`/events/${EVENT}/notifications`);
    const list = p.getByRole("list", { name: "알림 목록" });
    await list.waitFor();
    await list.getByRole("link").first().click();
    await p.getByRole("heading", { name: "변경 이력" }).waitFor();
    await p.waitForTimeout(900);
  };

  await openFromNotification();
  log.push(`a) 처음 열람: 변경됨 ${await p.locator(".application-change").count()}개, scrollY ${await p.evaluate(() => document.querySelector(".operator-shell__main, main")?.scrollTop ?? window.scrollY)}`);
  await p.screenshot({ path: `${out}/a-first-view.png` });
  await p.locator(".application-change").first().screenshot({ path: `${out}/a-first-change-row.png` });
  // 값 대조용: 그려진 상자와 글자의 계산된 스타일.
  const styles = await p.evaluate(() => {
    const css = (sel, ...props) => {
      const el = document.querySelector(sel);
      const cs = getComputedStyle(el);
      return `${sel} { ${props.map((k) => `${k}: ${cs.getPropertyValue(k)}`).join("; ")} }`;
    };
    return [
      css(".application-change__box", "background-color", "padding", "border-radius"),
      css(".application-change__row--before", "padding", "gap"),
      css(".application-change__row--before .application-change__label", "color", "font-size", "font-weight", "line-height"),
      css(".application-change__row--before .application-change__value", "color", "font-size", "font-weight", "line-height", "text-decoration-line"),
      css(".application-change__divider", "background-color", "height"),
      css(".application-change__row--after", "padding", "gap"),
      css(".application-change__row--after .application-change__label", "color", "font-size", "font-weight", "line-height"),
      css(".application-change__row--after .application-change__value", "color", "font-size", "font-weight", "line-height", "text-decoration-line"),
      css(".application-change__tag", "background-color", "color", "padding", "border-radius", "font-size", "font-weight", "line-height"),
    ].join("\n");
  });
  log.push(styles);

  await openFromNotification();
  log.push(`b) 다시 열람: 변경됨 ${await p.locator(".application-change").count()}개`);
  await p.screenshot({ path: `${out}/b-second-view.png` });
  console.log(log.join("\n"));
  await b.close();
})();
