// #1072: 업무 상세 "AI로 체크리스트 추천" 캡처 (VITE_API_MOCK=1, 목업은 고정 목록을 돌려준다).
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";

const browser = await chromium.launch();
const sizes = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};

for (const size of [1440, 390]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.tasks && navigator.serviceWorker?.controller);
  const taskId = await page.evaluate(({ EVENT, OWNER, MANAGER }) => {
    const { tasks, schedule, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    return tasks.createTask(EVENT, OWNER, {
      title: "현수막 주문",
      dueDate: "2027-01-12",
      primaryAssigneeUserId: MANAGER,
      description: "본당 입구용 1장, 식당용 1장. 지난해 업체에 다시 맡긴다.",
      checklist: ["문구 정하기"],
    }).taskId;
  }, { EVENT, OWNER, MANAGER });
  await page.evaluate(async (userId) => {
    await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId }),
    });
  }, OWNER);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/events/${EVENT}/tasks/${taskId}`);

  // 1. 버튼: "+ 항목 추가" 옆.
  await page.getByRole("button", { name: "AI로 체크리스트 추천" }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${size}-1-button.png`, fullPage: true });

  // 2. 후보: 모두 골라진 채로, 하나 뺀다.
  await page.getByRole("button", { name: "AI로 체크리스트 추천" }).click();
  const group = page.getByRole("group", { name: "추천 항목" });
  await group.waitFor();
  await group.getByRole("checkbox", { name: "업체 견적 받기" }).uncheck();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${size}-2-candidates.png`, fullPage: true });

  // 3. 넣은 뒤.
  await group.getByRole("button", { name: /선택한 항목 추가/ }).click();
  await group.waitFor({ state: "detached" });
  await page.getByRole("checkbox", { name: "받은 물품 확인하기" }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${size}-3-added.png`, fullPage: true });
  console.log(size, "ok");
  await ctx.close();
}
await browser.close();
