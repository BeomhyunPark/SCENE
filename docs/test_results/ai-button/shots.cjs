// AI 버튼 공통 표시 캡처. VITE_API_MOCK=1 Vite on :5199 (MSW 목업).
// 실행: NODE_PATH=<playwright 위치> node shots.cjs
const { chromium } = require("playwright");
const path = require("path");
const APP = "http://127.0.0.1:5199";
const out = (name) => path.join(__dirname, `${name}.png`);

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
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    seed.seedFourApplicants();
    groups.seedLargeGroupBoard(seed.RETREAT, 40, 9);
    await session.login({ userId: fx.localUsers[0].userId });
    return seed.RETREAT;
  });
  const go = (to) => page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, to);
  return { ctx, page, go, errors, eventId };
}

async function seedLeaders(page, eventId) {
  await page.evaluate(async (id) => {
    const store = await import("/src/mocks/groupStore.ts");
    const board = await (await fetch(`/api/v1/operator/events/${id}/group-board`)).json();
    board.groups.forEach((group, index) => store.moveAsOtherOperator(id, board.participants[index].participantId, group.groupId, true));
  }, eventId);
}

// 6b. AI를 쓸 수 없을 때: 일반 버튼 「자동 편성」 (서버가 규칙으로 배정).
async function runNoAi(browser, viewport, suffix) {
  const { ctx, page, go, errors, eventId } = await open(browser, viewport);
  await page.evaluate(async () => {
    const { worker } = await import("/src/mocks/browser.ts");
    const { http, HttpResponse } = await import("/node_modules/.vite/deps/msw.js").catch(() => import("/@id/msw"));
    worker.use(http.get("/api/v1/operator/task-suggest", () => HttpResponse.json({ available: false })));
  });
  await seedLeaders(page, eventId);
  await go(`/events/${eventId}/groups`);
  const button = page.getByRole("button", { name: "자동 편성", exact: true });
  await button.waitFor();
  await page.waitForTimeout(500);
  const box = page.locator(".event-groups__auto");
  await box.scrollIntoViewIfNeeded();
  await box.screenshot({ path: out(`6b-groups-auto-no-ai-${suffix}`) });
  await ctx.close();
  return errors;
}

async function run(browser, viewport, suffix) {
  const { ctx, page, go, errors, eventId } = await open(browser, viewport);
  const shot = async (name, locator) => { await locator.scrollIntoViewIfNeeded(); await locator.screenshot({ path: out(`${name}-${suffix}`) }); };

  // 1. 업무 추천
  await go(`/events/${eventId}/tasks`);
  await page.getByRole("button", { name: /추천 업무 보기/ }).click().catch(() => {});
  await page.getByRole("button", { name: /AI로 추천 받기/ }).waitFor();
  // 모바일 하단 메뉴가 줄을 가리므로 이 캡처에서만 숨긴다.
  await page.addStyleTag({ content: "nav[aria-label], .app-bottom-nav, [class*='bottom-nav'] { visibility: hidden !important; }" });
  await shot("1-task-suggest", page.locator(".task-suggest"));

  // 2. 회고 초안
  await page.evaluate(async (id) => { (await import("/src/mocks/operatorStore.ts")).setLifecycle(id, "ENDED", 4); }, eventId);
  await go(`/events/${eventId}/retrospective`);
  await page.getByRole("button", { name: /AI로 초안 받기/ }).waitFor();
  await shot("2-retrospective", page.locator(".retro-draft"));

  await page.evaluate(async (id) => { (await import("/src/mocks/operatorStore.ts")).setLifecycle(id, "ACTIVE", 5); }, eventId);

  // 3. 공지 다듬기
  await go(`/events/${eventId}/notices/new`);
  await page.getByLabel("내용").fill("이번 주 토요일 수련회 안내입니다. 오전 9시까지 도착해 주세요.");
  await page.getByRole("button", { name: /AI로 다듬기/ }).waitFor();
  await shot("3-notice-polish", page.getByRole("button", { name: /AI로 다듬기/ }).locator("xpath=ancestor::*[self::form or self::div][1]"));

  // 4. 일정표 붙여넣기
  await go(`/events/${eventId}/schedule/paste`);
  await page.locator("textarea").first().fill("1일차 09:00 환영 10:00 예배 12:00 점심");
  await page.getByRole("button", { name: /AI로 표 만들기/ }).waitFor();
  await shot("4-schedule-paste", page.locator(".schedule-paste__bar"));
  // 4b. primary 버튼 hover (마우스를 올린 채 캡처하려고 화면 전체 대신 막대 영역만 잘라 찍는다)
  const primary = page.getByRole("button", { name: /AI로 표 만들기/ });
  await primary.hover();
  await page.waitForTimeout(300);
  await shot("4b-schedule-paste-hover", page.locator(".schedule-paste__bar"));
  await page.mouse.move(0, 0);

  // 5. 시트 채팅 패널 머리
  await go(`/events/${eventId}/participants`);
  await page.getByRole("radio", { name: "스프레드시트" }).click();
  const chat = page.getByRole("button", { name: /AI에게 부탁하기/ });
  await chat.waitFor({ timeout: 15000 });
  await chat.click();
  await shot("5-sheet-chat", page.locator(".sheet-chat__head"));

  // 6. 자동 편성: 조마다 조장을 정하고, 조원 일부는 미배정으로 남긴다.
  await seedLeaders(page, eventId);
  await go(`/events/${eventId}/groups`);
  await page.getByRole("button", { name: /AI로 자동 편성/ }).waitFor();
  await shot("6-groups-auto", page.locator(".event-groups__auto"));

  await ctx.close();
  return errors;
}

(async () => {
  const browser = await chromium.launch();
  for (const [vp, suffix] of [[{ width: 1440, height: 900 }, "1440"], [{ width: 390, height: 844 }, "390"]]) {
    try { console.log(suffix, "no-ai errors:", await runNoAi(browser, vp, suffix)); } catch (e) { console.log(suffix, "no-ai FAIL", String(e).split("\n").slice(0, 4).join(" | ")); }
    try { console.log(suffix, "errors:", await run(browser, vp, suffix)); } catch (e) { console.log(suffix, "FAIL", String(e).split("\n").slice(0, 4).join(" | ")); }
  }
  await browser.close();
})();
