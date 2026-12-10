// 작은 UI 다듬기(#872) 전/후 캡처. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir> <prefix: before|after>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const TASK = "00000000-0000-4000-8000-000000000040";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();
const go = (page, path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

async function setup(size) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-22T10:00:00Z"));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(({ EVENT, OWNER, TASK }) => {
    const { schedule, operator, forms, participants, tasks } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "08:00", endTime: "09:00", title: "아침 식사", place: "식당", category: "MEAL" });
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "대강당", category: "WORSHIP" });
    schedule.seedScheduleItem(EVENT, { day: 2, startTime: "08:00", endTime: "09:00", title: "아침 식사", place: "식당", category: "MEAL" });
    tasks.createTask(EVENT, OWNER, { title: "날짜 없는 업무" });
    tasks.patchTask?.(EVENT, TASK, OWNER, { version: 0, dueDate: "2027-01-22" });
    const form = forms.createForm(EVENT, OWNER, {});
    forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    ["김가람", "이나래", "박다온"].forEach((name, i) => {
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: name }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: `010-2222-33${i}0` }] : []);
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    });
  }, { EVENT, OWNER, TASK });
  await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  await page.evaluate(async ({ EVENT }) => {
    const headers = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    const forms = await (await fetch(`/api/v1/operator/events/${EVENT}/forms`)).json();
    const formId = (forms.items ?? forms)[0].formId;
    const day = { breakfast: true, lunch: true, dinner: true, worship: true };
    await fetch(`/api/v1/operator/events/${EVENT}/forms/${formId}/setup`, { method: "PUT", headers, body: JSON.stringify({
      gender: false, middleGroup: false, cell: false,
      attendance: { partial: true, worshipOnly: false, mode: "SLOTS" },
      transport: { groupBus: false, worshipShuttle: false, car: false, publicTransit: false, support: false },
      schedule: [day, day, day] }) });
  }, { EVENT });
  return { ctx, page };
}

const SHOTS = {
  "1-event-new": { path: "/events/new", paths: [1440] },
  "2-task-due": { path: `/events/${EVENT}/tasks/${TASK}` },
  "3-field-header": { path: `/events/${EVENT}/field`, clip: 220 },
  "4-sheet-controls": { path: `/events/${EVENT}/participants`, before: async (page) => { await page.getByRole("radio", { name: /스프레드시트/ }).click(); await page.waitForTimeout(300); }, clip: 420 },
  "5-schedule-next": { path: `/events/${EVENT}/schedule` },
  "5-tasks-undated": { path: `/events/${EVENT}/tasks` },
  "6-meals": { path: `/events/${EVENT}/meals` },
  "7-notices": { path: `/events/${EVENT}/notices`, clip: 360 },
};
const only = process.env.ONLY?.split(",");
for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (only && !only.includes(name)) continue;
    if (shot.paths && !shot.paths.includes(size)) continue;
    try {
      await go(page, shot.path);
      await page.waitForTimeout(800);
      if (shot.before) await shot.before(page);
      await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, clip: shot.clip ? { x: 0, y: 0, width: SIZES[size].viewport.width, height: Math.min(shot.clip * (size === 390 ? 2 : 1.6), SIZES[size].viewport.height) } : undefined });
    } catch (e) { console.error(name, size, e.message); }
  }
  await ctx.close();
}
await browser.close();
