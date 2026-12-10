// 버튼 모양 통일 전후 캡처 (#913). Vite + VITE_API_MOCK=1, 개발 로그인으로 들어가 화면마다 앱 안에서 이동한다.
// 사용: node shots.mjs <appUrl> <outDir> [화면,화면]   · DARK=1 이면 data-theme=dark
// 방법은 docs/test_results/648-b-ops-audit/shots.mjs를 따른다. 목업 캡처이며 실제 서버 클릭 검증이 아니다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const { chromium } = pw;
const [APP, outDir, only] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const DARK = Boolean(process.env.DARK);
const theme = DARK ? "dark" : "light";
const browser = await chromium.launch();
const sizes = {
  m: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  d: { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 },
};
const SCREENS = [
  ["tasks", `/events/${EVENT}/tasks`],
  ["participants", `/events/${EVENT}/participants`],
  ["setup", `/events/${EVENT}/participants/setup`],
  ["schedule", `/events/${EVENT}/schedule`],
  ["schedule-item", "ITEM"],
  ["groups", `/events/${EVENT}/groups`],
  ["rooms", `/events/${EVENT}/rooms`],
  ["field", `/events/${EVENT}/field`],
  ["notices", `/events/${EVENT}/notices`],
  ["notice-new", `/events/${EVENT}/notices/new`],
  ["event-new", `/events/new`],
  ["event-settings", `/events/${EVENT}/settings`],
  ["org-plan", `/organization/plan`],
  ["org-members", `/organization/members`],
  ["history", `/events/${EVENT}/history`],
  ["participant-new", `/events/${EVENT}/participants/new`],
  ["org", "/organization"],
];
const setTheme = (page) => page.evaluate((t) => { if (t === "dark") document.documentElement.setAttribute("data-theme", "dark"); }, theme);
const want = (name) => !only || only.split(",").includes(name);
for (const [sz, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: theme });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  const height = sz === "m" ? 1600 : 1300;
  const width = sz === "m" ? 390 : 1440;
  const shot = async (name) => {
    await setTheme(page);
    await page.waitForTimeout(900);
    const full = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.screenshot({ path: `${outDir}/${name}-${theme}-${sz}.png`, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, full) } });
  };
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  if (want("login")) await shot("login");
  const itemId = await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(40); } catch (e) { console.log(e); }
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
    const id = schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", title: "집회", category: "WORSHIP" });
    try { schedule.publishAsOtherOperator(EVENT); } catch (e) { console.log(e); }
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    return id;
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  const go = (to) => page.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, to);
  for (const [name, p] of SCREENS) {
    if (!want(name)) continue;
    const path = p === "ITEM" ? `/events/${EVENT}/schedule/${itemId}` : p;
    await go(path);
    await shot(name);
  }
  // 숙소: 방 추가 칸을 연 모습, 그리고 방이 있을 때의 머리줄(자동 배정·방 추가)과 "조 기준/조/방/넣기" 줄.
  if (want("rooms-add")) {
    await go(`/events/${EVENT}/rooms`);
    await page.waitForTimeout(900);
    const add = page.getByRole("button", { name: "방 추가" }).first();
    if (await add.count()) await add.click();
    await shot("rooms-add");
  }
  if (want("rooms-filled")) {
    await page.evaluate(async (E) => {
      const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
      for (let i = 1; i <= 4; i += 1) await fetch(`/api/v1/operator/events/${E}/rooms`, { method: "POST", headers: h, body: JSON.stringify({ name: `${100 + i}호`, capacity: 6 }) });
    }, EVENT);
    await go(`/events/${EVENT}/groups`);
    await page.waitForTimeout(300);
    await go(`/events/${EVENT}/rooms`);
    await shot("rooms-filled");
  }
  // 참가 현황 필터 패널(선택 칸 확인): 첫 열 머리 메뉴를 연다.
  if (want("participants-filter")) {
    await go(`/events/${EVENT}/participants`);
    await page.waitForTimeout(900);
    const menu = page.locator(".sheet-head__menu").first();
    if (await menu.count()) {
      await menu.click();
      await page.waitForTimeout(400);
      const filter = page.getByRole("menuitem", { name: /필터/ }).first();
      if (await filter.count()) await filter.click();
    }
    await shot("participants-filter");
  }
  // 공개 신청서(/apply)와 참가자 입구(/participate): 입력 칸만 함께 바뀌고 버튼 모양은 그대로.
  if (want("apply") || want("participate") || want("p-schedule") || want("p-me")) {
    const formId = await page.evaluate(async (EVENT) => {
      const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
      const list = await (await fetch(`/api/v1/operator/events/${EVENT}/forms`)).json();
      let id = list.items?.[0]?.formId;
      if (!id) id = (await (await fetch(`/api/v1/operator/events/${EVENT}/forms`, { method: "POST", headers: h, body: "{}" })).json()).formId;
      await fetch(`/api/v1/operator/events/${EVENT}/forms/${id}`, { method: "PATCH", headers: h, body: JSON.stringify({ acceptingApplications: true }) });
      return id;
    }, EVENT);
    if (want("apply")) { await go(`/apply/${EVENT}/${formId}`); await shot("apply"); }
    if (want("participate")) { await go("/participate"); await shot("participate"); }
    // 참가자 화면: 공개 신청 한 번으로 참가자 세션에 들어간다.
    if (want("p-schedule") || want("p-me")) {
      await page.evaluate(async ({ EVENT, form }) => {
        const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
        const detail = await (await fetch(`/api/v1/operator/events/${EVENT}/forms/${form}`)).json();
        const f = Object.fromEntries(detail.fields.map((x) => [x.presetKey ?? x.systemKey, x.fieldId]));
        const answers = [{ fieldId: f.NAME, text: "김가람" }, { fieldId: f.PHONE, text: "010-2222-3300" }];
        if (f.COHORT) answers.push({ fieldId: f.COHORT, text: "95" });
        await fetch(`/api/v1/public/events/${EVENT}/forms/${form}/applications`, { method: "POST", headers: h, body: JSON.stringify({ pin: "730914", answers }) });
      }, { EVENT, form: formId });
      if (want("p-schedule")) { await go(`/participate/${EVENT}/schedule`); await shot("p-schedule"); }
      if (want("p-me")) { await go(`/participate/${EVENT}/me`); await shot("p-me"); }
    }
  }
  await ctx.close();
}
await browser.close();
