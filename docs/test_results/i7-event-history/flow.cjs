// I7 기록(#280) 실제 클릭: 로컬 서버(local 프로필, PostgreSQL 17) + Vite(VITE_API_MOCK=0).
// 신청 4명 → 조 편성·이동·조장·공개 → 공지 발행 → 체크인·취소 → 참가자 다시 신청(수정) → 신청 취소 → 기록 화면.
// Usage: node flow.cjs <outDir>
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const STAFF = "00000000-0000-4000-8000-000000000003";
const PIN = "730914";
const H = { "X-XSRF-TOKEN": "dev-csrf" };
const log = [];
const t0 = Date.now();
const mark = (step, extra = "") => {
  const line = `${((Date.now() - t0) / 1000).toFixed(1)}s ${step}${extra ? " — " + extra : ""}`;
  log.push(line);
  console.log(line);
};
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
async function api(ctx, method, path, data, extra = {}) {
  const res = await ctx.request.fetch(`${APP}${path}`, { method, headers: { ...H, ...extra }, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${path} ${res.status()} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
let key = 0;
const idem = () => ({ "Idempotency-Key": `i7-${Date.now()}-${key++}` });

(async () => {
  const browser = await chromium.launch();
  const ctx = async (options, userId) => {
    const c = await browser.newContext(options);
    await c.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
    if (userId) await api(c, "POST", "/api/v1/operator/auth/login", { userId });
    return c;
  };
  const owner = await ctx(desktop, OWNER);
  const spaces = await api(owner, "GET", "/api/v1/operator/spaces");
  const spaceId = (spaces.items ?? spaces)[0].spaceId;
  const today = new Date(Date.now() + 9 * 3600e3);
  const day = (offset) => new Date(today.getTime() + offset * 86400e3).toISOString().slice(0, 10);
  const { eventId } = await api(owner, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "겨울 수련회", eventType: "RETREAT", startDate: day(0), endDate: day(2), place: "양평 수양관" });
  const ev = `/api/v1/operator/events/${eventId}`;
  const { formId } = await api(owner, "POST", `${ev}/forms`, {});
  const detail = await api(owner, "GET", ev);
  await api(owner, "POST", `${ev}/activate`, { expectedLifecycleVersion: detail.lifecycleVersion });
  await api(owner, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
  await api(owner, "POST", `${ev}/operators`, { userId: MANAGER, role: "MANAGER" });
  await api(owner, "POST", `${ev}/operators`, { userId: STAFF, role: "STAFF" });
  const ids = {};
  for (const f of (await api(owner, "GET", `${ev}/forms/${formId}`)).fields) { const k = f.presetKey ?? f.systemKey; if (k) ids[k] = f.fieldId; }
  mark("행사·신청서·운영자", `${eventId} · OWNER Local owner · MANAGER Local manager · STAFF Local staff`);

  const people = {};
  async function apply(name, n, cohort) {
    const c = await ctx(phone);
    const answers = [{ fieldId: ids.NAME, text: name }, { fieldId: ids.PHONE, text: `010-7700-${String(n).padStart(4, "0")}` }];
    if (ids.COHORT) answers.push({ fieldId: ids.COHORT, text: cohort });
    if (ids.CONSENT) answers.push({ fieldId: ids.CONSENT, value: { value: true } });
    const body = await api(c, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: PIN, answers });
    people[name] = { participantId: body.participantId, applicationId: body.applicationId, n };
    await c.close();
  }
  await apply("김하늘", 1, "94");
  await apply("이도윤", 2, "95");
  await apply("박서준", 3, "96");
  await apply("최예린", 4, "97");
  mark("신청 4명", Object.keys(people).join(", "));
  const pid = (name) => people[name].participantId;

  const manager = await ctx(desktop, MANAGER);
  const g1 = (await api(owner, "POST", `${ev}/groups`, { name: "1조" })).group;
  const g2 = (await api(owner, "POST", `${ev}/groups`, { name: "2조" })).group;
  const move = (names, from, to) => names.map((name) => ({ participantId: pid(name), fromGroupId: from, toGroupId: to }));
  await api(owner, "POST", `${ev}/group-assignments`, { changes: [...move(["김하늘", "이도윤", "박서준"], null, g1.groupId), ...move(["최예린"], null, g2.groupId)] });
  const board = await api(owner, "GET", `${ev}/group-board`);
  const version = board.groups.find((g) => g.groupId === g1.groupId).version;
  await api(manager, "PUT", `${ev}/groups/${g1.groupId}/leaders`, { participantIds: [pid("김하늘")], expectedVersion: version });
  await api(manager, "POST", `${ev}/group-assignments`, { changes: move(["박서준"], g1.groupId, g2.groupId) });
  const b2 = await api(manager, "GET", `${ev}/group-board`);
  const pub = await api(manager, "POST", `${ev}/groups/publish`, { expectedBoardVersion: b2.boardVersion, confirmUnassigned: true });
  mark("조 편성", `OWNER 4명 배정 · MANAGER 김하늘 1조 조장, 박서준 1조→2조, 공개 ${pub.result}`);

  await api(owner, "POST", `${ev}/notices`, { title: "첫날 버스 시간 안내", body: "오후 2시에 교회 앞에서 출발해요.", important: false, pinned: false, audience: [{ type: "ALL" }], publish: true });
  mark("공지 발행", "OWNER '첫날 버스 시간 안내'");

  const staff = await ctx(desktop, STAFF);
  await api(staff, "POST", `${ev}/check-ins`, { mode: "MANUAL", participantId: pid("김하늘") }, idem());
  const lee = await api(manager, "POST", `${ev}/check-ins`, { mode: "MANUAL", participantId: pid("이도윤") }, idem());
  await api(owner, "POST", `${ev}/check-ins/${lee.checkIn.checkInId}/cancel`, { reason: "다른 사람을 눌렀어요" }, idem());
  mark("체크인", "STAFF 김하늘 체크인 · MANAGER 이도윤 체크인 · OWNER 이도윤 취소(사유 있음)");

  // 같은 전화·같은 6자리로 다시 신청하면 참가자 본인의 수정(revision 2)이다(DEC-078).
  const again = await ctx(phone);
  const reAnswers = [{ fieldId: ids.NAME, text: "최예린" }, { fieldId: ids.PHONE, text: "010-7700-0004" }];
  if (ids.COHORT) reAnswers.push({ fieldId: ids.COHORT, text: "98" });
  if (ids.CONSENT) reAnswers.push({ fieldId: ids.CONSENT, value: { value: true } });
  const revised = await api(again, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: PIN, answers: reAnswers });
  people["최예린"].applicationId = revised.applicationId;
  mark("참가자 수정", `최예린 다시 신청(또래 97→98) → ${revised.applicationId}`);

  await api(owner, "POST", `${ev}/applications/${people["박서준"].applicationId}/withdraw`, { reason: "가족 사정", blockReapply: false });
  mark("신청 취소", "OWNER 박서준(사유 있음)");

  // ---- 기록 화면 ----
  const errors = [];
  const page = await owner.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${APP}/events/${eventId}/history`);
  const list = page.getByRole("list", { name: "기록 목록" });
  await list.waitFor();
  const lines = await list.getByRole("listitem").allInnerTexts();
  mark("1440 OWNER 기록", `${lines.length}줄: ` + lines.map((l) => l.replace(/\n/g, " / ")).join(" | "));
  const body = await page.locator("body").innerText();
  mark("담지 않는 값", `전화 ${body.includes("7700")} · 체크인 취소 사유 ${body.includes("다른 사람을 눌렀어요")} · 신청 취소 사유 ${body.includes("가족 사정")}`);
  await shot(page, "01-desktop-owner-all");
  await page.getByRole("button", { name: "체크인", exact: true }).click();
  await page.waitForURL(/category=CHECKIN/);
  await page.waitForTimeout(500);
  mark("체크인 거르기", (await list.getByRole("listitem").allInnerTexts()).map((l) => l.replace(/\n/g, " / ")).join(" | "));
  await shot(page, "02-desktop-filter-checkin");
  await list.getByRole("link", { name: /이도윤 체크인 취소/ }).click();
  await page.waitForURL(/participants\//);
  await page.getByRole("heading", { name: "이도윤" }).waitFor();
  mark("줄 누르기", page.url().replace(APP, ""));
  await shot(page, "03-desktop-open-person");
  await page.goBack();
  await list.waitFor();
  mark("뒤로", `${page.url().replace(APP, "")} · 체크인 칩 눌림 ${await page.getByRole("button", { name: "체크인", exact: true }).getAttribute("aria-pressed")}`);
  await page.getByRole("button", { name: "공개", exact: true }).click();
  await page.waitForURL(/category=PUBLICATION/);
  await page.waitForTimeout(500);
  await list.getByRole("link", { name: /조 편성 공개/ }).click();
  await page.waitForURL(/\/groups$/);
  mark("공개 줄 누르기", page.url().replace(APP, ""));

  const mctx = await ctx(phone, MANAGER);
  const m = await mctx.newPage();
  m.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  await m.goto(`${APP}/events/${eventId}/history`);
  await m.getByRole("list", { name: "기록 목록" }).waitFor();
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  mark("390 MANAGER 기록", `가로 넘침 ${overflow}px`);
  await shot(m, "04-phone-manager-all", true);
  await m.getByRole("button", { name: "신청", exact: true }).click();
  await m.waitForURL(/category=APPLICATION/);
  await m.waitForTimeout(500);
  mark("390 신청 거르기", (await m.getByRole("list", { name: "기록 목록" }).getByRole("listitem").allInnerTexts()).map((l) => l.replace(/\n/g, " / ")).join(" | "));
  await shot(m, "05-phone-filter-application");
  await m.getByRole("button", { name: /전체 메뉴|메뉴/ }).first().click().catch(() => {});
  await m.waitForTimeout(400);
  await shot(m, "06-phone-menu");

  const sctx = await ctx(phone, STAFF);
  const s = await sctx.newPage();
  await s.goto(`${APP}/events/${eventId}/history`);
  await s.getByText("기록을 볼 권한이 없어요").waitFor();
  mark("390 STAFF", "기록을 볼 권한이 없어요. 행사 OWNER에게 요청해 주세요.");
  await shot(s, "07-phone-staff-forbidden");

  mark("콘솔 오류", errors.length ? errors.join(" | ") : "없음");
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  fs.writeFileSync(`${OUT}/event-id.txt`, eventId + "\n");
  await browser.close();
})().catch((e) => {
  console.error(e);
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nERROR " + e.message + "\n");
  process.exit(1);
});
