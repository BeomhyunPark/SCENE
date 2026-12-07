// #770: 취소한 업무 상세 전/후 캡처 (VITE_API_MOCK=1). 실제로 "업무 취소"를 눌러 취소한 뒤 상세를 찍는다.
// Usage: NODE_PATH=$(npm root -g) node shots.mjs <appUrl> <outDir> <before|after>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, phase] = process.argv.slice(2);
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const sizes = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};
const browser = await chromium.launch();
for (const size of [1440, 390]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.tasks);
  const taskId = await page.evaluate(({ EVENT, OWNER }) => {
    const { operator, tasks } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    return tasks.createTask(EVENT, OWNER, { title: "명찰 주문", dueDate: "2027-01-08" }).taskId;
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/tasks/${taskId}`);
  const enter = page.getByRole("button", { name: "들어가기" });
  const cancel = page.getByRole("button", { name: "업무 취소" });
  await Promise.race([cancel.waitFor(), enter.waitFor()]);
  if (await enter.count()) await enter.click();
  await cancel.waitFor();
  await page.screenshot({ path: `${outDir}/${phase}-1-active-${size}.png`, fullPage: true });
  await cancel.click();
  await page.getByRole("dialog").getByRole("button", { name: "업무 취소" }).click();
  await cancel.waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  const names = await page.getByRole("button").evaluateAll((b) => b.map((x) => x.textContent.trim()).filter(Boolean));
  console.log(phase, size, "buttons after cancel:", JSON.stringify(names));
  console.log(phase, size, "업무 완료 visible:", await page.getByRole("button", { name: "업무 완료" }).count());
  await page.screenshot({ path: `${outDir}/${phase}-2-cancelled-${size}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
