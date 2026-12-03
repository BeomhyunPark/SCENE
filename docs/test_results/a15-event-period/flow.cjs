// A15 행사 기간·장소 수정(#252, DEC-092)을 로컬 실제 서버에서 누른다.
// 준비: backend `docker compose up -d --wait` + `./gradlew bootRun --args='--spring.profiles.active=local'`,
//       frontend `VITE_API_MOCK=0 pnpm dev`. Usage: node flow.cjs <outDir>
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2];
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const H = { "X-XSRF-TOKEN": "dev-csrf" };
const log = [];
const t0 = Date.now();
const mark = (s, e = "") => { const l = `${((Date.now() - t0) / 1000).toFixed(1)}s ${s}${e ? " — " + e : ""}`; log.push(l); console.log(l); };
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
async function api(ctx, method, path, data, expect = 300) {
  const res = await ctx.request.fetch(`${APP}${path}`, { method, headers: H, data });
  const text = await res.text();
  if (expect === 300 && res.status() >= 300) throw new Error(`${method} ${path} ${res.status()} ${text.slice(0, 300)}`);
  return { status: res.status(), body: text ? JSON.parse(text) : null };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch();
  const ctx = async (o) => { const c = await browser.newContext(o); await c.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]); return c; };
  const op = await ctx(desktop);
  await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
  const spaces = (await api(op, "GET", "/api/v1/operator/spaces")).body;
  const spaceId = (spaces.items ?? spaces)[0].spaceId;
  const { eventId } = (await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "2027 겨울 수련회", eventType: "RETREAT", startDate: "2027-01-22", endDate: "2027-01-24", place: "양평" })).body;
  const ev = `/api/v1/operator/events/${eventId}`;
  const { formId } = (await api(op, "POST", `${ev}/forms`, {})).body;
  const sched = [{ breakfast: false, lunch: false, dinner: true, worship: true }, { breakfast: true, lunch: true, dinner: true, worship: true }, { breakfast: true, lunch: true, dinner: false, worship: false }];
  await api(op, "PUT", `${ev}/forms/${formId}/setup`, { gender: true, middleGroup: false, cell: false, attendance: { partial: true, worshipOnly: false, mode: "RANGE", noLodging: true }, schedule: sched, transport: { groupBus: true, worshipShuttle: false, car: true, publicTransit: true, support: false, partialByTime: true } });
  const before = (await api(op, "GET", `${ev}/schedule`)).body;
  mark("준비", `행사 2027-01-22~24 양평, 설정 저장, 일정표 자동 항목 ${before.items.length}개`);

  // 1440: 행사 설정에서 날짜를 2월 말로 옮기고 장소를 고친다.
  const page = await op.newPage();
  await page.goto(`${APP}/events/${eventId}/settings`);
  await page.getByRole("button", { name: "저장" }).waitFor();
  await shot(page, "01-settings-before-1440");
  await page.locator("#event-info-start-picker").fill("2027-02-26");
  const endShown = await page.locator("#event-info-end").inputValue();
  mark("시작일 2027-02-26 선택", `종료일이 함께 옮겨짐: ${endShown}`);
  await page.getByRole("textbox", { name: "장소" }).fill("양평 수양관");
  await shot(page, "02-settings-edited-1440");
  await page.getByRole("button", { name: "저장" }).click();
  await page.getByRole("status").filter({ hasText: "저장했어요." }).waitFor();
  await shot(page, "03-settings-saved-1440");
  const saved = (await api(op, "GET", ev)).body;
  mark("저장", `서버 기간 ${saved.startDate}~${saved.endDate}, 장소 ${saved.place}`);
  const form = (await api(op, "GET", `${ev}/forms/${formId}`)).body;
  mark("설정 카드", `generatedFor ${form.setup.generatedFor.startDate}~${form.setup.generatedFor.endDate}, 일차 표 ${form.setup.schedule.length}일`);
  const after = (await api(op, "GET", `${ev}/schedule`)).body;
  mark("일정표", `startDate ${after.startDate}, 항목 ${after.items.length}개(같은 itemId ${after.items.filter((i) => before.items.some((b) => b.itemId === i.itemId)).length}개)`);

  await page.goto(`${APP}/events/${eventId}/participants/setup`);
  await page.getByText("2월 26일").first().waitFor();
  await page.getByText("행사 날짜가 바뀌었어요").waitFor({ timeout: 1500 }).then(() => mark("설정 카드", "다시 저장 안내가 보임(예상과 다름)"), () => mark("설정 카드", "다시 저장 안내 없이 2월 26일로 보임"));
  await shot(page, "04-setup-card-follows-1440");
  await page.goto(`${APP}/events/${eventId}/schedule`);
  await page.getByText("2월 26일").first().waitFor();
  await shot(page, "05-schedule-follows-1440");
  mark("화면", "설정 카드·일정표가 2월 26일로 보임");

  // 390: 한 사람이 신청한 뒤 기간을 바꾸려 하면 막힌다. 장소는 바뀐다.
  await api(op, "POST", `${ev}/activate`, { expectedLifecycleVersion: saved.lifecycleVersion });
  await api(op, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
  const ids = {};
  for (const f of (await api(op, "GET", `${ev}/forms/${formId}`)).body.fields) { const k = f.presetKey ?? f.systemKey; if (k) ids[k] = f.fieldId; }
  const applicant = await ctx(phone);
  const answers = [{ fieldId: ids.NAME, text: "김하늘" }, { fieldId: ids.PHONE, text: "010-4700-0001" }, { fieldId: ids.COHORT, text: "94" }, { fieldId: ids.GENDER, value: { optionId: "opt_male" } }, { fieldId: ids.ATTENDANCE, value: { optionId: "opt_full" } }, { fieldId: ids.TRANSPORT_IN, value: { optionId: "opt_car" } }, { fieldId: ids.CARPOOL_OFFER, value: { value: false } }, { fieldId: ids.CONSENT, value: { value: true } }];
  await api(applicant, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers: answers.filter((a) => a.fieldId) });
  mark("신청 1건", "김하늘");

  const mobile = await ctx(phone);
  await api(mobile, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
  const m = await mobile.newPage();
  await m.goto(`${APP}/events/${eventId}/settings`);
  await m.getByRole("button", { name: "저장" }).waitFor();
  await shot(m, "06-settings-390");
  mark("390 가로 넘침", String(await overflow(m)));
  await m.locator("#event-info-end-picker").fill("2027-03-01");
  await m.getByRole("button", { name: "저장" }).click();
  await m.getByRole("alert").filter({ hasText: "신청이 들어와서 기간을 바꿀 수 없어요." }).waitFor();
  await shot(m, "07-period-locked-390");
  const locked = (await api(op, "GET", ev)).body;
  mark("신청 뒤 기간 변경", `막힘, 서버 기간 그대로 ${locked.startDate}~${locked.endDate}`);
  await m.locator("#event-info-end-picker").fill("2027-02-28");
  await m.getByRole("textbox", { name: "장소" }).fill("양평 수양관 본관");
  await m.getByRole("button", { name: "저장" }).click();
  await m.getByRole("status").filter({ hasText: "저장했어요." }).waitFor();
  await shot(m, "08-place-saved-390");
  mark("신청 뒤 장소 변경", `저장됨: ${(await api(op, "GET", ev)).body.place}`);

  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nERROR " + e + "\n"); process.exit(1); });
