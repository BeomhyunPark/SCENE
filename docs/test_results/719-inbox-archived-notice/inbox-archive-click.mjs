// Real click check for #719 (archived notice rows leave the participant inbox) against a local backend (local profile) and Vite with VITE_API_MOCK=0.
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
const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "보관 공지 알림함 확인", eventType: "RETREAT", startDate: "2027-01-22", endDate: "2027-01-24", place: "양평 수양관" });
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
    { fieldId: fields.PHONE.fieldId, text: `010-7190-000${n}` },
  ];
  if (fields.COHORT) answers.push({ fieldId: fields.COHORT.fieldId, text: `9${n}` });
  const body = await api(ctx, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: PIN, answers });
  return { ctx, name, ...body };
}
const garam = await apply("김가람", 1);
const narae = await apply("박나래", 2);

// ---- garam's phone: home with the bell, then 알림함 stays open ----

// ---- two notices for everyone; one is archived and unarchived through the operator API ----
const kept = await api(op, "POST", E("/notices"), { title: "첫날 집합 장소 안내", body: "본관 로비에서 모여요.", audience: [{ type: "ALL" }], publish: true });
const gone = await api(op, "POST", E("/notices"), { title: "[테스트] 엔터 공지", body: "보관할 공지", audience: [{ type: "ALL" }], publish: true });
const goneId = gone.notice.noticeId;

const page = await garam.ctx.newPage();
const inboxRows = async () => {
  await page.goto(`${APP}/participate/${eventId}/inbox`);
  await page.getByRole("heading", { name: "알림", level: 1 }).waitFor();
  await page.waitForTimeout(500);
  return (await page.locator("main li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
};
await page.goto(`${APP}/participate/${eventId}`);
const bell = page.getByRole("link", { name: /^알림함/ });
await bell.waitFor();
await bell.click();
await page.getByRole("heading", { name: "알림", level: 1 }).waitFor();
await page.waitForTimeout(500);
note(`1. 발행 직후 알림함 (${page.url().replace(APP, "")}): ${JSON.stringify((await page.locator("main li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ")))}`);
await shot(page, "01-inbox-before-archive");

await api(op, "POST", E(`/notices/${goneId}/archive`), { expectedVersion: 1 });
let rows = await inboxRows();
note(`2. "[테스트] 엔터 공지" 보관 뒤 알림함: ${JSON.stringify(rows)}`);
// The bell number comes from the `updates` poll (about 30 s), so it can show the old number first.
const started = Date.now();
await page.getByRole("link", { name: "알림함, 읽지 않은 알림 1개" }).waitFor({ timeout: 60_000 });
note(`   종 "알림함, 읽지 않은 알림 1개" (${((Date.now() - started) / 1000).toFixed(1)}초 뒤, updates 폴링)`);
await shot(page, "02-inbox-after-archive");

await api(op, "POST", E(`/notices/${goneId}/unarchive`), { expectedVersion: 2 });
rows = await inboxRows();
note(`3. 보관 해제 뒤 알림함: ${JSON.stringify(rows)} · 새로 고침 직후 종 "${await page.getByRole("link", { name: /^알림함/ }).getAttribute("aria-label")}"`);
const again = Date.now();
await page.getByRole("link", { name: "알림함, 읽지 않은 알림 1개" }).waitFor({ timeout: 60_000 });
note(`   종 "알림함, 읽지 않은 알림 1개" (${((Date.now() - again) / 1000).toFixed(1)}초 뒤, updates 폴링)`);
await shot(page, "03-inbox-after-unarchive");
await page.getByRole("button", { name: /엔터 공지/ }).click();
await page.getByRole("heading", { name: "[테스트] 엔터 공지", level: 1 }).waitFor();
note(`4. 다시 보이는 줄을 누르면 ${page.url().replace(`${APP}/participate/${eventId}`, "")} 공지 화면이 열림`);
await shot(page, "04-unarchived-row-opens");

writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
