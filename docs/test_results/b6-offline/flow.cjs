// B6 (#549) 실제 서버 확인: 로컬 서버(local 프로필) + 빌드 결과물(serve.cjs, nginx.conf와 같은 헤더) + Chromium 390 폭.
// 온라인으로 한 번 연다 → 네트워크를 끊는다 → 일정·공지·QR이 열리는지 → 시작 주소 → 운영자 화면은 안 열림
// → 다시 연결 → 배포(새 버전) 뒤 새 화면 → 로그아웃 뒤 저장본 없음.
// Usage: node flow.cjs <outDir> <distDir>
const { chromium } = require("playwright");
const fs = require("fs");
const [OUT, DIST] = process.argv.slice(2);
const APP = "http://localhost:4173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const H = { "X-XSRF-TOKEN": "dev-csrf" };
const log = [];
const t0 = Date.now();
const mark = (step, extra = "") => {
  const line = `${((Date.now() - t0) / 1000).toFixed(1)}s ${step}${extra ? " — " + extra : ""}`;
  log.push(line);
  console.log(line);
};
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };
async function api(ctx, method, p, data) {
  const res = await ctx.request.fetch(`${APP}${p}`, { method, headers: H, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${p} ${res.status()} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const tab = (page, name) => page.getByRole("navigation", { name: "참가자 메뉴" }).getByRole("link", { name, exact: true });
const text = async (page) => (await page.locator("main").innerText()).replace(/\n+/g, " / ").slice(0, 260);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const snapshotKeys = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("scene.participant.offline.v1");
    return raw ? JSON.parse(raw).entries.map((e) => e.key.slice(1, 2).concat(e.key.slice(3)).join(":")) : null;
  });

(async () => {
  const browser = await chromium.launch();
  const ctx = async (options) => {
    const c = await browser.newContext(options);
    await c.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
    return c;
  };

  // ---- 운영자(API): 행사·신청서·일정 공개·공지 공개 ----
  const op = await ctx({});
  await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
  const spaces = await api(op, "GET", "/api/v1/operator/spaces");
  const spaceId = (spaces.items ?? spaces)[0].spaceId;
  const today = new Date(Date.now() + 9 * 3600e3);
  const day = (offset) => new Date(today.getTime() + offset * 86400e3).toISOString().slice(0, 10);
  const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "2027 청년부 겨울수련회", eventType: "RETREAT", startDate: day(0), endDate: day(2), place: "양평 수양관" });
  const ev = `/api/v1/operator/events/${eventId}`;
  const { formId } = await api(op, "POST", `${ev}/forms`, {});
  const detail = await api(op, "GET", ev);
  await api(op, "POST", `${ev}/activate`, { expectedLifecycleVersion: detail.lifecycleVersion });
  await api(op, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
  const ids = {};
  for (const f of (await api(op, "GET", `${ev}/forms/${formId}`)).fields) { const k = f.presetKey ?? f.systemKey; if (k) ids[k] = f.fieldId; }
  for (const item of [
    { day: 1, startTime: "15:00", endTime: "16:00", title: "도착·등록", place: "본관 로비", category: "MOVE" },
    { day: 1, startTime: "19:30", endTime: "21:00", title: "저녁 집회", place: "대강당", category: "WORSHIP" },
    { day: 2, startTime: "08:00", endTime: "09:00", title: "아침 식사", place: "본관 식당", category: "MEAL" },
  ]) await api(op, "POST", `${ev}/schedule/items`, { ...item, audience: [{ type: "ALL" }] });
  const board = await api(op, "GET", `${ev}/schedule`);
  await api(op, "POST", `${ev}/schedule/publish`, { expectedBoardVersion: board.boardVersion, notify: false });
  await api(op, "POST", `${ev}/notices`, { title: "버스는 오후 1시에 교회 앞에서 출발해요", body: "정문 앞 주차장에 모여 주세요.\n늦으면 운영진에게 연락해 주세요.", important: true, pinned: false, audience: [{ type: "ALL" }], publish: true });
  mark("운영자 준비", `${eventId} · 일정 3개 공개 · 공지 1개 공개`);

  // ---- 참가자 휴대폰: 신청하고 온라인으로 한 번 연다 ----
  const p = await ctx(phone);
  const answers = [{ fieldId: ids.NAME, text: "김하늘" }, { fieldId: ids.PHONE, text: "010-5490-0001" }];
  if (ids.COHORT) answers.push({ fieldId: ids.COHORT, text: "02" });
  if (ids.CONSENT) answers.push({ fieldId: ids.CONSENT, value: { value: true } });
  await api(p, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers });
  const page = await p.newPage();
  await page.goto(`${APP}/participate/${eventId}`);
  await page.getByRole("region", { name: "도착 QR" }).getByRole("img").waitFor({ timeout: 30000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  const manifest = await page.evaluate(() => document.querySelector('link[rel="manifest"]')?.getAttribute("href"));
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
  mark("온라인 홈", `매니페스트 ${manifest} · 서비스 워커 범위 ${scope}`);
  await shot(page, "01-online-home");
  await tab(page, "일정").click();
  await page.getByText("저녁 집회").first().waitFor();
  await tab(page, "공지").click();
  await page.getByText("버스는 오후 1시에").first().click();
  await page.getByText("정문 앞 주차장에 모여 주세요.").waitFor();
  await tab(page, "홈").click();
  await page.waitForTimeout(800);
  mark("저장된 응답", JSON.stringify(await snapshotKeys(page)));

  // ---- 비행기 모드 ----
  await p.setOffline(true);
  await page.reload();
  await page.getByText(/연결이 끊겼어요/).waitFor({ timeout: 15000 });
  mark("오프라인 새로 열기 · 홈", `${await page.getByRole("status").innerText()} | ${await text(page)}`);
  await page.getByRole("region", { name: "도착 QR" }).getByRole("img").waitFor();
  await shot(page, "02-offline-home-qr");
  await tab(page, "일정").click();
  await page.getByText("저녁 집회").first().waitFor();
  mark("오프라인 · 일정", await text(page));
  await page.waitForTimeout(800);
  await page.getByText("저녁 집회").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await shot(page, "03-offline-schedule");
  await tab(page, "공지").click();
  await page.getByText("버스는 오후 1시에").first().waitFor();
  await shot(page, "04-offline-notices");
  await page.getByText("버스는 오후 1시에").first().click();
  await page.getByText("정문 앞 주차장에 모여 주세요.").waitFor();
  mark("오프라인 · 공지 본문", await text(page));
  await shot(page, "05-offline-notice-detail");

  // 홈 화면 아이콘으로 다시 여는 것: 새 탭에서 시작 주소 /participate/
  const again = await p.newPage();
  await again.goto(`${APP}/participate/`);
  await again.getByText(/연결이 끊겼어요/).waitFor({ timeout: 15000 });
  mark("오프라인 · 시작 주소 /participate/", again.url().replace(APP, ""));
  await again.close();

  // 운영자 화면은 서비스 워커 밖이라 열리지 않는다
  const operatorPage = await p.newPage();
  const operatorResult = await operatorPage.goto(`${APP}/events`).then(() => "열림", (error) => `안 열림 (${String(error.message).split("\n")[0]})`);
  mark("오프라인 · 운영자 주소", operatorResult);
  await operatorPage.close();

  // ---- 다시 연결 ----
  await p.setOffline(false);
  await tab(page, "홈").click();
  await page.waitForFunction(() => !document.querySelector(".participant-shell__status"), null, { timeout: 40000 });
  mark("다시 연결", "상태 줄이 사라짐");

  // ---- 배포: 새 빌드가 올라가면 다음 방문에 새 화면이 나온다 ----
  const indexPath = `${DIST}/index.html`;
  fs.writeFileSync(indexPath, fs.readFileSync(indexPath, "utf8").replace("<head>", '<head><meta name="scene-build" content="redeploy-check">'));
  fs.writeFileSync(`${DIST}/sw.js`, fs.readFileSync(`${DIST}/sw.js`, "utf8").replace(/const VERSION = "([0-9a-f]+)"/, 'const VERSION = "$1-next"'));
  await page.reload();
  const build = await page.evaluate(() => document.querySelector('meta[name="scene-build"]')?.getAttribute("content") ?? null);
  // 새 sw.js(버전이 다름)가 설치·활성화되고 옛 셸 캐시가 지워질 때까지 기다린다.
  let keys = [];
  for (let i = 0; i < 40; i += 1) {
    keys = await page.evaluate(() => caches.keys());
    const shells = keys.filter((name) => name.startsWith("scene-shell-"));
    if (shells.length === 1 && shells[0].endsWith("-next")) break;
    await page.waitForTimeout(500);
  }
  if (!keys.some((name) => name.endsWith("-next"))) throw new Error("new worker did not take over: " + JSON.stringify(keys));
  mark("배포 뒤 첫 방문", `새 index ${build} · 캐시 ${JSON.stringify(keys)}`);
  await p.setOffline(true);
  await page.reload();
  await page.getByText(/연결이 끊겼어요/).waitFor({ timeout: 15000 });
  const offlineBuild = await page.evaluate(() => document.querySelector('meta[name="scene-build"]')?.getAttribute("content") ?? null);
  mark("배포 뒤 오프라인", `저장된 셸도 새 index: ${offlineBuild}`);
  await p.setOffline(false);
  await page.reload();
  await page.getByRole("region", { name: "도착 QR" }).waitFor({ timeout: 15000 });

  // ---- 로그아웃하면 저장본이 지워진다 ----
  await tab(page, "내 정보").click();
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.getByText("나갔어요").waitFor();
  mark("로그아웃", `저장본 ${JSON.stringify(await snapshotKeys(page))}`);
  await p.setOffline(true);
  await page.goto(`${APP}/participate/${eventId}`);
  await page.getByText("불러오지 못했어요").waitFor({ timeout: 15000 });
  mark("로그아웃 뒤 오프라인", await text(page));
  await shot(page, "06-offline-after-logout");

  console.log("overflow:", await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth));
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nFAILED: " + e.message + "\n"); process.exit(1); });
