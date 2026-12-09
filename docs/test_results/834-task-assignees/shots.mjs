// #834: 주 담당자 + 부담당자, 지정 알림 캡처 (VITE_API_MOCK=1). 시계는 2027-01-05(서울)로 고정.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const STAFF = "00000000-0000-4000-8000-000000000003";

const browser = await chromium.launch();
const sizes = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};
const log = (...a) => console.log(...a);

async function go(page, to) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
}

async function loginAs(page, userId) {
  const status = await page.evaluate(async (userId) => {
    const response = await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId }),
    });
    return response.status;
  }, userId);
  if (status !== 200) throw new Error(`login ${status}`);
}

for (const size of [1440, 390]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.tasks && window.sceneMock?.schedule && navigator.serviceWorker?.controller);
  const ids = await page.evaluate(({ EVENT, OWNER, MANAGER, STAFF }) => {
    const { tasks, schedule, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    const add = (body) => tasks.createTask(EVENT, OWNER, body);
    const shared = add({ title: "신청서 마감 안내", startDate: "2027-01-04", dueDate: "2027-01-06", primaryAssigneeUserId: MANAGER, secondaryAssigneeUserIds: [STAFF] });
    add({ title: "숙소 방 배정", startDate: "2027-01-11", dueDate: "2027-01-15", primaryAssigneeUserId: MANAGER, secondaryAssigneeUserIds: [OWNER, STAFF] });
    add({ title: "명찰 주문", dueDate: "2027-01-08", primaryAssigneeUserId: STAFF });
    return { shared: shared.taskId };
  }, { EVENT, OWNER, MANAGER, STAFF });
  await loginAs(page, OWNER);

  // 1. 목록: "주 담당자 외 n명".
  await go(page, `/events/${EVENT}/tasks?view=list`);
  await page.getByRole("link", { name: /숙소 방 배정/ }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/list-${size}.png`, fullPage: true });

  // 2. 만들기 서랍: 주 담당자를 고르면 부담당자 칩이 열린다.
  await page.getByRole("button", { name: "업무 추가" }).first().click();
  const drawer = page.getByRole("dialog", { name: "새 업무 만들기" });
  await drawer.waitFor();
  await drawer.getByLabel("업무 제목").fill("간식 구매");
  await drawer.getByRole("combobox", { name: "주 담당자" }).click();
  await page.getByRole("option", { name: "Local manager" }).click();
  const group = drawer.getByRole("group", { name: "부담당자" });
  await group.getByRole("button", { name: "Local staff" }).click();
  await group.getByRole("button", { name: "Local owner" }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/create-drawer-${size}.png` });
  await drawer.getByRole("button", { name: "업무 만들기" }).click();
  await drawer.waitFor({ state: "detached" });
  log(size, "created row:", await page.getByRole("link", { name: /간식 구매/ }).textContent());

  // 3. 상세: 주 담당자 선택 칸과 부담당자 칩. 칩으로 부담당자를 더한다.
  await go(page, `/events/${EVENT}/tasks/${ids.shared}`);
  const detailGroup = page.getByRole("group", { name: "부담당자" });
  await detailGroup.waitFor();
  await detailGroup.getByRole("button", { name: "Local owner" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-labelledby="task-detail-secondary"] button[aria-pressed="true"]').length === 2,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/detail-${size}.png`, fullPage: true });

  // 4. 행사 홈의 업무 줄.
  await go(page, `/events/${EVENT}`);
  await page.getByText(/담당 Local manager 외 \d명/).first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/event-home-${size}.png`, fullPage: true });

  // 5. Local manager로 들어가 알림을 본다.
  await loginAs(page, MANAGER);
  await go(page, `/events/${EVENT}/notifications`);
  const list = page.getByRole("list", { name: "알림 목록" });
  await list.waitFor();
  await page.waitForTimeout(300);
  log(size, "manager notifications:", (await list.innerText()).replace(/\s+/g, " "));
  await page.screenshot({ path: `${outDir}/notifications-${size}.png`, fullPage: true });
  await list.getByRole("link").first().click();
  await page.getByRole("combobox", { name: "주 담당자" }).waitFor();
  log(size, "opened:", page.url());

  // 6. Local staff로 들어가 부담당자 알림을 본다.
  await loginAs(page, STAFF);
  await go(page, `/events/${EVENT}`);
  await page.waitForTimeout(300);
  await go(page, `/events/${EVENT}/notifications`);
  const staffList = page.getByRole("list", { name: "알림 목록" });
  await staffList.waitFor();
  await page.waitForTimeout(300);
  log(size, "staff notifications:", (await staffList.innerText()).replace(/\s+/g, " "));
  await page.screenshot({ path: `${outDir}/notifications-staff-${size}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
