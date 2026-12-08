// #834: 담당자 여러 명 + 지정 알림 캡처 (VITE_API_MOCK=1). 시계는 2027-01-05(서울)로 고정.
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
    const shared = add({ title: "신청서 마감 안내", startDate: "2027-01-04", dueDate: "2027-01-06", assigneeUserIds: [MANAGER, STAFF] });
    add({ title: "숙소 방 배정", startDate: "2027-01-11", dueDate: "2027-01-15", assigneeUserIds: [OWNER, MANAGER, STAFF] });
    add({ title: "명찰 주문", dueDate: "2027-01-08", assigneeUserIds: [STAFF] });
    return { shared: shared.taskId };
  }, { EVENT, OWNER, MANAGER, STAFF });
  await loginAs(page, OWNER);

  // 1. 목록: 담당자 이름이 쉼표로 이어진다.
  await go(page, `/events/${EVENT}/tasks?view=list`);
  await page.getByRole("link", { name: /숙소 방 배정/ }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/list-${size}.png`, fullPage: true });

  // 2. 만들기 서랍: 두 명을 고른 상태.
  await page.getByRole("button", { name: "업무 추가" }).first().click();
  const drawer = page.getByRole("dialog", { name: "새 업무 만들기" });
  await drawer.waitFor();
  await drawer.getByLabel("업무 제목").fill("간식 구매");
  const group = drawer.getByRole("group", { name: "담당자" });
  await group.getByRole("button", { name: "Local manager" }).click();
  await group.getByRole("button", { name: "Local staff" }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/create-drawer-${size}.png` });
  await drawer.getByRole("button", { name: "업무 만들기" }).click();
  await drawer.waitFor({ state: "detached" });
  log(size, "created row:", await page.getByRole("link", { name: /간식 구매/ }).textContent());

  // 3. 상세: 칩으로 담당자를 고친다.
  await go(page, `/events/${EVENT}/tasks/${ids.shared}`);
  const detailGroup = page.getByRole("group", { name: "담당자" });
  await detailGroup.waitFor();
  await detailGroup.getByRole("button", { name: "Local owner" }).click();
  await page.waitForFunction(() =>
    document.querySelector('[aria-labelledby="task-detail-assignee"] button[aria-pressed="true"]') &&
    document.querySelectorAll('[aria-labelledby="task-detail-assignee"] button[aria-pressed="true"]').length === 3,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/detail-${size}.png`, fullPage: true });

  // 4. 행사 홈의 업무 줄.
  await go(page, `/events/${EVENT}`);
  await page.getByText(/담당 Local manager, Local staff/).first().waitFor();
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
  await page.getByRole("group", { name: "담당자" }).waitFor();
  log(size, "opened:", page.url());
  await ctx.close();
}
await browser.close();
