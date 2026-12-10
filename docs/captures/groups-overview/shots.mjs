// 조 편성 "한눈에 보기" 캡처 (#942). Vite + VITE_API_MOCK=1, ?mockGroups=150&mockGroupCount=15 목업.
// 사용: node shots.mjs <appUrl> <outDir>
// 목업 캡처이며 실제 서버 클릭 검증이 아니다. 150명 중 140명을 15개 조에 돌려 넣고 조마다 조장·부조장을 둔다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();

async function open(width, height, view) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript((v) => { try { localStorage.setItem("scene.groups.view", v); } catch {} }, view);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/login?mockGroups=150&mockGroupCount=15`);
  await page.waitForFunction(() => window.sceneMock?.groups);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    const { groups, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const board = groups.readBoard(EVENT, OWNER);
    const list = (board.body ?? board).groups;
    const people = [...groups.groupPeople(EVENT)].slice(0, 140);
    people.forEach((person, index) => groups.moveAsOtherOperator(EVENT, person.participantId, list[index % list.length].groupId));
    list.forEach((group, index) => {
      const leader = people[index].participantId;
      const deputy = people[index + list.length].participantId;
      groups.setLeaders(EVENT, group.groupId, OWNER, { participantIds: [leader], deputyIds: index % 3 === 2 ? [] : [deputy], expectedVersion: group.version });
    });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}/groups`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/groups/);
  await page.getByRole("heading", { name: /^전체 15개 조/ }).waitFor();
  await page.waitForTimeout(1200);
  return { ctx, page };
}

for (const [name, width, height, view] of [
  ["1-overview-1440", 1440, 1000, "overview"],
  ["2-overview-1920", 1920, 1080, "overview"],
  ["3-cards-switch-1440", 1440, 1000, "cards"],
]) {
  const { ctx, page } = await open(width, height, view);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: view === "overview" });
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(name, "page height", full);
  await ctx.close();
}
await browser.close();
