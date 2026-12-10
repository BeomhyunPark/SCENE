// 전 화면 컨트롤 크기 실측 (#913). 운영·공개·참가자 화면을 1440·390으로 돌며
// button, input, select, textarea, [role=button], [role=tab], 공용 Select 트리거의 높이·둥글기를 모으고 규칙에서 벗어난 것을 센다.
// 사용: node audit.mjs <appUrl> <out.json>   (VITE_API_MOCK=1 목업 위에서만)
//
// 규칙(2026-12-10 사용자 결정): 모든 화면·크기에서 컨트롤 높이는 기본 32 · 촘촘한 자리 28 두 단계, 둥글기 8(칩 999).
// 한 줄에 나란히 놓인 컨트롤은 같은 높이여야 한다(세로 가운데가 4px 안, 가로 간격 24px 안인 이웃).
// "컨트롤처럼 보이는 것"만 잰다: 테두리나 바탕이 있는 버튼, 글자 입력 칸, 선택 칸.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const pw = require("playwright");
const [APP, OUT] = process.argv.slice(2);
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const OPERATOR = [
  ["home", `/events/${EVENT}`], ["tasks", `/events/${EVENT}/tasks`], ["task-detail", "TASK"], ["participants", `/events/${EVENT}/participants`],
  ["participant-new", `/events/${EVENT}/participants/new`], ["setup", `/events/${EVENT}/participants/setup`],
  ["summary", `/events/${EVENT}/participants/summary`], ["schedule", `/events/${EVENT}/schedule`], ["schedule-item", "ITEM"],
  ["schedule-paste", `/events/${EVENT}/schedule/paste`], ["groups", `/events/${EVENT}/groups`], ["rooms", `/events/${EVENT}/rooms`],
  ["meals", `/events/${EVENT}/meals`], ["field", `/events/${EVENT}/field`], ["notices", `/events/${EVENT}/notices`],
  ["notice-new", `/events/${EVENT}/notices/new`], ["notifications", `/events/${EVENT}/notifications`], ["operators", `/events/${EVENT}/operators`],
  ["history", `/events/${EVENT}/history`], ["event-settings", `/events/${EVENT}/settings`], ["events", "/events"], ["event-new", "/events/new"],
  ["org", "/organization"], ["org-members", "/organization/members"], ["org-plan", "/organization/plan"],
];
const PUBLIC = [["login", "/login"], ["apply", "APPLY"], ["participate-entry", "/participate"]];
const PARTICIPANT = [["p-home", `/participate/${EVENT}`], ["p-schedule", `/participate/${EVENT}/schedule`], ["p-me", `/participate/${EVENT}/me`], ["p-notices", `/participate/${EVENT}/notices`]];

const collect = () => {
  const out = [];
  const seen = new Set();
  const sel = "button, input, select, textarea, [role=button], [role=tab], a.scene-button, .scene-select__trigger";
  for (const el of document.querySelectorAll(sel)) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (el.closest(".operator-shell__sidebar, .operator-bottom-nav, .mock-banner, [class*='mock-banner'], .participant-tab-bar, nav")) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === "hidden") continue;
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName === "INPUT" && ["checkbox", "radio", "hidden", "range", "color", "file"].includes(type)) continue;
    const bordered = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && !cs.borderTopColor.endsWith(", 0)") && cs.borderTopColor !== "transparent";
    const filled = cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
    const isField = el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.classList.contains("scene-select__trigger");
    // 테두리도 바탕도 없는 글자 버튼·아이콘 버튼·탭은 컨트롤 크기 규칙 밖이다.
    if (!isField && !bordered && !filled) continue;
    // 바깥 상자가 테두리를 그리는 입력 칸(행사 만들기처럼)은 상자 쪽을 잰다.
    let box = el, br = r, bcs = cs;
    if (isField && !bordered && el.tagName !== "TEXTAREA") {
      const p = el.parentElement;
      const pcs = p && getComputedStyle(p);
      if (pcs && parseFloat(pcs.borderTopWidth) > 0) { box = p; br = p.getBoundingClientRect(); bcs = pcs; }
    }
    const cls = (box.className && box.className.toString ? box.className.toString() : "").split(/\s+/).filter((c) => !c.startsWith("scene-press")).slice(0, 2).join(".");
    const kind = el.tagName === "TEXTAREA" ? "textarea" : isField ? (el.tagName === "INPUT" ? "input" : "select") : /chip|filter|segment|__choice/.test(cls) ? "chip" : "button";
    const radius = Math.round(parseFloat(bcs.borderTopLeftRadius));
    // 바깥 틀이 크기를 맞추는 안쪽 칸: 월/목록·줄 간격 토글, 도구 묶음, 행사 만들기 바깥 상자 안의 선택 칸.
    const inner = Boolean(el.closest(".scene-segmented, .roster__segmented, .scene-button-group, .event-create__control"));
    out.push({ kind, cls, inner, x: Math.round(br.left), y: Math.round(br.top), w: Math.round(br.width), h: Math.round(br.height), r: radius, t: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim().slice(0, 24) });
  }
  return out;
};

const browser = await pw.chromium.launch();
const result = {};
for (const [sz, opts] of Object.entries({ d: { viewport: { width: 1440, height: 1000 } }, m: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } })) {
  const ctx = await browser.newContext({ ...opts, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  const go = (to) => page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, to);
  const visit = async (name, path) => { await go(path); await page.waitForTimeout(1000); result[`${name}@${sz}`] = await page.evaluate(collect); };
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await visit("login", "/login");
  const ids = await page.evaluate(async ({ EVENT, OWNER }) => {
    const { schedule, operator, demo } = window.sceneMock;
    try { demo.seedDemoRoster(40); } catch {}
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-15", "2027-01-17");
    const item = schedule.seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const list = await (await fetch(`/api/v1/operator/events/${EVENT}/forms`)).json();
    let form = list.items?.[0]?.formId;
    if (!form) form = (await (await fetch(`/api/v1/operator/events/${EVENT}/forms`, { method: "POST", headers: h, body: "{}" })).json()).formId;
    await fetch(`/api/v1/operator/events/${EVENT}/forms/${form}`, { method: "PATCH", headers: h, body: JSON.stringify({ acceptingApplications: true }) });
    const tasks = await (await fetch(`/api/v1/operator/events/${EVENT}/tasks`)).json().catch(() => ({}));
    return { item, form, task: (tasks.items ?? tasks.tasks ?? [])[0]?.taskId };
  }, { EVENT, OWNER });
  await go(`/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  for (const [name, p] of OPERATOR) {
    if (p === "TASK" && !ids.task) continue;
    await visit(name, p === "ITEM" ? `/events/${EVENT}/schedule/${ids.item}` : p === "TASK" ? `/events/${EVENT}/tasks/${ids.task}` : p);
  }
  for (const [name, p] of PUBLIC) await visit(name, p === "APPLY" ? `/apply/${EVENT}/${ids.form}` : p);
  // 참가자 세션: 공개 신청 한 번으로 들어간다.
  await page.evaluate(async ({ EVENT, form }) => {
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    const detail = await (await fetch(`/api/v1/operator/events/${EVENT}/forms/${form}`)).json();
    const f = Object.fromEntries(detail.fields.map((x) => [x.presetKey ?? x.systemKey, x.fieldId]));
    const answers = [{ fieldId: f.NAME, text: "김가람" }, { fieldId: f.PHONE, text: "010-2222-3300" }];
    if (f.COHORT) answers.push({ fieldId: f.COHORT, text: "95" });
    await fetch(`/api/v1/public/events/${EVENT}/forms/${form}/applications`, { method: "POST", headers: h, body: JSON.stringify({ pin: "730914", answers }) });
  }, { EVENT, form: ids.form });
  for (const [name, p] of PARTICIPANT) await visit(name, p);
  await ctx.close();
}
await browser.close();

const nested = (it) => it.inner;
const off = [];
const rows = [];
for (const [key, items] of Object.entries(result)) {
  const live = items.filter((it) => !it.inner && it.kind !== "textarea");
  // 한 줄 비교에는 도구 묶음 안 버튼도 넣는다(묶음 높이 = 버튼 높이).
  const rowItems = items.filter((it) => it.kind !== "textarea" && (!it.inner || /scene-button/.test(it.cls)));
  for (const it of live) {
    const want = it.kind === "chip" ? [28] : [32, 28];
    const badH = !want.includes(it.h);
    const badR = !(it.r === 8 || it.r >= 100 || (it.kind === "chip" && it.r >= 14));
    if (badH || badR) off.push({ screen: key, ...it, want: want.join("/"), why: [badH ? `h${it.h}` : "", badR ? `r${it.r}` : ""].filter(Boolean).join(" ") });
  }
  // 한 줄 이웃: 세로 가운데가 4px 안이고 가로 간격이 24px 안.
  for (let a = 0; a < rowItems.length; a += 1) {
    for (let b = a + 1; b < rowItems.length; b += 1) {
      const p = rowItems[a], q = rowItems[b];
      const cy = Math.abs(p.y + p.h / 2 - (q.y + q.h / 2));
      const gap = Math.max(p.x, q.x) - Math.min(p.x + p.w, q.x + q.w);
      if (cy <= 4 && gap >= 0 && gap <= 24 && p.h !== q.h) rows.push({ screen: key, a: `${p.kind} ${p.cls} "${p.t}" ${p.h}`, b: `${q.kind} ${q.cls} "${q.t}" ${q.h}` });
    }
  }
}
writeFileSync(OUT, JSON.stringify({ result, off, rows }, null, 1));
console.log(`screens ${Object.keys(result).length}, controls ${Object.values(result).reduce((n, a) => n + a.length, 0)}, off-rule ${off.length}, row mismatches ${rows.length}`);
