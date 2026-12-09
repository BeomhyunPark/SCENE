// #873 화면 이동 일관성 전/후. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node nav-shots.mjs <appUrl> <outDir> <prefix: before|after>
// 로그인·시드는 docs/test_results/487-select/select-shots.mjs의 setup과 같다. 목업 시각은 2027-01-23 14:30(KST, 2일차)로 고정.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const browser = await chromium.launch();
const go = async (page, path) => {
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  await page.waitForTimeout(800);
};
const shot = (page, name, clip) => page.screenshot({ path: `${outDir}/${prefix}-${name}.png`, ...(clip ? { clip } : {}) });

async function setup(size, { login = true } = {}) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-23T05:30:00Z"));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  const formId = await page.evaluate(({ EVENT, OWNER }) => {
    const { schedule, operator, forms, participants } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    schedule.seedScheduleItem(EVENT, { day: 1, startTime: "13:30", endTime: "15:30", title: "도착·등록", place: "로비", category: "WORSHIP" });
    schedule.seedScheduleItem(EVENT, { day: 2, startTime: "13:00", endTime: "15:00", title: "조별 활동", place: "소강당", category: "WORSHIP" });
    schedule.seedScheduleItem(EVENT, { day: 2, startTime: "14:00", endTime: "16:00", title: "자유 시간", place: "숙소", category: "WORSHIP" });
    schedule.seedScheduleItem(EVENT, { day: 3, startTime: "14:00", endTime: "15:00", title: "파송 예배", place: "대강당", category: "WORSHIP" });
    const form = forms.createForm(EVENT, OWNER, {});
    forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    ["김가람", "이나래", "박다온"].forEach((name, i) => {
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: name }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: `010-2222-33${i}0` }] : []);
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    });
    return form.formId;
  }, { EVENT, OWNER });
  if (login) await page.evaluate(async (OWNER) => {
    const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
    if (!r.ok) throw new Error(`login ${r.status}`);
  }, OWNER);
  return { ctx, page, formId };
}

// 1. 하단 탭 (390)
{
  const { ctx, page } = await setup(390);
  for (const p of ["schedule", "meals", "tasks", "notices", "field"]) {
    await go(page, `/events/${EVENT}/${p}`);
    await shot(page, `1-bottomnav-${p}-390`, { x: 0, y: 844 - 120, width: 390, height: 120 });
  }
  await ctx.close();
}
// 2·3. 머리(← 뒤로)·본문 시작 위치
for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  for (const p of ["", "/participants", "/operators", "/settings", "/field", "/groups", "/participants/setup"]) {
    await go(page, `/events/${EVENT}${p}`);
    const x = await page.evaluate(() => Math.round(document.querySelector(".operator-shell__heading")?.getBoundingClientRect().x ?? -1));
    if (size === 1440) console.log(`${prefix} heading x ${p || "/"}: ${x}`);
    const name = (p || "/home").slice(1).replace("/", "-");
    await shot(page, `2-header-${name}-${size}`, size === 1440 ? { x: 0, y: 0, width: 1440, height: 360 } : { x: 0, y: 0, width: 390, height: 260 });
  }
  await ctx.close();
}
// 4. 참가자 헤더 (390)
{
  const { ctx, page, formId } = await setup(390, { login: false });
  for (const [name, p] of [["apply", `/apply/${EVENT}/${formId}`], ["participate", "/participate"], ["participant-home", `/participate/${EVENT}`]]) {
    await go(page, p);
    const r = await page.evaluate(() => { const h = document.querySelector("header"); const i = h.querySelector("img").getBoundingClientRect(); return `${h.getBoundingClientRect().height} logo x=${i.x} w=${i.width}`; });
    console.log(`${prefix} participant header ${name}: ${r}`);
    await shot(page, `4-participant-header-${name}-390`, { x: 0, y: 0, width: 390, height: 140 });
  }
  await ctx.close();
}
// 5. 조 편성 공개 확인창
for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  await go(page, `/events/${EVENT}/groups`);
  const boxes = page.getByRole("checkbox");
  await boxes.nth(1).check({ force: true });
  await boxes.nth(2).check({ force: true });
  await page.getByRole("button", { name: "참가자에게 공개" }).click();
  await page.waitForTimeout(400);
  const hit = await page.evaluate(() => { const b = document.querySelector(".event-groups__bar").getBoundingClientRect(); return document.elementFromPoint(b.x + 20, b.y + b.height / 2).className; });
  console.log(`${prefix} groups ${size}: point on bar hits .${hit}`);
  await shot(page, `5-groups-publish-dialog-${size}`);
  await ctx.close();
}
// 6. 일정표 '지금' 선 (1440, 390)
for (const size of [1440, 390]) {
  const { ctx, page } = await setup(size);
  await go(page, `/events/${EVENT}/schedule`);
  await page.locator(".timetable__now").first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -200));
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => [...document.querySelectorAll(".timetable__now")].map((n) => { const b = n.getBoundingClientRect(); return `x=${Math.round(b.x)}..${Math.round(b.right)}`; }).join(", "));
  console.log(`${prefix} now line ${size}: ${r}`);
  await shot(page, `6-schedule-now-${size}`);
  await ctx.close();
}
await browser.close();
