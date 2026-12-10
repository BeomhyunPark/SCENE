// 월 달력 "+N개" 팝오버·시트와 종일 체크 (#880) against Vite with VITE_API_MOCK=1.
// Usage: NODE_PATH=<playwright> node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/`);
await page.waitForFunction(() => window.sceneMock?.taskSuggest);
// 모의 서버(서비스 워커)가 요청을 맡을 때까지 기다린다.
await page.waitForFunction(() => fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: "{}" }).then((r) => r.status !== 502), null, { polling: 500, timeout: 20000 });
const api = (path, method, body) =>
  page.evaluate(async ({ path, method, body }) => (await fetch(`/api/v1/operator${path}`, { method, headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: body ? JSON.stringify(body) : undefined })).status, { path, method, body });
mark(`login ${await api("/auth/login", "POST", { userId: OWNER })}`);
const day = "2026-12-09";
for (const t of [
  { title: "버스 계약 확인", dueDate: day },
  { title: "현수막 시안 받기", dueDate: day },
  { title: "참가자 안내 문자", dueDate: day },
  { title: "장비 최종 점검", startDate: day, dueDate: day, startTime: "10:00" },
  { title: "리허설", startDate: "2026-12-08", dueDate: "2026-12-10", startTime: "14:30", dueTime: "16:00" },
  { title: "정산 서류", startDate: day, dueDate: day, startTime: "09:00" },
]) mark(`task ${t.title} ${await api(`/events/${EVENT}/tasks`, "POST", t)}`);
const go = (path) => page.evaluate((to) => { window.history.pushState({}, "", to); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
async function enterIfAsked(ready) {
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([ready.waitFor(), enter.waitFor()]);
  if (await enter.count()) { await page.getByLabel("시드 사용자").click(); await page.getByRole("option", { name: "Local owner" }).click(); await enter.click(); }
  await ready.waitFor({ timeout: 10000 });
}
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.png` });
await go(`/events/${EVENT}/tasks?view=month&month=2026-12`);
const grid = page.getByRole("grid", { name: "2026년 12월" });
await enterIfAsked(grid);
await page.getByRole("button", { name: /^\+\d개$/ }).first().click();
const pop = page.getByRole("dialog", { name: "12월 9일 (수)" });
await pop.waitFor();
mark(`popover: ${(await pop.innerText()).replace(/\n/g, " | ")}`);
mark(`create drawer opened by +N개: ${await page.getByRole("dialog", { name: "새 업무 만들기" }).count()}`);
await shot("1440-01-popover");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
mark(`box ${JSON.stringify(await pop.boundingBox())} vis ${await pop.isVisible()} bd ${JSON.stringify(await page.locator(".task-day-more__backdrop").boundingBox())}`);
mark(`after resize: dialog ${await pop.count()}, modal ${await pop.getAttribute("aria-modal").catch(() => "-")}`);
await shot("390-02-sheet");
await page.setViewportSize({ width: 1440, height: 1000 });
await page.waitForTimeout(300);
// 팝오버에서 업무를 열고, 상세에서 돌아오기
await pop.getByRole("button", { name: /정산 서류/ }).click();
await page.getByRole("textbox", { name: "업무 제목" }).waitFor();
mark(`detail url ${page.url()}`);
await shot("1440-05-detail-timed");
await page.getByRole("link", { name: "업무 목록" }).click();
await grid.waitFor();
mark(`back url ${page.url()}`);
// 서랍: 종일 켬/끔
await page.getByRole("button", { name: "업무 추가" }).click();
const drawer = page.getByRole("dialog", { name: "새 업무 만들기" });
await drawer.getByLabel("시작일").fill("2026-12-12");
await drawer.getByLabel("마감일").fill("2026-12-14");
mark(`drawer 시각 없음 text: ${(await drawer.innerText()).includes("시각 없음")}`);
await shot("1440-03-drawer-allday-on");
await drawer.getByRole("checkbox", { name: "종일" }).click();
await shot("1440-04-drawer-allday-off");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await shot("390-04-drawer-allday-off");
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
