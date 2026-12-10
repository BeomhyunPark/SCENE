// 화면마다 버튼 모양(높이·둥글기·테두리 색)을 모으고, 글자가 넘치거나 줄바꿈된 버튼·가로 스크롤을 찾는다 (#913).
// 사용: node measure.mjs <appUrl>   · 결과는 표준 출력(JSON 요약). 목업(VITE_API_MOCK=1) 위에서만 돈다.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const [APP] = process.argv.slice(2);
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SCREENS = [
  ["tasks", `/events/${EVENT}/tasks`], ["participants", `/events/${EVENT}/participants`],
  ["setup", `/events/${EVENT}/participants/setup`], ["schedule", `/events/${EVENT}/schedule`], ["schedule-item", "ITEM"],
  ["groups", `/events/${EVENT}/groups`], ["rooms", `/events/${EVENT}/rooms`], ["field", `/events/${EVENT}/field`],
  ["notices", `/events/${EVENT}/notices`], ["notice-new", `/events/${EVENT}/notices/new`], ["event-new", "/events/new"],
  ["event-settings", `/events/${EVENT}/settings`], ["org-plan", "/organization/plan"], ["org-members", "/organization/members"],
  ["history", `/events/${EVENT}/history`], ["home", `/events/${EVENT}`], ["operators", `/events/${EVENT}/operators`],
  ["meals", `/events/${EVENT}/meals`], ["events", "/events"], ["notice-new", `/events/${EVENT}/notices/new`],
  ["task-new", `/events/${EVENT}/tasks?new=1`], ["participant-new", `/events/${EVENT}/participants/new`], ["participate", "/participate"],
];
const browser = await pw.chromium.launch();
const report = {};
for (const [sz, opts] of Object.entries({ m: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, d: { viewport: { width: 1440, height: 1000 } } })) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  const itemId = await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(40); } catch {}
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
    const id = schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    return id;
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  for (const [name, p] of SCREENS) {
    const path = p === "ITEM" ? `/events/${EVENT}/schedule/${itemId}` : p;
    await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await page.waitForTimeout(900);
    report[`${name}-${sz}`] = await page.evaluate(() => {
      const shapes = {};
      const problems = [];
      for (const el of document.querySelectorAll(".scene-button, .scene-icon-button, .scene-select__trigger")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        const key = `${el.classList[0]} h${Math.round(r.height)} r${cs.borderTopLeftRadius}`;
        shapes[key] = (shapes[key] || 0) + 1;
        const label = el.querySelector(".scene-button__label") || el;
        const text = (el.textContent || "").trim().slice(0, 20) || el.getAttribute("aria-label") || el.className;
        if (el.scrollWidth > el.clientWidth + 1) problems.push(`overflow: ${text}`);
        if (label.getBoundingClientRect().height > 24 && !el.classList.contains("scene-select__trigger")) problems.push(`wrap: ${text} (${Math.round(label.getBoundingClientRect().height)})`);
        if (r.right > innerWidth + 1) problems.push(`offscreen: ${text}`);
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth}`);
      // 입력 칸·선택 칸·칩의 기본 테두리 색(포커스 없는 상태). 체크박스·라디오는 따로 센다.
      const fields = {};
      for (const el of document.querySelectorAll("input, textarea, .scene-select__trigger, [class*='chip'], [class*='__filter']")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || el === document.activeElement) continue;
        const cs = getComputedStyle(el);
        if (cs.borderTopStyle === "none" || cs.borderTopWidth === "0px") continue;
        const kind = el.type === "checkbox" || el.type === "radio" ? el.type : el.readOnly ? "readonly" : el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? "input" : el.classList.contains("scene-select__trigger") ? "select" : "chip";
        const key = `${kind} ${cs.borderTopColor} ${(el.className || "").toString().split(" ")[0]}`;
        fields[key] = (fields[key] || 0) + 1;
      }
      return { shapes, problems, fields };
    });
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
