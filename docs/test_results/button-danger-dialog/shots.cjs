// 위험 동작·확인 창 버튼 전/후 캡처 (#564). VITE_API_MOCK=1 pnpm dev 를 띄운 뒤:
//   node shots.cjs <outDir> <before|after> <port>
// 목업 행사(2027-01 수련회)를 심고 Owner로 들어가, 진입 버튼과 확인 창을 1440(운영)·390(현장)에서 찍는다.
const { chromium } = require("playwright");
const [outDir, prefix = "after", port = "5173"] = process.argv.slice(2);
const APP = `http://localhost:${port}`;
const log = [];

async function setup(browser, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul", ...extra });
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  const seeded = await page.evaluate(async () => {
    const seed = await import("/src/test/summarySeed.ts");
    const ps = await import("/src/mocks/participantStore.ts");
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const tasks = await import("/src/mocks/taskStore.ts");
    const notices = await import("/src/mocks/noticeStore.ts");
    const schedule = await import("/src/mocks/scheduleStore.ts");
    const checkIns = await import("/src/mocks/checkInStore.ts");
    const session = await import("/src/api/session.ts");
    const r = seed.seedRetreat();
    const owner = fx.localUsers[0].userId;
    const people = [["김하나", "94", "opt_female"], ["이조원", "93", "opt_female"], ["박두리", "95", "opt_male"]];
    const apps = people.map(([n, c, g]) => r.apply({ NAME: n, COHORT: c, GENDER: { optionId: g }, ATTENDANCE: { optionId: "opt_full" } }));
    const pid = (a) => ps.tableApplications(seed.RETREAT).find((row) => row.applicationId === a).participantId;
    checkIns.seedCheckIn(seed.RETREAT, pid(apps[0]));
    tasks.addOperator(seed.RETREAT, fx.localUsers[1].userId, fx.localUsers[1].displayName, "STAFF");
    const task = tasks.createTask(seed.RETREAT, owner, { title: "명찰 준비" });
    const notice = notices.createOperatorNotice(seed.RETREAT, owner, { title: "준비물 안내", body: "성경, 세면도구를 챙겨 주세요.", audience: [{ type: "ALL" }] });
    schedule.setSchedulePeriod(seed.RETREAT, "2027-01-22", "2027-01-24");
    const item = schedule.seedScheduleItem(seed.RETREAT, { day: 1, startTime: "19:30", endTime: "21:00", title: "저녁 집회", place: "대강당" });
    await session.login({ userId: owner });
    return { eventId: seed.RETREAT, app: apps[1], taskId: task.taskId, noticeId: notice.notice?.noticeId, itemId: item };
  });
  const go = (path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  return { ctx, page, go, ...seeded };
}

async function step(name, fn) {
  try { await fn(); log.push(`ok   ${name}`); } catch (error) { log.push(`FAIL ${name}: ${String(error.message).split("\n")[0]}`); }
}

(async () => {
  const browser = await chromium.launch();
  const { page, go, eventId: e, app, taskId, noticeId, itemId } = await setup(browser, { width: 1440, height: 900 });
  const shot = (name) => page.screenshot({ path: `${outDir}/${prefix}-${name}.png` });
  const dialog = () => page.waitForSelector(".confirm-dialog__panel", { timeout: 8000 });
  const close = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(200); };
  const ev = `/events/${e}`;

  await step("task", async () => {
    await go(`${ev}/tasks/${taskId}`);
    await page.getByRole("button", { name: "업무 삭제" }).waitFor({ timeout: 8000 });
    await shot("1440-task-entry");
    await page.getByRole("button", { name: "업무 삭제" }).click(); await dialog(); await shot("1440-task-dialog"); await close();
  });
  await step("withdraw", async () => {
    await go(`${ev}/participants/${app}`);
    await page.getByRole("button", { name: "수정", exact: true }).first().click();
    const entry = page.locator(".operation-drawer__panel").getByRole("button", { name: "신청 취소", exact: true });
    await entry.waitFor({ timeout: 8000 }); await entry.scrollIntoViewIfNeeded();
    await shot("1440-withdraw-entry");
    await entry.click(); await dialog(); await shot("1440-withdraw-dialog"); await close();
  });
  await step("pin-reset", async () => {
    const pin = page.locator(".operation-drawer__panel").getByRole("button", { name: "6자리 초기화" });
    await pin.scrollIntoViewIfNeeded(); await shot("1440-pin-entry");
    await pin.click(); await page.getByRole("button", { name: "초기화", exact: true }).scrollIntoViewIfNeeded(); await shot("1440-pin-confirm");
    await page.locator(".operation-drawer__panel").getByRole("button", { name: "취소", exact: true }).first().click();
  });
  await step("drawer-unsaved", async () => {
    const memo = page.locator(".operation-drawer__panel textarea").first();
    await memo.waitFor({ timeout: 8000 }); await memo.fill("버스 대신 차로 와요");
    await page.locator(".operation-drawer__foot").getByRole("button", { name: "취소" }).click();
    await dialog(); await shot("1440-drawer-unsaved-dialog");
    await page.getByRole("button", { name: "저장하지 않고 닫기" }).click(); await page.waitForTimeout(300);
  });
  await step("address", async () => {
    await go(`${ev}/participants`);
    const btn = page.getByRole("button", { name: "주소·QR" }).first();
    await btn.waitFor({ timeout: 8000 }); await btn.click(); await dialog(); await page.waitForTimeout(600);
    await shot("1440-address-dialog"); await close();
  });
  await step("event-settings", async () => {
    await go(`${ev}/settings`);
    await page.getByRole("button", { name: "행사 종료" }).waitFor({ timeout: 8000 });
    await shot("1440-event-settings-entry");
  });
  await step("space-settings", async () => {
    await go(`/settings`);
    await page.getByRole("button", { name: "조직에서 나가기" }).waitFor({ timeout: 8000 });
    await shot("1440-space-settings-entry");
  });
  await step("notice", async () => {
    await go(`${ev}/notices/${noticeId}`);
    const more = page.getByRole("button", { name: "공지 더보기" });
    await more.waitFor({ timeout: 8000 }); await more.click();
    await page.getByRole("menuitem", { name: "지우기" }).click(); await dialog(); await shot("1440-notice-delete-dialog"); await close();
  });
  await step("operators", async () => {
    await go(`${ev}/operators`);
    await page.getByText("Local manager").first().waitFor({ timeout: 8000 });
    await page.locator(".row-menu__trigger").last().click();
    await page.getByRole("menuitem", { name: "빼기" }).click(); await dialog(); await shot("1440-operator-remove-dialog"); await close();
    await page.getByRole("button", { name: "운영자 추가" }).first().click(); await dialog(); await page.waitForTimeout(400);
    await shot("1440-operator-add-dialog"); await close();
  });
  await step("schedule", async () => {
    await go(`${ev}/schedule/${itemId}`);
    const entry = page.getByRole("button", { name: "이 일정 지우기" });
    await entry.waitFor({ timeout: 8000 }); await entry.scrollIntoViewIfNeeded();
    await shot("1440-schedule-entry");
    await entry.click(); await dialog(); await shot("1440-schedule-delete-dialog"); await close();
  });
  const phone = await setup(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  const pshot = (name) => phone.page.screenshot({ path: `${outDir}/${prefix}-${name}.png` });
  await step("field", async () => {
    await phone.go(`/events/${phone.eventId}/field`);
    const cancel = phone.page.locator('button[aria-label$=" 체크인 취소"]').first();
    await cancel.waitFor({ timeout: 8000 }); await cancel.scrollIntoViewIfNeeded();
    await pshot("390-field-entry");
    await cancel.click(); await phone.page.waitForSelector(".confirm-dialog__panel", { timeout: 8000 }); await pshot("390-field-dialog");
  });
  await step("join-pending", async () => {
    await phone.go(`/join-pending`);
    const entry = phone.page.getByRole("button", { name: "요청 취소" });
    await entry.waitFor({ timeout: 8000 }); await pshot("390-join-pending-entry");
    await entry.click(); await phone.page.getByText("가입 요청을 취소할까요?").waitFor(); await pshot("390-join-pending-confirm");
  });
  await browser.close();
  console.log(log.join("\n"));
})();
