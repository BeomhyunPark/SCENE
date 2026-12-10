// 조 편성 "간단히 보기" 캡처 (#956). Vite + VITE_API_MOCK=1, ?mockGroups=150&mockGroupCount=16 목업.
// 사용: node shots.mjs <appUrl> <outDir> <before|after|compare>
// before는 main(#948)에서, after는 이 브랜치에서 찍는다. compare는 outDir의 두 캡처를 나란히 붙인다(appUrl 안 씀).
// 목업 캡처이며 실제 서버 클릭 검증이 아니다. 150명 중 145명을 16개 조에 돌려 넣고(미배정 5명) 조마다 조장·부조장을 둔다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, outDir, mode = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const GROUPS = 16;
const ASSIGNED = 145;
const browser = await chromium.launch();

if (mode === "compare") {
  const { readFileSync } = await import("node:fs");
  const img = (file) => `data:image/png;base64,${readFileSync(`${outDir}/${file}`).toString("base64")}`;
  const page = await browser.newPage({ viewport: { width: 2000, height: 800 }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;padding:16px;background:#fff;font:600 18px 'Noto Sans KR',sans-serif;display:flex;gap:24px;align-items:flex-start">
    ${[["0-before-1440.png", "수정 전 — 한눈에 보기 (main)"], ["1-simple-1440.png", "수정 후 — 간단히 보기"]]
      .map(([file, label]) => `<figure style="margin:0;flex:1"><figcaption style="margin-bottom:8px">${label}</figcaption><img src="${img(file)}" style="width:100%;border:1px solid #dae2e4"></figure>`)
      .join("")}</body>`);
  await page.screenshot({ path: `${outDir}/3-before-after-1440.png`, fullPage: true });
  await browser.close();
  process.exit(0);
}

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript(() => { try { localStorage.setItem("scene.groups.view", "overview"); } catch {} });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/login?mockGroups=150&mockGroupCount=${GROUPS}`);
  await page.waitForFunction(() => window.sceneMock?.groups);
  await page.evaluate(async ({ EVENT, OWNER, ASSIGNED }) => {
    const { groups, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    const board = groups.readBoard(EVENT, OWNER);
    const list = (board.body ?? board).groups;
    const people = [...groups.groupPeople(EVENT)].slice(0, ASSIGNED);
    people.forEach((person, index) => groups.moveAsOtherOperator(EVENT, person.participantId, list[index % list.length].groupId));
    list.forEach((group, index) => {
      // 조장·부조장은 조의 맨 앞이 아닌 사람으로 둔다: 간단히 보기가 맨 위로 올리는지 보인다.
      const leader = people[index + list.length * 2].participantId;
      const deputy = people[index + list.length * 4].participantId;
      groups.setLeaders(EVENT, group.groupId, OWNER, { participantIds: [leader], deputyIds: index % 3 === 2 ? [] : [deputy], expectedVersion: group.version });
    });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER, ASSIGNED });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}/groups`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/groups/);
  await page.getByRole("heading", { name: new RegExp(`^전체 ${GROUPS}개 조`) }).waitFor();
  await page.waitForTimeout(1200);
  return { ctx, page };
}

const { ctx, page } = await open(1440, 1000);
if (mode === "before") {
  await page.screenshot({ path: `${outDir}/0-before-1440.png`, fullPage: true });
} else {
  await page.screenshot({ path: `${outDir}/1-simple-1440.png`, fullPage: true });
  console.log("page height", await page.evaluate(() => document.documentElement.scrollHeight));
  const second = page.locator(".event-groups__overview-card").nth(5).getByRole("button").nth(1);
  await second.click();
  await page.getByRole("dialog").waitFor();
  // 연락처는 창을 열 때 그 한 사람만 묻는다 (#956).
  await page.getByRole("dialog").getByRole("link", { name: /^010-/ }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/2-person-popover-1440.png` });
}
await ctx.close();
await browser.close();
