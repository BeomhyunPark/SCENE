// Real click check for #817 (DEC-084 Follow-up 2026-12-08) against a local backend (local profile)
// and Vite with VITE_API_MOCK=0. Setup (event, form, people, group, check-in, a second operator)
// goes through the HTTP API; the participant's own withdraw and the operator screens are clicked.
// Every screenshot is 390 wide. Usage: node self-withdraw-click.mjs <outDir>
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir] = process.argv.slice(2);
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const PIN = "730914";
const log = [];
const note = (line) => { log.push(line); console.log(line); };
const sql = (q) => execFileSync("docker", ["exec", "scene-local-postgres-1", "psql", "-U", "scene", "-d", "scene", "-Atc", q]).toString().trim();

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

// ---- operator, event, and a manager on the event ----
const op = await context();
await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
const spaces = await api(op, "GET", "/api/v1/operator/spaces");
const spaceId = (spaces.items ?? spaces)[0].spaceId;
const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "본인 취소 확인 수련회" });
sql(`UPDATE events SET start_date = '2027-01-22', end_date = '2027-01-24' WHERE id = '${eventId}'`);
sql(`INSERT INTO event_users (space_id, event_id, user_id, role) VALUES ('${spaceId}', '${eventId}', '${MANAGER}', 'MANAGER')`);
const { formId } = await api(op, "POST", `/api/v1/operator/events/${eventId}/forms`, {});
await api(op, "PUT", `/api/v1/operator/events/${eventId}/forms/${formId}/setup`, {
  gender: true, middleGroup: false, cell: false,
  attendance: { partial: false, worshipOnly: false, mode: "SLOTS" },
  schedule: [
    { breakfast: false, lunch: false, dinner: true, worship: true },
    { breakfast: true, lunch: true, dinner: true, worship: true },
    { breakfast: true, lunch: false, dinner: false, worship: false },
  ],
  transport: { groupBus: true, worshipShuttle: false, car: true, publicTransit: true, support: false },
});
const lifecycle = await api(op, "GET", `/api/v1/operator/events/${eventId}/lifecycle`);
await api(op, "POST", `/api/v1/operator/events/${eventId}/activate`, { expectedLifecycleVersion: lifecycle.lifecycleVersion ?? 0 });
await api(op, "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { acceptingApplications: true, acceptingEdits: true });
const form = await api(op, "GET", `/api/v1/operator/events/${eventId}/forms/${formId}`);
const field = Object.fromEntries(form.fields.map((f) => [f.presetKey ?? f.systemKey, f.fieldId]));
note(`event ${eventId} form ${formId}: 신청 받기·신청 수정 받기 켬, 운영자 2명(OWNER·MANAGER)`);

async function apply(name, n, ctx) {
  ctx = ctx ?? (await context());
  const answers = [
    { fieldId: field.NAME, text: name },
    { fieldId: field.PHONE, text: `010-6161-000${n}` },
    { fieldId: field.COHORT, text: `9${n}` },
    { fieldId: field.GENDER, value: { optionId: "opt_female" } },
    { fieldId: field.TRANSPORT_IN, value: { optionId: "opt_group" } },
    { fieldId: field.TRANSPORT_OUT, value: { optionId: "opt_group" } },
  ].filter((a) => a.fieldId);
  if (field.CONSENT) answers.push({ fieldId: field.CONSENT, value: { value: true } });
  const res = await ctx.request.fetch(`${APP}/api/v1/public/events/${eventId}/forms/${formId}/applications`, { method: "POST", headers: H, data: { pin: PIN, answers } });
  const body = await res.json();
  if (res.status() >= 300) throw new Error(`apply ${name} ${res.status()} ${JSON.stringify(body)}`);
  return { ctx, status: res.status(), ...body };
}
const garam = await apply("김가람", 1);
const narae = await apply("이나래", 2);
const dasom = await apply("박다솜", 3);

// 김가람 is the 1조 leader in a published board; 이나래 already arrived.
const g1 = (await api(op, "POST", `/api/v1/operator/events/${eventId}/groups`, { name: "1조" })).group.groupId;
await api(op, "POST", `/api/v1/operator/events/${eventId}/group-assignments`, {
  changes: [garam, narae, dasom].map((p) => ({ participantId: p.participantId, fromGroupId: null, toGroupId: g1 })),
});
await api(op, "PUT", `/api/v1/operator/events/${eventId}/groups/${g1}/leaders`, { expectedVersion: 0, participantIds: [garam.participantId] });
const board = await api(op, "GET", `/api/v1/operator/events/${eventId}/group-board`);
await api(op, "POST", `/api/v1/operator/events/${eventId}/groups/publish`, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
await op.request.fetch(`${APP}/api/v1/operator/events/${eventId}/check-ins`, { method: "POST", headers: { ...H, "Idempotency-Key": "click-817" }, data: { mode: "MANUAL", participantId: narae.participantId } });
const audits = sql(`SELECT count(*) FROM audit_logs WHERE event_id = '${eventId}'`);

// ---- 김가람: 내 정보 → 신청 취소 ----
const p = await garam.ctx.newPage();
await p.goto(`${APP}/participate/${eventId}/me`);
const card = p.getByRole("region", { name: "내 신청" });
await card.getByRole("button", { name: "신청 취소" }).waitFor();
await p.screenshot({ path: `${outDir}/01-me-withdraw-button.png`, fullPage: true });
note(`01 김가람 내 정보: 내 신청 카드 끝에 "신청 취소"`);
await card.getByRole("button", { name: "신청 취소" }).click();
const dialog = p.getByRole("dialog", { name: "신청을 취소할까요?" });
await dialog.getByLabel("사유 (선택)").fill("가족 일정이 생겨서 못 가요");
await p.screenshot({ path: `${outDir}/02-confirm-with-reason.png` });
note(`02 확인 창: ${(await dialog.innerText()).replace(/\n+/g, " / ")}`);
await dialog.getByRole("button", { name: "신청 취소하기" }).click();
await p.getByRole("heading", { name: "신청을 취소했어요" }).waitFor();
await p.screenshot({ path: `${outDir}/03-after-withdraw-sign-in.png` });
note(`03 들어오기 화면: "${await p.getByRole("heading", { level: 1 }).innerText()}" / ${await p.locator(".participant-gate__body").first().innerText()}`);

const status = sql(`SELECT status FROM applications WHERE participant_id = '${garam.participantId}'`);
const history = sql(`SELECT action || ':' || actor_kind || ':' || coalesce(actor_user_id::text, '-') || ':' || coalesce(reason, '-') FROM application_status_logs WHERE participant_id = '${garam.participantId}'`);
const groupLog = sql(`SELECT cause || ':leader=' || leader_before || ':' || coalesce(actor_user_id::text, '-') FROM group_assignment_logs WHERE participant_id = '${garam.participantId}' AND cause = 'WITHDRAWN'`);
const sessions = sql(`SELECT count(*) FROM participant_sessions WHERE participant_id = '${garam.participantId}'`);
const auditsAfter = sql(`SELECT count(*) FROM audit_logs WHERE event_id = '${eventId}'`);
const notices = sql(`SELECT u.display_name || ':' || n.title || ':' || coalesce(n.body, '-') FROM notifications n JOIN users u ON u.id = n.recipient_user_id WHERE n.event_id = '${eventId}' AND n.kind = 'APPLICATION_CANCELLED' ORDER BY u.display_name`);
note(`   DB: 신청 ${status} | 기록 ${history} | 조 이력 ${groupLog} | 세션 ${sessions} | audit ${audits}→${auditsAfter}`);
note(`   알림 APPLICATION_CANCELLED: ${notices.split("\n").join(" , ")}`);
const meAgain = await (await garam.ctx.request.get(`${APP}/api/v1/participant/me`)).status();
note(`   남은 쿠키로 /participant/me: ${meAgain}`);
const naraeGroup = await (await narae.ctx.request.get(`${APP}/api/v1/participant/group`)).json();
note(`   이나래가 보는 1조 조장: ${naraeGroup.group?.leaders?.map((l) => l.name).join(",") || "없음"}`);

// ---- 이나래(도착 체크인함) and 박다솜(수정 닫힘) ----
const pn = await narae.ctx.newPage();
await pn.goto(`${APP}/participate/${eventId}/me`);
await pn.getByText("도착 체크인을 해서 신청 취소는 운영진에게 말해 주세요.").waitFor();
await pn.screenshot({ path: `${outDir}/04-me-checked-in.png`, fullPage: true });
note(`04 이나래(체크인함): 버튼 없이 "도착 체크인을 해서 신청 취소는 운영진에게 말해 주세요." (고치기는 그대로)`);
const refused = await narae.ctx.request.post(`${APP}/api/v1/participant/application/withdraw`, { headers: H, data: {} });
note(`   이나래가 API로 직접 보내도: ${refused.status()} ${(await refused.json()).code}/${(await refused.json()).reason}`);

// ---- the operators ----
const opPage = await op.newPage();
await opPage.goto(`${APP}/events/${eventId}/participants`);
await opPage.getByRole("button", { name: /취소 1/ }).click();
const list = opPage.getByRole("region", { name: "취소된 신청 1명" });
await list.waitFor();
await list.scrollIntoViewIfNeeded();
await opPage.screenshot({ path: `${outDir}/05-operator-withdrawn-list.png` });
note(`05 운영자 참가 현황 "취소 1": ${(await opPage.locator(".withdrawn__item").innerText()).replace(/\n+/g, " / ")}`);
await opPage.goto(`${APP}/events/${eventId}/participants/${garam.applicationId}`);
await opPage.getByRole("heading", { name: "취소된 신청" }).waitFor();
await opPage.screenshot({ path: `${outDir}/06-operator-detail.png` });
note(`06 신청 상세: ${(await opPage.locator(".withdrawn").innerText()).replace(/\n+/g, " / ")}`);

const mgr = await context();
await api(mgr, "POST", "/api/v1/operator/auth/login", { userId: MANAGER });
const mp = await mgr.newPage();
await mp.goto(`${APP}/events/${eventId}/notifications`);
await mp.getByText("김가람님의 신청이 취소됐어요").first().waitFor();
await mp.screenshot({ path: `${outDir}/07-manager-notification.png` });
note(`07 MANAGER 알림: "김가람님의 신청이 취소됐어요"`);
await opPage.goto(`${APP}/events/${eventId}/history`);
const first = opPage.locator("main li").filter({ hasText: "신청 취소" }).first();
await first.waitFor();
await opPage.screenshot({ path: `${outDir}/08-operator-history.png` });
note(`08 행사 기록: ${(await first.innerText()).replace(/\n+/g, " / ")}`);

// ---- 박다솜: edits closed ----
await api(op, "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { acceptingEdits: false });
const pd = await dasom.ctx.newPage();
await pd.goto(`${APP}/participate/${eventId}/me`);
await pd.getByText(/지금은 신청을 고치거나 취소할 수 없어요/).waitFor();
await pd.screenshot({ path: `${outDir}/09-me-edits-closed.png`, fullPage: true });
note(`09 박다솜(수정 닫힘): 고치기·신청 취소 없이 "지금은 신청을 고치거나 취소할 수 없어요. 운영진에게 말해 주세요."`);

// ---- 김가람 applies again with the same phone and number (DEC-084 §5) ----
const back = await apply("김가람", 1, garam.ctx);
note(`10 김가람 재신청(같은 전화·6자리): ${back.status} restored=${back.restored}, 신청 ${sql(`SELECT status FROM applications WHERE id = '${garam.applicationId}'`)}`);
const pb = await garam.ctx.newPage();
await pb.goto(`${APP}/participate/${eventId}/me`);
await pb.getByRole("region", { name: "내 신청" }).waitFor();
await pb.waitForTimeout(800);
await pb.screenshot({ path: `${outDir}/10-back-after-reapply.png` });

await import("node:fs").then((fs) => fs.writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n"));
await browser.close();
