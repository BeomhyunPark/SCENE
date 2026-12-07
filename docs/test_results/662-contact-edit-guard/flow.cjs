// #662 실제 클릭: 로컬 서버(local 프로필, PostgreSQL 17) + Vite(VITE_API_MOCK=0).
// Owner가 운영 멤버 권한 창에서 Local manager의 "연락처 보기"만 끈다(화면) → Manager로 신청 상세 → "신청 고치기"
// → 전화 칸이 잠겨 있다 → 또래만 고쳐 저장(화면) → 같은 Manager가 API로 다른 번호를 보내 본다
// → 전화번호는 그대로, 참가자는 원래 번호로 들어온다 → Owner 고치기 화면은 전화 칸이 열려 있다.
// Usage: node flow.cjs <outDir>
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const EVENT = "00000000-0000-4000-8000-000000000020";
const NAME = "김하늘";
const PHONE = "010-3300-0001";
const OTHER = "010-9999-0001";
const PIN = "730914";
const H = { "X-XSRF-TOKEN": "dev-csrf" };
const log = [];
const t0 = Date.now();
const mark = (step, extra = "") => {
  const line = `${((Date.now() - t0) / 1000).toFixed(1)}s ${step}${extra ? " — " + extra : ""}`;
  log.push(line);
  console.log(line);
};
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const expect = (ok, what) => {
  if (!ok) throw new Error("확인 실패: " + what);
  mark("  ✓ " + what);
};
async function call(ctx, method, path, data) {
  const res = await ctx.request.fetch(`${APP}${path}`, { method, headers: H, data });
  const text = await res.text();
  return { status: res.status(), body: text ? JSON.parse(text) : null };
}
async function api(ctx, method, path, data) {
  const res = await call(ctx, method, path, data);
  if (res.status >= 300) throw new Error(`${method} ${path} ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  return res.body;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = async () => {
    const c = await browser.newContext(desktop);
    await c.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
    return c;
  };
  const ev = `/api/v1/operator/events/${EVENT}`;

  // ---- 준비(API): 시드 행사(Local manager가 MANAGER)에 신청서를 열고 한 명이 신청 ----
  const owner = await ctx();
  await api(owner, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
  const { formId } = await api(owner, "POST", `${ev}/forms`, {});
  const detail = await api(owner, "GET", ev);
  if (detail.lifecycleStatus === "DRAFT") await api(owner, "POST", `${ev}/activate`, { expectedLifecycleVersion: detail.lifecycleVersion });
  await api(owner, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
  const ids = {};
  for (const f of (await api(owner, "GET", `${ev}/forms/${formId}`)).fields) ids[f.presetKey ?? f.systemKey ?? f.label] = f.fieldId;
  const person = await api(owner, "POST", `/api/v1/public/events/${EVENT}/forms/${formId}/applications`, {
    pin: PIN,
    answers: [
      { fieldId: ids.NAME, text: NAME },
      { fieldId: ids.PHONE, text: PHONE },
      { fieldId: ids.COHORT, text: "94" },
    ],
  });
  const applicationId = person.applicationId;
  mark("준비: 신청서 열고 신청 1건", `${NAME} ${PHONE}, 또래 94`);

  // ---- 1. Owner가 화면에서 Local manager의 "연락처 보기"만 끈다 ----
  const ownerPage = await owner.newPage();
  await ownerPage.goto(`${APP}/events/${EVENT}/operators`);
  const region = ownerPage.getByRole("region", { name: "운영자" });
  await region.getByRole("button", { name: "Local manager 메뉴" }).click();
  await ownerPage.getByRole("menuitem", { name: "권한" }).click();
  const dialog = ownerPage.getByRole("dialog", { name: "Local manager님의 권한" });
  await dialog.getByRole("checkbox", { name: "연락처 보기" }).click();
  await shot(ownerPage, "01-owner-revokes-contact");
  await dialog.getByRole("button", { name: "저장" }).click();
  await region.getByRole("status").filter({ hasText: "권한을 저장했어요" }).waitFor();
  const perms = await api(owner, "GET", `${ev}/operators/${MANAGER}/permissions`);
  expect(!perms.effective.includes("PARTICIPANT_CONTACT_READ") && perms.effective.includes("PARTICIPANT_WRITE"), "Manager: 연락처 보기 없음, 참가자 정보 수정 있음");

  // ---- 2. Manager: 신청 상세 → 신청 고치기 ----
  const manager = await ctx();
  await api(manager, "POST", "/api/v1/operator/auth/login", { userId: MANAGER });
  const page = await manager.newPage();
  await page.goto(`${APP}/events/${EVENT}/participants/${applicationId}`);
  await page.getByRole("link", { name: "신청 고치기" }).waitFor();
  expect(!(await page.content()).includes(PHONE), "상세에 전화번호가 보이지 않는다");
  await shot(page, "02-manager-detail");
  await page.getByRole("link", { name: "신청 고치기" }).click();
  const phoneInput = page.getByLabel("전화");
  await phoneInput.waitFor();
  expect(await phoneInput.isDisabled(), "고치기 화면의 전화 칸이 잠겨 있다");
  expect(await page.getByText("연락처 보기 권한이 없어 그대로 두어요.").isVisible(), "잠금 안내 한 줄");
  await shot(page, "03-manager-edit-locked");
  await page.getByLabel(/^또래/).fill("95");
  await page.getByRole("button", { name: "고친 내용 저장" }).click();
  await page.getByText(/고친 내용을 저장했어요/).waitFor();
  await shot(page, "04-manager-saved");
  mark("Manager 화면에서 또래 94 → 95 저장");

  // ---- 3. Manager가 API로 다른 번호를 보내 본다 ----
  let current = (await api(owner, "GET", `${ev}/applications/${applicationId}`)).applicationId;
  const table = await api(owner, "GET", `${ev}/applications/table`);
  const row = table.rows.find((r) => r.participantId === person.participantId);
  current = row.applicationId;
  const attempt = await call(manager, "PUT", `${ev}/applications/${current}/answers`, {
    expectedRevision: row.revision,
    answers: [
      { fieldId: ids.NAME, text: NAME },
      { fieldId: ids.PHONE, text: OTHER },
      { fieldId: ids.COHORT, text: "96" },
    ],
  });
  mark("Manager API로 다른 번호 보냄", `HTTP ${attempt.status}`);
  const after = await api(owner, "GET", `${ev}/applications/${attempt.body.applicationId}`);
  const phoneAnswer = after.answers.find((a) => a.systemKey === "PHONE");
  const cohortAnswer = after.answers.find((a) => a.fieldId === ids.COHORT);
  expect(phoneAnswer.value.text === PHONE, `Owner가 보는 전화번호는 그대로 ${PHONE}`);
  expect(cohortAnswer.value.text === "96", "다른 답(또래 96)은 고쳐졌다");

  // ---- 4. 참가자는 원래 번호로 들어오고, 보낸 번호로는 못 들어온다 ----
  const p = await ctx();
  const signIn = (phone) => call(p, "POST", `/api/v1/public/events/${EVENT}/participant-sessions`, { name: NAME, phone, pin: PIN });
  expect((await signIn(PHONE)).status === 204, "참가자: 원래 번호로 들어온다(204)");
  expect((await signIn(OTHER)).status === 401, "참가자: Manager가 보낸 번호로는 못 들어온다(401)");

  // ---- 5. Owner의 고치기 화면은 전과 같다 ----
  await ownerPage.goto(`${APP}/events/${EVENT}/participants/${attempt.body.applicationId}/edit`);
  const ownerPhone = ownerPage.getByLabel(/^전화/);
  await ownerPhone.waitFor();
  expect(!(await ownerPhone.isDisabled()) && (await ownerPhone.inputValue()) === PHONE, "Owner 고치기: 전화 칸이 열려 있고 번호가 채워져 있다");
  await shot(ownerPage, "05-owner-edit-unchanged");

  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((error) => {
  console.error(error);
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nFAILED: " + error.message + "\n");
  process.exit(1);
});
