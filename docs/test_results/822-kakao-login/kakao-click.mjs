// Real click check for #822 (DEC-111) against a local backend (local profile, fake Kakao because
// scene.kakao.* is empty) and Vite with VITE_API_MOCK=0. The event and form are made through the
// HTTP API; the participant's Kakao apply, Kakao sign-in on another browser, the path without Kakao,
// the withdraw text and the operator's birth-date reset are clicked. Every screenshot is 390 wide.
// Usage: node kakao-click.mjs <outDir>
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir] = process.argv.slice(2);
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const note = (line) => { log.push(line); console.log(line); };
const sql = (q) => execFileSync("docker", ["exec", "scene-local-postgres-1", "psql", "-U", "scene", "-d", "scene", "-Atc", q]).toString().trim();
const shot = (page, name, full = false) => page.screenshot({ path: `${outDir}/${name}.png`, fullPage: full });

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

// ---- operator, event, form taking applications ----
const op = await context();
await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
const spaces = await api(op, "GET", "/api/v1/operator/spaces");
const spaceId = (spaces.items ?? spaces)[0].spaceId;
const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "카카오 확인 수련회" });
sql(`UPDATE events SET start_date = '2027-01-22', end_date = '2027-01-24' WHERE id = '${eventId}'`);
const { formId } = await api(op, "POST", `/api/v1/operator/events/${eventId}/forms`, {});
const lifecycle = await api(op, "GET", `/api/v1/operator/events/${eventId}/lifecycle`);
await api(op, "POST", `/api/v1/operator/events/${eventId}/activate`, { expectedLifecycleVersion: lifecycle.lifecycleVersion ?? 0 });
await api(op, "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { acceptingApplications: true, acceptingEdits: true });
const { code } = await api(op, "GET", `/api/v1/operator/events/${eventId}/entry`);
note(`event ${eventId} form ${formId} 짧은 주소 /e/${code}`);

async function answer(page, name, phoneNumber, cohort) {
  await page.getByLabel(/^이름/).fill(name);
  await page.getByLabel(/^전화/).fill(phoneNumber);
  const cohortBox = page.getByLabel(/^또래/);
  if (await cohortBox.count()) await cohortBox.fill(cohort);
  const consent = page.getByRole("checkbox", { name: /동의/ });
  if (await consent.count()) await consent.check();
}

// ---- 1. KakaoTalk: the short address → Kakao → the form → done ----
const kakaoTalk = await context();
const p = await kakaoTalk.newPage();
await p.goto(`${APP}/e/${code}`);
await p.getByRole("link", { name: "카카오로 신청하기" }).waitFor();
await shot(p, "01-apply-start");
await p.getByRole("link", { name: "카카오로 신청하기" }).click();
await p.getByText("가짜 카카오 (개발용)").waitFor();
await p.locator("#member").fill("1001");
await shot(p, "02-fake-kakao");
await p.getByRole("button", { name: "동의하고 계속하기" }).click();
await p.waitForURL(/\/apply\/.*kakao=1/);
await p.getByLabel(/^이름/).waitFor();
note(`02→03 돌아온 주소: ${new URL(p.url()).pathname}${new URL(p.url()).search}`);
await answer(p, "김카카오", "010-7100-0001", "99");
note(`03 생년월일 칸: ${await p.getByLabel(/^생년월일/).count()}개`);
await shot(p, "03-apply-form-after-kakao", true);
await p.getByRole("button", { name: "신청하기" }).click();
await p.getByRole("heading", { name: "신청했어요" }).waitFor();
await shot(p, "04-apply-done-kakao");
note(`04 완료 안내: ${await p.locator(".participant-gate__body").first().innerText()}`);
note(`   DB: ${sql(`SELECT kakao_user_id || ' / birth_date_hash ' || coalesce(birth_date_hash, 'NULL') FROM participants WHERE event_id = '${eventId}'`)}`);

// ---- 2. Another browser in January: the sign-in screen → Kakao → home ----
const other = await context();
const q = await other.newPage();
await q.goto(`${APP}/e/${code}`);
await q.getByRole("link", { name: "카카오로 신청하기" }).waitFor();
await q.goto(`${APP}/participate/${eventId}`);
await q.getByRole("link", { name: "카카오로 들어가기" }).waitFor();
await shot(q, "05-sign-in");
await q.getByRole("link", { name: "카카오로 들어가기" }).click();
await q.locator("#member").fill("1001");
await q.getByRole("button", { name: "동의하고 계속하기" }).click();
await q.getByText("김카카오님, 참가 신청이 됐어요.").waitFor();
note(`06 같은 카카오 → ${new URL(q.url()).pathname}`);
await shot(q, "06-kakao-straight-home");

// ---- 3. Without Kakao: the form with the birth date, then sign-in with it ----
const nokakao = await context();
const r = await nokakao.newPage();
await r.goto(`${APP}/apply/${eventId}/${formId}`);
await r.getByRole("button", { name: "카카오 없이 신청하기" }).click();
await answer(r, "박생일", "010-7100-0002", "98");
await r.getByLabel(/^생년월일/).fill("2005.03.15");
await r.getByLabel(/^생년월일/).scrollIntoViewIfNeeded();
await shot(r, "07-apply-without-kakao");
await r.getByRole("button", { name: "신청하기" }).click();
await r.getByRole("heading", { name: "신청했어요" }).waitFor();
note(`07 완료 안내: ${await r.locator(".participant-gate__body").first().innerText()}`);
const s = await (await context()).newPage();
await s.goto(`${APP}/participate/${eventId}`);
await s.getByRole("button", { name: "카카오 없이 들어가기" }).click();
await s.getByLabel("이름").fill("박생일");
await s.getByLabel("전화번호").fill("010-7100-0002");
await s.getByLabel("생년월일").fill("20050316");
await s.getByRole("button", { name: "들어가기" }).click();
await s.getByRole("alert").waitFor();
await shot(s, "08-sign-in-without-kakao-wrong");
note(`08 틀린 생년월일: ${await s.getByRole("alert").innerText()}`);
await s.getByLabel("생년월일").fill("20050315");
await s.getByRole("button", { name: "들어가기" }).click();
await s.getByText("박생일님, 참가 신청이 됐어요.").waitFor();
note("08 맞는 생년월일 → 홈");

// ---- 4. 내 정보 without 6자리, the withdraw dialog and after ----
await q.goto(`${APP}/participate/${eventId}/me`);
await q.getByRole("region", { name: "내 신청" }).waitFor();
await shot(q, "09-me", true);
note(`09 내 정보에 "6자리": ${(await q.locator("body").innerText()).includes("6자리")}`);
await q.getByRole("button", { name: "신청 취소" }).click();
await shot(q, "10-withdraw-confirm");
note(`10 확인 창: ${await q.getByRole("dialog").locator("p").first().innerText()}`);
await q.getByRole("dialog").getByRole("button", { name: "신청 취소하기" }).click();
await q.getByRole("heading", { name: "신청을 취소했어요" }).waitFor();
await shot(q, "11-after-withdraw");

// ---- 5. Applications closed: a Kakao account without an application ----
await api(op, "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { acceptingApplications: false });
const t = await (await context()).newPage();
await t.goto(`${APP}/participate/${eventId}`);
await t.getByRole("link", { name: "카카오로 들어가기" }).click();
await t.locator("#member").fill("2002");
await t.getByRole("button", { name: "동의하고 계속하기" }).click();
await t.getByRole("alert").waitFor();
await shot(t, "12-kakao-not-found");
note(`12 ${new URL(t.url()).search}: ${await t.getByRole("alert").innerText()}`);
await api(op, "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { acceptingApplications: true });

// ---- 6. Operator: 생년월일로 들어오게 하기, and direct add with a birth date ----
const opPage = await op.newPage();
await opPage.goto(`${APP}/events/${eventId}/participants`);
const nameCell = opPage.getByRole("link", { name: "박생일" }).first();
await nameCell.waitFor();
await nameCell.locator("xpath=ancestor::td").dispatchEvent("contextmenu");
await opPage.getByRole("menuitem", { name: "운영 정보 수정 (E)" }).click();
const drawer = opPage.getByRole("dialog", { name: "현재 운영 정보 수정" });
await drawer.getByRole("button", { name: "생년월일로 들어오게 하기" }).click();
await drawer.getByLabel("생년월일").fill("19990101");
await drawer.getByRole("button", { name: "생년월일로 들어오게 하기" }).scrollIntoViewIfNeeded().catch(() => {});
await drawer.getByLabel("생년월일").scrollIntoViewIfNeeded();
await shot(opPage, "13-operator-birth-date");
await drawer.getByRole("button", { name: "생년월일 저장" }).click();
await drawer.getByText("생년월일로 들어오게 했어요.").waitFor();
await shot(opPage, "14-operator-birth-date-saved");
note(`14 audit: ${sql(`SELECT action || ' ' || detail::text FROM audit_logs WHERE event_id = '${eventId}' AND action = 'PARTICIPANT_SIGN_IN_RESET'`)}`);
await opPage.goto(`${APP}/events/${eventId}/participants/new`);
await answer(opPage, "현장손님", "010-7100-0003", "97");
await opPage.getByLabel(/^생년월일/).fill("2010.07.04");
await opPage.getByLabel(/^생년월일/).scrollIntoViewIfNeeded();
await shot(opPage, "15-operator-add");
await opPage.getByRole("button", { name: "참가자 추가" }).click();
await opPage.getByText("현장손님님을 추가했어요").waitFor();
await shot(opPage, "16-operator-added");
const u = await (await context()).newPage();
await u.goto(`${APP}/participate/${eventId}`);
await u.getByRole("button", { name: "카카오 없이 들어가기" }).click();
await u.getByLabel("이름").fill("현장손님");
await u.getByLabel("전화번호").fill("010-7100-0003");
await u.getByLabel("생년월일").fill("20100704");
await u.getByRole("button", { name: "들어가기" }).click();
await u.getByText("현장손님님, 참가 신청이 됐어요.").waitFor();
note("16 직접 추가한 사람 → 이름·전화·생년월일로 홈");
note(`DB 생년월일 원문 검색: ${sql(`SELECT count(*) FROM participants WHERE birth_date_hash LIKE '%2005%' OR birth_date_hash LIKE '%1999%'`)}건, audit에 생년월일: ${sql(`SELECT count(*) FROM audit_logs WHERE detail::text LIKE '%19990101%' OR detail::text LIKE '%20100704%'`)}건`);

await browser.close();
await import("node:fs").then((fs) => fs.writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n"));
