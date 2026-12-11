// 미배정 목록 측정(#1088): 조 편성 카드·숙소 줄의 단 수, 카드(줄) 폭, 막대 x·폭, 겹침·잘림. 목업(VITE_API_MOCK=1).
// 사용: node measure-pool.mjs <appUrl> <outDir> <tag> [shots]  — shots를 주면 1440·1280·390·다크 캡처도 남긴다.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright/index.js"); }
const [APP, outDir, tag, shots] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const BASE = `/api/v1/operator/events/${EVENT}`;
const browser = await pw.chromium.launch();

async function open(width, height, path, scheme = "light") {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?mockGroups=60&mockGroupCount=8`);
  await page.waitForFunction(() => window.sceneMock?.groups && navigator.serviceWorker?.controller);
  await page.evaluate(async ({ EVENT, OWNER, BASE }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    const g = window.sceneMock.groups;
    const board = g.readBoard(EVENT, OWNER);
    const all = g.boardSlotsOf(EVENT).map((s) => s.slotId);
    const people = [...board.participants].sort((a, b) => a.participantId.localeCompare(b.participantId));
    people.forEach((p, i) => {
      if (p.attendance === "FULL") g.setChosenSlots(EVENT, p.participantId, all);
      if (i < 40) g.moveAsOtherOperator(EVENT, p.participantId, board.groups[i % 8].groupId, i < 8);
    });
    if (g.setPersonName) {
      // 미배정에 남는 사람 중 둘에게 긴 이름을 준다(카드 글자 줄이기 확인).
      g.setPersonName(EVENT, people[41].participantId, "알렉산드라 김민서");
      g.setPersonName(EVENT, people[43].participantId, "가브리엘라 마르티네스");
    }
    for (let i = 0; i < 20; i++) {
      const r = await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
      if (r.ok) break;
      await new Promise((res) => setTimeout(res, 250));
    }
  }, { EVENT, OWNER, BASE });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?mockGroups=60&mockGroupCount=8&next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/${path}`);
  await page.waitForTimeout(1800);
  if (scheme === "dark") { await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.waitForTimeout(300); }
  return page;
}

const measure = (page) => page.evaluate(() => {
  const list = document.querySelector(".event-groups__pool .event-groups__people, .event-groups__people");
  if (!list) return null;
  const items = [...list.children].map((li) => li.getBoundingClientRect());
  const lefts = [...new Set(items.map((r) => Math.round(r.left)))].sort((a, b) => a - b);
  const widths = [...new Set(items.map((r) => r.width.toFixed(1)))];
  const bars = [...list.querySelectorAll(".event-groups__slot-bar")].map((b) => { const r = b.getBoundingClientRect(); return { x: Math.round(r.left), w: +r.width.toFixed(1) }; });
  const byCol = {};
  for (const b of bars) { const col = lefts.filter((l) => l <= b.x + 0.5).at(-1); (byCol[col] ??= new Set()).add(`${b.x}/${b.w}`); }
  // 겹침·잘림: 카드(줄) 안 이름·점·새가족·메모·손잡이·체크박스·정보줄·막대 상자의 교차, 카드 밖 넘침, 이름 잘림.
  const sels = [".event-groups__pill-name", ".event-groups__newcomer", ".applicant-detail-link", ".event-groups__grip", "input[type=checkbox]", ".event-groups__pool-meta", ".event-groups__slot-bar", ".event-groups__card-tools > :not(.event-groups__grip)"];
  let overlaps = 0, outside = 0, cut = 0; const cutNames = [], fonts = new Set();
  for (const card of list.querySelectorAll(".event-groups__pool-card")) {
    const cr = card.getBoundingClientRect();
    const boxes = sels.flatMap((s) => [...card.querySelectorAll(s)].map((el) => el.getBoundingClientRect())).filter((r) => r.width && r.height);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const inside = (p, q) => p.left >= q.left - 0.5 && p.right <= q.right + 0.5 && p.top >= q.top - 0.5 && p.bottom <= q.bottom + 0.5;
      if (inside(a, b) || inside(b, a)) continue; // 이름 칸 안의 '새' 등 포함 관계는 겹침이 아니다
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps++;
    }
    outside += boxes.filter((r) => r.left < cr.left - 0.5 || r.right > cr.right + 0.5).length;
    for (const n of card.querySelectorAll(".event-groups__name")) {
      const rg = document.createRange(); rg.selectNodeContents(n);
      fonts.add(`${n.textContent}:${getComputedStyle(n).fontSize}`);
      if (rg.getBoundingClientRect().width > n.getBoundingClientRect().width + 0.01) { cut++; cutNames.push(n.textContent); }
    }
  }
  const longFonts = [...fonts].filter((f) => /알렉산드라|가브리엘라/.test(f));
  // 카드(줄) 자체의 높이(격자 칸이 늘려 준 높이가 아니라 내용 높이): 카드는 li 안의 첫 요소.
  const cardHeights = [...new Set([...list.children].map((li) => {
    const c = li.firstElementChild; const before = c.style.height; c.style.height = "auto";
    const h = c.getBoundingClientRect().height.toFixed(1); c.style.height = before; return h;
  }))];
  return { items: items.length, columns: lefts.length, itemWidths: widths, cardHeights, barsByColumn: Object.fromEntries(Object.entries(byCol).map(([k, v]) => [k, [...v]])), height: Math.round(list.getBoundingClientRect().height), overlaps, outside, cut, cutNames, longFonts };
});

for (const [path, name] of [["groups", "groups-pool"], ["rooms", "rooms-pool"]]) {
  for (const width of [1440, 1280, 390]) {
    const page = await open(width, 1000, path);
    const m = await measure(page);
    console.log(tag, name, width, JSON.stringify(m));
    if (shots) {
      const pool = page.locator(".event-groups__pool").first();
      await pool.scrollIntoViewIfNeeded();
      await pool.screenshot({ path: `${outDir}/${tag}-${name}-${width}.png` });
    }
    await page.context().close();
  }
  if (shots) {
    const page = await open(1440, 1000, path, "dark");
    const pool = page.locator(".event-groups__pool").first();
    await pool.scrollIntoViewIfNeeded();
    await pool.screenshot({ path: `${outDir}/${tag}-${name}-1440-dark.png` });
    await page.context().close();
  }
}
await browser.close();
