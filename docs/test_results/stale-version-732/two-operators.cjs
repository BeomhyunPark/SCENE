// Two operators (A = Local owner, B = Local manager) on the real local server (#732).
// Usage: node twoops.cjs <label> <outDir>   (frontend served at http://localhost:4173)
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = "http://localhost:4173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const CSRF = "e2e-csrf";
const label = process.argv[2];
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const log = [];
const say = (line) => { console.log(line); log.push(line); };

async function api(ctx, method, path, data) {
  const res = await ctx.request.fetch(BASE + path, { method, headers: { "X-XSRF-TOKEN": CSRF }, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${path} -> ${res.status()} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
async function operator(browser, userId) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: CSRF, url: BASE }]);
  await api(ctx, "POST", "/api/v1/operator/auth/login", { userId });
  return ctx;
}
function day(offset) {
  return new Date(Date.now() + 9 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
}
/**
 * B leaves the tab and comes back. Headless Chromium never hides a tab, so the page sees what a browser
 * does on a tab switch: visibilityState goes hidden, then visible, with a bubbling visibilitychange each time.
 */
async function awayAndBack(page) {
  const flip = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => value === "hidden" });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    }, state);
  await flip("hidden");
  await page.waitForTimeout(1000);
  await flip("visible");
  await page.waitForTimeout(2500);
  return "hidden->visible";
}
async function waitAndComeBack(page, ms) {
  await page.waitForTimeout(ms);
  return awayAndBack(page);
}

(async () => {
  const browser = await chromium.launch();
  const a = await operator(browser, OWNER);
  const b = await operator(browser, MANAGER);
  const { items } = await api(a, "GET", "/api/v1/operator/spaces");
  const spaceId = items[0].spaceId;
  async function newEvent(name) {
    const { eventId } = await api(a, "POST", `/api/v1/operator/spaces/${spaceId}/events`, {
      name, eventType: "RETREAT", startDate: day(0), endDate: day(2), place: "양평 수양관",
    });
    await api(a, "POST", `/api/v1/operator/events/${eventId}/operators`, { userId: MANAGER, role: "MANAGER" });
    return eventId;
  }
  const stamp = `${label} ${Date.now() % 100000}`;
  // ---- 준비: 활성 행사 하나(신청 1, 방 1, 조 1)와 끝난 행사 하나 ----
  const ev1 = await newEvent(`#732 ${stamp}`);
  const e1 = `/api/v1/operator/events/${ev1}`;
  const { formId } = await api(a, "POST", `${e1}/forms`, {});
  let { lifecycleVersion } = await api(a, "GET", e1);
  await api(a, "POST", `${e1}/activate`, { expectedLifecycleVersion: lifecycleVersion });
  await api(a, "PATCH", `${e1}/forms/${formId}`, { acceptingApplications: true });
  const form = await api(a, "GET", `${e1}/forms/${formId}`);
  const fieldOf = (text) => form.fields.find((field) => field.label === text).fieldId;
  await api(a, "POST", `/api/v1/public/events/${ev1}/forms/${formId}/applications`, {
    answers: [
      { fieldId: fieldOf("이름"), text: "김하늘" },
      { fieldId: fieldOf("전화"), text: "010-3300-0001" },
      { fieldId: fieldOf("또래"), text: "94" },
    ],
    pin: "730914",
  });
  await api(a, "POST", `${e1}/rooms`, { name: "301호", capacity: 6, locationNote: "본관 3층" });
  await api(a, "POST", `${e1}/groups`, { name: "1조" });
  const ev2 = await newEvent(`#732 회고 ${stamp}`);
  const e2 = `/api/v1/operator/events/${ev2}`;
  ({ lifecycleVersion } = await api(a, "GET", e2));
  await api(a, "POST", `${e2}/activate`, { expectedLifecycleVersion: lifecycleVersion });
  ({ lifecycleVersion } = await api(a, "GET", e2));
  await api(a, "POST", `${e2}/end`, { expectedLifecycleVersion: lifecycleVersion });

  const pa = await a.newPage();
  const pb = await b.newPage();
  const shot = (page, name) => page.screenshot({ path: `${out}/${label}-${name}.png` });

  // ---- 1. 회고 ----
  await pb.goto(`/events/${ev2}/retrospective`.replace(/^/, BASE));
  const bBox = pb.getByLabel("이 행사를 마치고 남길 내용을 적어 주세요.");
  await bBox.waitFor().catch(async (e) => { await pb.screenshot({ path: "/tmp/claude-0/s/448412079418/scratchpad/dbg.png" }); console.log(await pb.locator("body").innerText()); throw e; });
  await bBox.fill("B가 쓰던 회고");
  await pa.goto(`${BASE}/events/${ev2}/retrospective`);
  await pa.getByLabel("이 행사를 마치고 남길 내용을 적어 주세요.").fill("A가 먼저 저장한 회고");
  await pa.getByRole("button", { name: "저장" }).click();
  await pa.getByRole("status").filter({ hasText: "저장했어요." }).waitFor();
  say(`retro: B tab ${await waitAndComeBack(pb, 30000)}`);
  await shot(pb, "1-retrospective-before-save");
  await pb.getByRole("button", { name: "저장" }).click();
  await pb.waitForTimeout(2000);
  await shot(pb, "1-retrospective-after-save");
  const retro = await api(a, "GET", `${e2}/retrospective`);
  say(`retro: B screen "${(await pb.locator("[role=alert],[role=status]").allInnerTexts()).join(" / ")}" | server v${retro.version} "${retro.text}"`);

  // ---- 2. 운영 메모 ----
  async function openDrawer(page) {
    await page.goto(`${BASE}/events/${ev1}/participants`);
    const link = page.getByRole("link", { name: /김하늘$/ });
    await link.waitFor();
    await link.locator("xpath=ancestor::td").click({ button: "right" });
    await page.getByRole("menuitem", { name: "운영 정보 수정 (E)" }).click();
    return page.getByLabel("운영 메모");
  }
  await (await openDrawer(pb)).fill("B가 쓰던 메모");
  await (await openDrawer(pa)).fill("A가 먼저 저장한 메모");
  await pa.getByRole("button", { name: "변경 저장" }).click();
  await pa.getByText("저장했어요.").waitFor();
  say(`memo: B tab ${await waitAndComeBack(pb, 30000)}`);
  await shot(pb, "2-memo-before-save");
  await pb.getByRole("button", { name: "변경 저장" }).click();
  await pb.waitForTimeout(2500);
  await shot(pb, "2-memo-after-save");
  const table = await api(a, "GET", `${e1}/applications/table`);
  const op = table.rows[0].operation;
  say(`memo: B screen "${(await pb.locator("[role=alert]").allInnerTexts()).join(" / ")}" | server v${op.version} "${op.memo}"`);

  // ---- 3. 방 고치기 ----
  async function openRoom(page) {
    await page.goto(`${BASE}/events/${ev1}/rooms`);
    await page.getByRole("button", { name: "301호 방 메뉴" }).click();
    await page.getByRole("button", { name: "301호 고치기" }).click();
    return page.getByRole("form", { name: "301호 고치기" });
  }
  const bRoom = await openRoom(pb);
  const aRoom = await openRoom(pa);
  await aRoom.getByLabel("정원").fill("4");
  await aRoom.getByRole("button", { name: "저장" }).click();
  await pa.getByText("301호를 고쳤어요.").waitFor();
  say(`room: B tab ${await waitAndComeBack(pb, 30000)}`);
  await bRoom.getByLabel("방 이름").fill("301호 (큰방)");
  await shot(pb, "3-room-before-save");
  await bRoom.getByRole("button", { name: "저장" }).click();
  await pb.waitForTimeout(2500);
  await shot(pb, "3-room-after-save");
  const rooms = await api(a, "GET", `${e1}/room-board`);
  const room = rooms.rooms[0];
  say(`room: B screen "${(await pb.locator(".event-groups__notice, [role=alert], [role=status]").allInnerTexts()).join(" / ")}" | server v${room.version} "${room.name}" 정원 ${room.capacity}`);

  // ---- 4. 조 이름 바꾸기 ----
  async function openRename(page) {
    await page.goto(`${BASE}/events/${ev1}/groups`);
    await page.getByRole("button", { name: "1조 조 메뉴" }).click();
    await page.getByRole("button", { name: "1조 이름 바꾸기" }).click();
    return page.getByLabel("1조 새 이름");
  }
  await (await openRename(pb)).fill("B가 바꾸려던 새벽조");
  await (await openRename(pa)).fill("아침조");
  await pa.getByRole("article", { name: "1조" }).getByRole("button", { name: "저장" }).click();
  await pa.getByRole("article", { name: "아침조" }).waitFor();
  say(`group: B tab ${await waitAndComeBack(pb, 30000)}`);
  await shot(pb, "4-group-before-save");
  await pb.locator("form.event-groups__rename").getByRole("button", { name: "저장" }).click();
  await pb.waitForTimeout(2500);
  await shot(pb, "4-group-after-save");
  const groups = await api(a, "GET", `${e1}/group-board`);
  const group = groups.groups[0];
  say(`group: B screen "${(await pb.locator(".event-groups__notice, [role=alert], [role=status]").allInnerTexts()).join(" / ")}" | server v${group.version} "${group.name}"`);

  fs.writeFileSync(`${out}/${label}-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
