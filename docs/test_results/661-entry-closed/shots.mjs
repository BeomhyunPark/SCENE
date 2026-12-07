// #661: 신청이 닫힌 뒤 /e/코드가 들어오기 화면으로 가는지 휴대폰 크기(390)로 실제로 연다.
// 로컬 서버(local 프로필, 8080) + pnpm dev(5173) 위에서 돌린다. 시각은 DB에서 직접 옮겨 "시간이 지난 것"을 만든다.
// Usage: node shots.mjs [outDir]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const { chromium } = createRequire(import.meta.url)(process.env.PW ?? "playwright");
const [outDir = "."] = process.argv.slice(2);
const APP = "http://localhost:5173";
const SPACE = "00000000-0000-4000-8000-000000000010";
const OWNER = "00000000-0000-4000-8000-000000000001";
const psql = (sql) => execFileSync("su", ["postgres", "-c", `psql scene -tAc "${sql}"`]).toString().trim();
const log = [];
const check = (l, ok) => { log.push(`${ok ? "OK  " : "FAIL"} ${l}`); if (!ok) process.exitCode = 1; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "t", url: APP }]);
const api = ctx.request;
const h = { "content-type": "application/json", "X-XSRF-TOKEN": "t" };
const post = async (u, d, m = "POST") => (await api.fetch(APP + u, { method: m, headers: h, data: d })).json();
await post("/api/v1/operator/auth/login", { userId: OWNER });
const ev = await post(`/api/v1/operator/spaces/${SPACE}/events`, { name: "2027 겨울 수련회" });
await post(`/api/v1/operator/events/${ev.eventId}/activate`, { expectedLifecycleVersion: 0 });
const form = await post(`/api/v1/operator/events/${ev.eventId}/forms`, {});
await post(`/api/v1/operator/events/${ev.eventId}/forms/${form.formId}`, { acceptingApplications: true }, "PATCH");
const { code } = await (await api.get(`${APP}/api/v1/operator/events/${ev.eventId}/entry`)).json();
// 들어와 있지 않은 휴대폰 = 쿠키 없는 새 컨텍스트
const open = async (name) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await c.newPage();
  await p.goto(`${APP}/e/${code}`);
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${outDir}/${name}.png` });
  const where = new URL(p.url()).pathname;
  const text = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  await c.close();
  return { where, text };
};
const sql = (c) => psql(`UPDATE forms SET ${c} WHERE event_id='${ev.eventId}'`);
let r = await open("1-open");
check(`받는 중 → 신청서 ${r.where}`, r.where.startsWith("/apply/"));
sql("opens_at = now() - interval '2 days', closes_at = now() + interval '1 day'");
r = await open("1b-inside-period");
check(`기간 안 → 신청서 ${r.where}`, r.where.startsWith("/apply/"));
sql("opens_at = now() + interval '1 day', closes_at = now() + interval '2 days'");
r = await open("2-before-open");
check(`여는 시각 전 → 신청서 ${r.where} / ${r.text.slice(0, 60)}`, r.where.startsWith("/apply/"));
sql("opens_at = now() - interval '2 days', closes_at = now() - interval '1 minute'");
r = await open("3-closes-passed");
check(`닫는 시각 지남 → 들어오기 ${r.where} / ${r.text.slice(0, 80)}`, !r.where.startsWith("/apply/") && /신청/.test(r.text));
sql("opens_at = NULL, closes_at = NULL, accepting_applications = false");
r = await open("4-switch-off");
check(`스위치로 닫음 → 들어오기 ${r.where}`, !r.where.startsWith("/apply/"));
sql("accepting_applications = true");
await post(`/api/v1/operator/events/${ev.eventId}/end`, { expectedLifecycleVersion: 1 });
r = await open("5-ended");
check(`종료된 행사 → 들어오기 ${r.where}`, !r.where.startsWith("/apply/"));
await browser.close();
console.log(log.join("\n"));
