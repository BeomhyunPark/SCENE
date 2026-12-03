// 아이콘 버튼 정리(글자로 흉내 낸 화살표·순서·추가) 전·후 캡처. VITE_API_MOCK=1 Vite on :5199.
// 실행: NODE_PATH=<playwright 위치> node shots.cjs <before|after>
const { chromium } = require("playwright");
const path = require("path");
const APP = "http://localhost:5199";
const tag = process.argv[2] || "after";
const out = (name) => path.join(__dirname, `${tag}-${name}.png`);

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  const eventId = await page.evaluate(async () => {
    const seed = await import("/src/test/summarySeed.ts");
    const groups = await import("/src/mocks/groupStore.ts");
    const rooms = await import("/src/mocks/roomBoardStore.ts");
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    seed.seedRetreat();
    groups.seedLargeGroupBoard(seed.RETREAT, 40, 9);
    rooms.seedRooms(seed.RETREAT, 4);
    await session.login({ userId: fx.localUsers[0].userId });
    return seed.RETREAT;
  });
  const go = (to) => page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, to);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  return { ctx, page, go, overflow, errors, eventId };
}

async function run(browser, viewport, suffix) {
  const { ctx, page, go, overflow, errors, eventId } = await open(browser, viewport);
  const log = [];
  // 1. 일정 월 달력: 이전 달 · 오늘 · 다음 달
  await go(`/events/${eventId}/tasks`);
  await page.getByRole("button", { name: "월", exact: true }).click();
  await page.locator(".task-month__bar").screenshot({ path: out(`1-task-month-${suffix}`) });
  await page.getByRole("button", { name: "다음 달" }).click();
  log.push(`task-month next ok, overflow=${await overflow()}`);

  // 2. 조 편성: 조 넘기기 + 조 추가, 조 메뉴의 앞/뒤
  await go(`/events/${eventId}/groups`);
  await page.locator(".event-groups__board-head").first().waitFor();
  await page.locator(".event-groups__board-head").first().screenshot({ path: out(`2-groups-head-${suffix}`) });
  const groupMenu = page.locator(".event-groups__grid .event-groups__menu-button").first();
  await groupMenu.click();
  await page.locator(".event-groups__grid > li").first().screenshot({ path: out(`3-groups-card-menu-${suffix}`) });
  log.push(`groups overflow=${await overflow()}`);

  // 3. 숙소: 방 추가 + 방 메뉴의 앞/뒤
  await go(`/events/${eventId}/rooms`);
  await page.locator(".event-groups__board-head").first().waitFor();
  await page.locator(".event-groups__board-head").first().screenshot({ path: out(`4-rooms-head-${suffix}`) });
  const menu = page.locator(".event-groups__menu-button").nth(1);
  await menu.click();
  await page.locator(".event-rooms__grid > li").nth(1).screenshot({ path: out(`5-rooms-card-menu-${suffix}`) });
  log.push(`rooms overflow=${await overflow()}`);

  // 4. 신청서 질문: 위로 · 아래로
  await go(`/events/${eventId}/participants/setup`);
  await page.locator(".registration-setup__fields").waitFor();
  // 첫 줄(아래로만)·가운데 줄(위·아래)이 보이도록 앞의 네 질문만 자른다.
  const rows = page.locator(".registration-setup__fields > li");
  const a = await rows.nth(0).boundingBox();
  const b = await rows.nth(3).boundingBox();
  await page.screenshot({ path: out(`6-registration-setup-${suffix}`), fullPage: true, clip: { x: a.x, y: a.y, width: a.width, height: b.y + b.height - a.y } });
  log.push(`setup overflow=${await overflow()}`);
  log.push(`errors=${JSON.stringify(errors)}`);
  await ctx.close();
  return log;
}

(async () => {
  const browser = await chromium.launch();
  for (const [vp, s] of [[{ width: 1440, height: 900 }, "1440"], [{ width: 390, height: 844 }, "390"]]) {
    console.log(s, (await run(browser, vp, s)).join(" | "));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
