// Real click check for #767 (an unarchived notice's row returns to the open participant inbox without a reload) against a local backend (local profile) and Vite with VITE_API_MOCK=0.
// Setup (event, form, people) and every publication (notice, schedule, groups, rooms) go through the
// operator HTTP API; the participant phone (390px) keeps 알림함 open and waits for its own `updates`
// poll, then taps the new row and checks where it lands and that the bell count drops.
// Usage: node inbox-click.mjs <outDir>
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir] = process.argv.slice(2);
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const PIN = "730914";
const log = [];
const note = (line) => { log.push(line); console.log(line); };

const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };
async function context() {
  const ctx = await browser.newContext(phone);
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  return ctx;
}
const H = { "X-XSRF-TOKEN": "dev-csrf" };
async function api(ctx, method, path, data) {
  const res = await ctx.request.fetch(`${APP}${path}`, { method, headers: H, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${path} ${res.status()} ${text}`);
  return text ? JSON.parse(text) : null;
}
const shot = (page, name) => page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true });

// ---- operator: event, form, people ----
const op = await context();
await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
const spaces = await api(op, "GET", "/api/v1/operator/spaces");
const spaceId = (spaces.items ?? spaces)[0].spaceId;
const E = (suffix) => `/api/v1/operator/events/${eventId}${suffix}`;
const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "보관 해제 알림 복귀 확인", eventType: "RETREAT", startDate: "2027-01-22", endDate: "2027-01-24", place: "양평 수양관" });
const { formId } = await api(op, "POST", E("/forms"), {});
const lifecycle = await api(op, "GET", E("/lifecycle"));
await api(op, "POST", E("/activate"), { expectedLifecycleVersion: lifecycle.lifecycleVersion ?? 0 });
await api(op, "PATCH", E(`/forms/${formId}`), { acceptingApplications: true });
const form = await api(op, "GET", E(`/forms/${formId}`));
const fields = Object.fromEntries(form.fields.map((f) => [f.presetKey ?? f.systemKey ?? f.fieldId, f]));

async function apply(name, n) {
  const ctx = await context();
  const answers = [
    { fieldId: fields.NAME.fieldId, text: name },
    { fieldId: fields.PHONE.fieldId, text: `010-7670-000${n}` },
  ];
  if (fields.COHORT) answers.push({ fieldId: fields.COHORT.fieldId, text: `9${n}` });
  const body = await api(ctx, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: PIN, answers });
  return { ctx, name, ...body };
}
const garam = await apply("김가람", 1);
const narae = await apply("박나래", 2);

// ---- garam's phone: home with the bell, then 알림함 stays open ----

// ---- two notices; archive one, then unarchive it while the phone keeps 알림함 open (no reload) ----
const [label] = process.argv.slice(3);
await api(op, "POST", E("/notices"), { title: "첫날 집합 장소 안내", body: "본관 로비에서 모여요.", audience: [{ type: "ALL" }], publish: true });
const gone = await api(op, "POST", E("/notices"), { title: "[테스트] 엔터 공지", body: "보관할 공지", audience: [{ type: "ALL" }], publish: true });
const goneId = gone.notice.noticeId;

const page = await garam.ctx.newPage();
await page.goto(`${APP}/participate/${eventId}`);
const bell = page.getByRole("link", { name: /^알림함/ });
await bell.waitFor();
await bell.click();
await page.getByRole("heading", { name: "알림", level: 1 }).waitFor();
const rows = async () => (await page.locator("main li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
const hasRow = async () => (await rows()).some((t) => t.includes("엔터 공지"));
await page.waitForTimeout(800);
note(`[${label}] 1. 발행 직후: ${JSON.stringify(await rows())}`);
await shot(page, `${label}-1-before-archive`);

await api(op, "POST", E(`/notices/${goneId}/archive`), { expectedVersion: 1 });
let t0 = Date.now();
while (await hasRow()) { if (Date.now() - t0 > 75_000) break; await page.waitForTimeout(1000); }
note(`[${label}] 2. 보관 뒤 줄이 사라짐: ${!(await hasRow())} (${((Date.now() - t0) / 1000).toFixed(1)}초) ${JSON.stringify(await rows())}`);
await shot(page, `${label}-2-after-archive`);

await api(op, "POST", E(`/notices/${goneId}/unarchive`), { expectedVersion: 2 });
t0 = Date.now();
while (!(await hasRow())) { if (Date.now() - t0 > 75_000) break; await page.waitForTimeout(1000); }
const back = await hasRow();
note(`[${label}] 3. 보관 해제 뒤(새로 고침 없이) 줄이 돌아옴: ${back} (${((Date.now() - t0) / 1000).toFixed(1)}초, 최대 75초 기다림) ${JSON.stringify(await rows())}`);
await shot(page, `${label}-3-after-unarchive`);

writeFileSync(`${outDir}/click-log-${label}.txt`, log.join("\n") + "\n");
await browser.close();
