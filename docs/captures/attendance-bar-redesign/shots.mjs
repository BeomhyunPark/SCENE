// 참석 막대 재디자인 전후 캡처. Vite + VITE_API_MOCK=1 목업 캡처이며 실제 서버 클릭 검증이 아니다.
// 사용: node shots.mjs <appUrl> <outDir> <before|after>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const [APP, outDir, tag] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await pw.chromium.launch();
const scheme = process.env.SCHEME || "light"; // SCHEME=dark: 다크 토큰으로 전체 화면만 찍는다.

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul", });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  // 60명·8개 조 목업(?mockGroups)을 열고, 40명을 조마다 5명씩 넣는다(부분 참석이 조 1~5에 한 명씩 들어간다).
  // 전체 참석인 사람은 모든 칸을 고른 것으로 맞춘다(목업 기본값은 집회 칸만이라 실제와 다르다).
  await page.goto(`${APP}/login?mockGroups=60&mockGroupCount=8`);
  await page.waitForFunction(() => window.sceneMock?.groups);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    const g = window.sceneMock.groups;
    const board = g.readBoard(EVENT, OWNER);
    const all = g.boardSlotsOf(EVENT).map((s) => s.slotId);
    const people = [...board.participants].sort((a, b) => a.participantId.localeCompare(b.participantId));
    people.forEach((p, i) => {
      if (p.attendance === "FULL") g.setChosenSlots(EVENT, p.participantId, all);
      if (i < 40) g.moveAsOtherOperator(EVENT, p.participantId, board.groups[i % 8].groupId, i < 8);
    });
    // 긴 이름 사례: 2조에 4글자 한국 이름과 글자를 줄여 들어가는 긴 외국 이름, 3조에 10px로도 안 들어가는 극단적인 이름.
    // 수정 전 코드에는 이 seam이 없어 건너뛴다.
    if (g.setPersonName) {
      g.setPersonName(EVENT, people[9].participantId, "제갈다솜");
      g.setPersonName(EVENT, people[25].participantId, "알렉산드라 김민서");
      g.setPersonName(EVENT, people[18].participantId, "가브리엘라 마르티네스");
    }
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?mockGroups=60&mockGroupCount=8&next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/groups`);
  await page.waitForTimeout(1500);
  await page.locator(".event-groups__pool-card--card").first().waitFor();
  return page;
}

// 한 조 카드 안 막대·날짜 축·시간대별 표의 시작 x와 폭(카드 왼쪽 기준).
const measureCard = (card) => card.evaluate((c) => {
  const cl = c.getBoundingClientRect().left;
  const r = (el) => { const b = el.getBoundingClientRect(); return { x: +(b.left - cl).toFixed(2), w: +b.width.toFixed(2) }; };
  const rows = [...c.querySelectorAll(".event-groups__member")].map((m) => {
    const bar = m.querySelector(".event-groups__slot-bar");
    const cells = bar ? [...bar.children].map((cell) => r(cell)) : [];
    const nm = m.querySelector(".event-groups__name");
    let cut = null;
    if (nm) { const rg = document.createRange(); rg.selectNodeContents(nm); cut = rg.getBoundingClientRect().width > nm.getBoundingClientRect().width + 0.01; }
    return { name: nm?.textContent, font: nm ? getComputedStyle(nm).fontSize : null, cut, bar: bar ? r(bar) : null, firstCell: cells[0], lastCell: cells.at(-1) };
  });
  const head = c.querySelector(".event-groups__slot-head");
  const days = head ? [...head.children].map(r) : [];
  const ths = [...c.querySelectorAll(".event-groups__headcount-table tbody td")].map(r);
  return { rows, head: head ? { first: days[0], last: days.at(-1) } : null, headcount: ths.length ? { first: ths[0], last: ths.at(-1) } : null };
});

const page = await open(1440, 1000);
// 앱에는 아직 다크 토글이 없다(tokens.css의 [data-theme="dark"]). 다크 캡처는 그 속성을 직접 켠다.
if (scheme === "dark") { await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.waitForTimeout(300); }
await page.screenshot({ path: `${outDir}/${tag}-screen-1440${scheme === "dark" ? "-dark" : ""}.png`, fullPage: true });
if (scheme === "dark") { await browser.close(); process.exit(0); }
const cards = page.locator(".event-groups__card");
const n = await cards.count();
let pick = null;
for (let i = 0; i < n; i++) {
  const c = cards.nth(i);
  const k = await c.locator(".event-groups__member").count();
  const partial = await c.locator(".event-groups__slot-cell--partial").count();
  const long = (await c.textContent()).includes("알렉산드라");
  if (k >= 5 && partial > 0 && long) { pick = c; break; }
}
if (!pick) { console.log("no 5+ partial card with the long name; using 2조"); pick = cards.nth(1); }
await pick.scrollIntoViewIfNeeded();
await pick.screenshot({ path: `${outDir}/${tag}-card.png` });
console.log(tag, "card", JSON.stringify(await measureCard(pick), null, 1));
const allCards = [];
for (let i = 0; i < n; i++) {
  const m = await measureCard(cards.nth(i));
  const bars = m.rows.filter((x) => x.bar);
  const xs = new Set(bars.map((b) => b.bar.x)), ws = new Set(bars.map((b) => b.bar.w));
  console.log(tag, `card ${i} names`, m.rows.map((r) => `${r.name}:${r.font}${r.cut ? ":잘림" : ""}`).join(" | "));
  allCards.push({ i, rows: bars.length, xs: [...xs], ws: [...ws], head: m.head, headcount: m.headcount });
}
console.log(tag, "all cards", JSON.stringify(allCards));
const pool = page.locator(".event-groups__pool").first();
await pool.scrollIntoViewIfNeeded();
await pool.screenshot({ path: `${outDir}/${tag}-pool.png` });
// 간단히 보기 → 부분 참석인 사람을 눌러 연 인적사항 팝업(참석 범위 막대). 수정 후에만 찍는다.
if (tag === "after") {
  await page.locator(".event-groups__view", { hasText: "간단히 보기" }).click();
  await page.waitForTimeout(800);
  console.log(tag, "simple persons", await page.locator(".event-groups__simple-person").count());
  await page.locator(".event-groups__overview, .event-groups__simple").first().screenshot({ path: `${outDir}/${tag}-simple-1440.png` }).catch(async () => { await page.screenshot({ path: `${outDir}/${tag}-simple-1440.png` }); });
  let who = page.locator(".event-groups__simple-person", { hasText: "박수아" });
  if ((await who.count()) === 0) who = page.locator(".event-groups__simple-person");
  who = who.first();
  await who.scrollIntoViewIfNeeded();
  await who.click();
  await page.waitForTimeout(500);
  await page.locator(".event-groups__person").first().screenshot({ path: `${outDir}/${tag}-person-popup.png` });
  await page.keyboard.press("Escape");
  await page.locator(".event-groups__view", { hasText: "조별 카드" }).click();
  await page.waitForTimeout(600);
}
const poolBars = await page.locator(".event-groups__pool-card--card .event-groups__slot-bar").evaluateAll((els) => els.map((e) => +e.getBoundingClientRect().width.toFixed(2)));
console.log(tag, "pool bar widths", JSON.stringify([...new Set(poolBars)]), poolBars.length);

// 숙소 화면: 같은 참석 막대(미배정 줄). 수정 후에만.
if (tag === "after" && scheme === "light") {
  const rooms = await open(1440, 1000);
  await rooms.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/rooms`);
  await rooms.waitForTimeout(1500);
  await rooms.screenshot({ path: `${outDir}/${tag}-rooms-1440.png` });
  await rooms.context().close();
}

// 390px 휴대폰: 첫 조 카드와 막대 측정
if (scheme === "light") {
  const phone = await open(390, 844);
  // 긴 이름이 든 조(2조) 카드. 휴대폰은 조 카드가 한 장씩이라 2조로 넘긴다.
  let pcard = phone.locator(".event-groups__card", { hasText: "알렉산드라" });
  if ((await pcard.count()) === 0) {
    const next = phone.getByRole("button", { name: /다음|뒤 조|next/i }).first();
    if (await next.count()) { await next.click(); await phone.waitForTimeout(500); }
    pcard = phone.locator(".event-groups__card", { hasText: "알렉산드라" });
  }
  if ((await pcard.count()) === 0) pcard = phone.locator(".event-groups__card");
  pcard = pcard.first();
  await pcard.scrollIntoViewIfNeeded();
  await pcard.screenshot({ path: `${outDir}/${tag}-390-card.png` });
  const m = await measureCard(pcard);
  console.log(tag, "390 card", JSON.stringify(m.rows.filter((r) => r.bar).map((r) => r.bar)), JSON.stringify(m.head));
  console.log(tag, "390 names", m.rows.map((r) => `${r.name}:${r.font}${r.cut ? ":잘림" : ""}`).join(" | "));
  const ov = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(tag, "390 horizontal overflow px", ov);
}
await browser.close();
