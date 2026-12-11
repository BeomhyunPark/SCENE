// 숙소·차량 화면 캡처(#1088). Vite + VITE_API_MOCK=1 목업 캡처이며 실제 서버 클릭 검증이 아니다.
// 숙소: 조 편성 캡처와 같은 60명 목업(긴 이름 포함)에서 방 4개를 만들고 5명씩 넣는다.
// 차량: 개발 목업에는 차량 API가 없어 Playwright가 ride-board 응답만 고정 데이터로 돌려준다(테스트의 작은 차량 서버와 같은 모양).
// 사용: node shots-rooms-rides.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const BASE = `/api/v1/operator/events/${EVENT}`;
const browser = await pw.chromium.launch();

function rideBoard() {
  const names = [["94", "김하늘"], ["95", "박서준"], ["96", "알렉산드라 김민서"], ["97", "이수아"], ["98", "가브리엘라 마르티네스"], ["99", "최유나"], ["00", "정민호"], ["01", "한지우"], ["92", "오세훈"], ["93", "윤가은"]];
  // 미배정 목록이 몇 단으로 흐르는지 보이게 30명을 더 둔다(차량 필요, 미배정).
  const fam = ["강", "고", "김", "이", "박", "윤", "오", "정"], given = ["다솜", "민준", "한나", "소율", "가은", "다인", "바울", "서준"];
  for (let i = 0; i < 30; i++) names.push([String((i % 8) + 1).padStart(2, "0"), fam[i % 8] + given[(i * 3) % 8]]);
  const rides = [
    { rideId: "v1", name: "1호차", meetingPoint: "교회 앞", departureDay: 1, departureTime: "09:00", capacity: 4, driverNote: null, sortOrder: 0, version: 0 },
    { rideId: "v2", name: "2호차", meetingPoint: "역 2번 출구", departureDay: 1, departureTime: "09:30", capacity: 4, driverNote: null, sortOrder: 1, version: 0 },
  ];
  const people = names.map(([cohort, name], i) => ({
    participantId: `p-${i}`, applicationId: `00000000-0000-4000-9100-${String(i).padStart(12, "0")}`, name, cohort,
    transport: i === 7 ? { optionId: "car", label: "자차" } : { optionId: "bus", label: "단체 이동 차량" },
    wantsRide: i !== 7, group: i % 3 === 0 ? { groupId: "g1", name: `${(i % 15) + 1}조` } : null, draftGroupId: null,
    rideId: i < 4 ? "v1" : i < 8 ? "v2" : null, publishedRideId: null,
  }));
  const counted = rides.map((r) => ({ ...r, memberCount: people.filter((p) => p.rideId === r.rideId).length, warnings: [] }));
  return {
    eventStatus: "ACTIVE", boardVersion: 1, transportAsked: true, rides: counted, participants: people, withdrawn: [],
    publication: { lastPublishedAt: null, lastPublishedByDisplayName: null, activeCount: people.length, eligibleCount: people.length - 1, assignedCount: 8, unassignedCount: people.length - 9, changedParticipantCount: 8, rideChanges: 2, hasUnpublishedChanges: true },
    groups: [{ groupId: "g1", name: "1조", sortOrder: 0 }], days: [{ day: 1, date: "2027-01-22" }, { day: 2, date: "2027-01-23" }, { day: 3, date: "2027-01-24" }],
  };
}

async function open(width, height, scheme, path) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul", serviceWorkers: "allow" });
  await ctx.route(/\/ride-board(\?|$)/, (route) => route.fulfill({ json: rideBoard() }));
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/login?mockGroups=60&mockGroupCount=8`);
  await page.waitForFunction(() => window.sceneMock?.groups && navigator.serviceWorker?.controller);
  const seeded = await page.evaluate(async ({ EVENT, OWNER, BASE }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    const g = window.sceneMock.groups;
    const board = g.readBoard(EVENT, OWNER);
    const all = g.boardSlotsOf(EVENT).map((s) => s.slotId);
    const people = [...board.participants].sort((a, b) => a.participantId.localeCompare(b.participantId));
    people.forEach((p, i) => { if (p.attendance === "FULL") g.setChosenSlots(EVENT, p.participantId, all); });
    g.setPersonName(EVENT, people[9].participantId, "제갈다솜");
    g.setPersonName(EVENT, people[25].participantId, "알렉산드라 김민서");
    g.setPersonName(EVENT, people[18].participantId, "가브리엘라 마르티네스");
    for (let i = 0; i < 20; i++) {
      const login = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
      if (login.ok) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const h = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    // 새 창에서는 목업 서비스 워커가 늦게 준비될 수 있어 몇 번 다시 묻는다.
    let res = await fetch(`${BASE}/room-board`);
    for (let i = 0; i < 20 && !res.ok; i++) { await new Promise((r) => setTimeout(r, 250)); res = await fetch(`${BASE}/room-board`); }
    if (!res.ok) return `room-board ${res.status} ${await res.text()}`;
    const rb = await res.json();
    if (rb.rooms.length === 0) {
      const ids = [];
      for (const name of ["101호", "102호", "103호", "104호"]) ids.push((await (await fetch(`${BASE}/rooms`, { method: "POST", headers: h, body: JSON.stringify({ name, capacity: 6 }) })).json()).room.roomId);
      const lodgers = rb.participants.filter((p) => p.lodging === "LODGING");
      const pick = [...lodgers.filter((p) => /알렉산드라|가브리엘라|제갈/.test(p.name)), ...lodgers.filter((p) => !/알렉산드라|가브리엘라|제갈/.test(p.name))].slice(0, 20);
      const changes = pick.map((p, i) => ({ participantId: p.participantId, fromRoomId: null, toRoomId: ids[i % 4] }));
      await fetch(`${BASE}/room-assignments`, { method: "POST", headers: h, body: JSON.stringify({ changes }) });
    }
    return "ok";
  }, { EVENT, OWNER, BASE });
  if (seeded !== "ok") console.log("seed:", seeded);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?mockGroups=60&mockGroupCount=8&next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/${path}`);
  await page.waitForTimeout(1800);
  if (scheme === "dark") { await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.waitForTimeout(300); }
  return page;
}

// 방(차량) 카드마다 막대·날짜 축의 시작 x와 폭(카드 왼쪽 기준), 이름 글자 크기와 잘림.
const measure = (page, sel) => page.locator(sel).evaluateAll((cards) => cards.map((c) => {
  const cl = c.getBoundingClientRect().left;
  const r = (el) => { const b = el.getBoundingClientRect(); return `${(b.left - cl).toFixed(2)}/${b.width.toFixed(2)}`; };
  const bars = [...c.querySelectorAll(".event-groups__slot-bar")].map(r);
  const head = c.querySelector(".event-groups__slot-axis .event-groups__slot-head");
  const names = [...c.querySelectorAll(".event-groups__name")].map((n) => {
    const rg = document.createRange(); rg.selectNodeContents(n);
    const cut = rg.getBoundingClientRect().width > n.getBoundingClientRect().width + 0.01;
    return `${n.textContent}:${getComputedStyle(n).fontSize}${cut ? ":잘림" : ""}`;
  });
  return { title: c.querySelector("h3, h2")?.textContent, bars: [...new Set(bars)], rows: bars.length, axis: head ? r(head) : null, names };
}));

for (const [path, file, card] of [["rooms", "rooms", ".event-rooms__room, .event-groups__card"], ["rides", "vehicles", ".event-groups__card, .event-rooms__room"]]) {
  for (const scheme of ["light", "dark"]) {
    const page = await open(1440, 1000, scheme, path);
    await page.screenshot({ path: `${outDir}/after-${file}-1440${scheme === "dark" ? "-dark" : ""}.png`, fullPage: true });
    if (scheme === "light") {
      console.log(file, "1440 cards", JSON.stringify(await measure(page, card), null, 0));
      const rows = await page.locator(".event-groups__people > li").evaluateAll((els) => {
        const r = els.map((e) => e.getBoundingClientRect());
        return { rows: r.length, columns: new Set(r.map((b) => Math.round(b.left))).size, widths: [...new Set(r.map((b) => b.width.toFixed(1)))] };
      });
      console.log(file, "1440 pool rows", JSON.stringify(rows));
      const poolBars = await page.locator(".event-groups__pool .event-groups__slot-bar").evaluateAll((els) => els.map((e) => `${e.getBoundingClientRect().left.toFixed(2)}/${e.getBoundingClientRect().width.toFixed(2)}`));
      console.log(file, "1440 pool bars (x/w, viewport)", JSON.stringify([...new Set(poolBars)]), poolBars.length);
    }
    await page.context().close();
  }
  const phone = await open(390, 844, "light", path);
  const first = phone.locator(card).first();
  await first.scrollIntoViewIfNeeded();
  await first.screenshot({ path: `${outDir}/after-${file}-390.png` });
  console.log(file, "390 first card", JSON.stringify(await measure(phone, card)));
  console.log(file, "390 horizontal overflow px", await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  await phone.context().close();
}
await browser.close();
