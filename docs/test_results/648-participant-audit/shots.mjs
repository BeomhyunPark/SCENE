// #648 C: 참가자 화면 전수 캡처. VITE_API_MOCK=1 Vite(5173)에 붙인다. 모든 준비는 같은 페이지 안에서
// mock HTTP API(fetch)로 하고, 화면 이동은 pushState로 해서 mock 저장소가 유지된다.
// Usage: node shots.mjs <outDir> <prefix: before|after> [onlyScreen]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir, prefix = "after", only] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1280: { viewport: { width: 1280, height: 900 } },
};
const browser = await chromium.launch();
let mode = "";

async function open(size, dark = false) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: dark ? "dark" : "light" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  // The app has no theme switch yet; tokens.css turns dark on with [data-theme="dark"].
  if (dark) await ctx.addInitScript(() => { const set = () => document.documentElement?.setAttribute("data-theme", "dark"); set(); document.addEventListener("DOMContentLoaded", set); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.clock.install({ time: new Date("2027-01-22T10:10:00Z") });
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  return { ctx, page };
}
const go = (page, path) =>
  page.evaluate((to) => {
    history.pushState({}, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);

/** Event, open form, two applicants; signed in as 김가람 (the last one applied). */
async function seed(page, { publish = true } = {}) {
  return page.evaluate(
    async ({ OWNER, publish }) => {
      const api = async (method, path, data) => {
        const res = await fetch(path, { method, headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: data === undefined ? undefined : JSON.stringify(data) });
        const text = await res.text();
        if (res.status >= 300) throw new Error(`${method} ${path} ${res.status} ${text}`);
        return text ? JSON.parse(text) : null;
      };
      await api("POST", "/api/v1/operator/auth/login", { userId: OWNER });
      const spaces = await api("GET", "/api/v1/operator/spaces");
      const spaceId = (spaces.items ?? spaces)[0].spaceId;
      const { eventId } = await api("POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "2027 겨울 청년 수련회", eventType: "RETREAT", startDate: "2027-01-22", endDate: "2027-01-24", place: "양평 수양관" });
      const E = (s) => `/api/v1/operator/events/${eventId}${s}`;
      const { formId } = await api("POST", E("/forms"), {});
      const ev = await api("GET", E(""));
      await api("POST", E("/activate"), { expectedLifecycleVersion: ev.lifecycleVersion ?? 0 });
      await api("PATCH", E(`/forms/${formId}`), { acceptingApplications: true, acceptingEdits: true });
      const form = await api("GET", E(`/forms/${formId}`));
      const f = Object.fromEntries(form.fields.map((x) => [x.presetKey ?? x.systemKey ?? x.fieldId, x]));
      const apply = (name, n) => {
        const answers = [{ fieldId: f.NAME.fieldId, text: name }, { fieldId: f.PHONE.fieldId, text: `010-4630-000${n}` }];
        if (f.COHORT) answers.push({ fieldId: f.COHORT.fieldId, text: `9${n}` });
        return api("POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers });
      };
      const narae = await apply("박나래", 2);
      const garam = await apply("김가람", 1);
      if (publish) {
        await api("POST", E("/notices"), { title: "첫날 집합 장소 안내", body: "본관 로비에서 모여요.\n늦으면 운영진에게 연락해 주세요.", audience: [{ type: "ALL" }], publish: true });
        await api("POST", E("/notices"), { title: "준비물 안내", body: "성경, 세면도구, 개인 담요를 챙겨 주세요.", audience: [{ type: "ALL" }], publish: true });
        for (const [day, startTime, title, place, category] of [[1, "15:00", "도착·등록", "본관 로비", "OTHER"], [1, "18:00", "저녁 식사", "식당", "MEAL"], [1, "19:30", "저녁 집회", "대강당", "WORSHIP"], [2, "08:00", "아침 식사", "식당", "MEAL"], [2, "10:00", "조별 나눔", "세미나실", "OTHER"]]) {
          await api("POST", E("/schedule/items"), { day, startTime, title, place, category, audience: [{ type: "ALL" }], publish: true });
        }
        const groupId = (await api("POST", E("/groups"), { name: "1조" })).group.groupId;
        await api("POST", E("/group-assignments"), { changes: [garam, narae].map((p) => ({ participantId: p.participantId, fromGroupId: null, toGroupId: groupId })) });
        const gb = await api("GET", E("/group-board"));
        const version = gb.groups.find((g) => g.groupId === groupId).version;
        await api("PUT", E(`/groups/${groupId}/leaders`), { expectedVersion: version, participantIds: [narae.participantId] });
        const board = await api("GET", E("/group-board"));
        await api("POST", E("/groups/publish"), { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
        const r301 = (await api("POST", E("/rooms"), { name: "301호", locationNote: "본관 3층 계단 옆", capacity: 6 })).room.roomId;
        await api("POST", E("/room-assignments"), { changes: [garam, narae].map((p) => ({ participantId: p.participantId, fromRoomId: null, toRoomId: r301 })) });
        const rb = await api("GET", E("/room-board"));
        await api("POST", E("/rooms/publish"), { expectedBoardVersion: rb.boardVersion, confirmUnassigned: true, confirmNotLodging: true });
      }
      // sign in again as 김가람 (the operator login above does not touch the participant session)
      await api("POST", `/api/v1/public/events/${eventId}/participant-sessions`, { name: "김가람", phone: "010-4630-0001", pin: "730914" }).catch(() => null);
      return { eventId, formId, garam, narae };
    },
    { OWNER, publish },
  );
}

async function shot(page, name, size, settle = 600) {
  await page.waitForTimeout(settle);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}${mode}.png`, fullPage: true });
  console.log("shot", name, size);
}

const SCREENS = {
  async apply(size, dark) {
    const { ctx, page } = await open(size, dark);
    const { eventId, formId } = await seed(page, { publish: false });
    await page.evaluate(() => window.sceneMock.participants.clearParticipant());
    await go(page, `/apply/${eventId}/${formId}`);
    await page.getByRole("button", { name: "신청하기" }).waitFor();
    await shot(page, "01-apply", size);
    await page.getByRole("button", { name: "신청하기" }).click();
    await shot(page, "02-apply-errors", size);
    await page.getByLabel(/^이름/).fill("이나래");
    await page.getByLabel(/^전화/).fill("010-4444-5500");
    await page.getByLabel(/^또래/).fill("94").catch(() => null);
    await page.getByLabel("숫자 6자리").fill("730914");
    await page.getByLabel("한 번 더").fill("730914");
    await page.getByRole("button", { name: "신청하기" }).click();
    await page.getByRole("heading", { level: 1 }).filter({ hasText: "신청했어요" }).waitFor();
    await shot(page, "03-apply-done", size);
    await ctx.close();
  },
  async gates(size, dark) {
    const { ctx, page } = await open(size, dark);
    const { eventId } = await seed(page, { publish: false });
    await go(page, `/apply/${eventId}/00000000-0000-4000-8000-0000000000ff`);
    await page.waitForTimeout(800);
    await shot(page, "04-apply-notfound", size);
    await page.evaluate(() => window.sceneMock.participants.clearParticipant());
    await go(page, `/participate/${eventId}`);
    await page.getByRole("button", { name: "들어가기" }).waitFor();
    await shot(page, "05-signin", size);
    await page.getByRole("button", { name: "들어가기" }).click();
    await shot(page, "06-signin-missing", size);
    await page.getByLabel("이름").fill("김가람");
    await page.getByLabel("전화번호").fill("01046300001");
    await page.getByLabel("숫자 6자리").fill("111111");
    await page.getByRole("button", { name: "들어가기" }).click();
    await page.getByRole("alert").waitFor();
    await shot(page, "07-signin-failed", size);
    await go(page, `/e/NOPE99`);
    await page.waitForTimeout(800);
    await shot(page, "08-entry-notfound", size);
    await go(page, `/participate`);
    await shot(page, "09-resume", size);
    await ctx.close();
  },
  async temppin(size, dark) {
    const { ctx, page } = await open(size, dark);
    const { eventId, garam } = await seed(page, { publish: false });
    const pin = await page.evaluate(({ eventId, id }) => window.sceneMock.participants.resetParticipantPin(eventId, id), { eventId, id: garam.participantId });
    await page.evaluate(({ eventId, pin }) => window.sceneMock.participants.openParticipantSession(eventId, { name: "김가람", phone: "010-4630-0001", pin }), { eventId, pin });
    await go(page, `/participate/${eventId}`);
    await page.getByRole("button", { name: "번호 정하기" }).waitFor();
    await shot(page, "10-new-pin", size);
    await ctx.close();
  },
  async app(size, dark) {
    const { ctx, page } = await open(size, dark);
    const { eventId } = await seed(page);
    const base = `/participate/${eventId}`;
    const tabs = [["11-home", ""], ["12-schedule", "/schedule"], ["13-notices", "/notices"], ["15-group", "/group"], ["16-rooms", "/rooms"], ["17-inbox", "/inbox"], ["18-me", "/me"]];
    for (const [name, path] of tabs) {
      await go(page, base + path);
      await page.waitForTimeout(900);
      await shot(page, name, size);
    }
    await go(page, base + "/notices");
    await page.waitForTimeout(600);
    const first = page.getByRole("link", { name: /첫날 집합/ }).or(page.getByRole("button", { name: /첫날 집합/ })).first();
    if (await first.count()) {
      await first.click();
      await shot(page, "14-notice-detail", size);
    }
    await go(page, base + "/me");
    await page.waitForTimeout(600);
    const edit = page.getByRole("link", { name: "고치기" }).first();
    if (await edit.count()) {
      await edit.click();
      await shot(page, "19-me-edit", size);
    }
    await ctx.close();
  },
  async empty(size, dark) {
    const { ctx, page } = await open(size, dark);
    const { eventId } = await seed(page, { publish: false });
    const base = `/participate/${eventId}`;
    for (const [name, path] of [["20-home-empty", ""], ["21-schedule-empty", "/schedule"], ["22-notices-empty", "/notices"], ["23-group-empty", "/group"], ["24-inbox-empty", "/inbox"]]) {
      await go(page, base + path);
      await page.waitForTimeout(900);
      await shot(page, name, size);
    }
    await ctx.close();
  },
};

const sizes = [390, 1280];
for (const [name, run] of Object.entries(SCREENS)) {
  if (only && !only.split(",").includes(name)) continue;
  for (const size of sizes) {
    try { await run(size, false); } catch (e) { console.log("FAIL", name, size, e.message.split("\n")[0]); }
  }
  if (name === "app" || name === "apply") { mode = "-dark"; try { await run(390, true); } catch (e) { console.log("FAIL dark", name, e.message.split("\n")[0]); } mode = ""; }
}
await browser.close();
