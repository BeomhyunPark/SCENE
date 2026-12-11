// 미배정 카드 압축 전후 캡처. Vite + VITE_API_MOCK=1 목업 캡처이며 실제 서버 클릭 검증이 아니다.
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

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock?.groups);
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}`);
  await page.locator("form button[type=submit]").last().click();
  await page.waitForURL(/\/events\//);
  await page.waitForTimeout(800);
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/groups`);
  await page.waitForTimeout(1500);
  if (process.env.DBG) await page.screenshot({ path: process.env.DBG });
  await page.locator(".event-groups__pool-card--card").first().waitFor();
  return page;
}

// 겹침 측정: 한 카드 안에서 이름·새가족 배지·메모·손잡이·체크박스·성별소속 글씨 상자가 서로 겹치는지.
const measure = (card) => card.evaluate((c) => {
  const sels = [".event-groups__name", ".event-groups__newcomer", ".applicant-detail-link", ".event-groups__grip", "input[type=checkbox]", ".event-groups__meta", ".event-groups__slot-bar"];
  const boxes = sels.flatMap((s) => [...c.querySelectorAll(s)].map((el) => [s, el.getBoundingClientRect()])).filter(([, r]) => r.width && r.height);
  const hits = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i][1], b = boxes[j][1];
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) hits.push(`${boxes[i][0]} × ${boxes[j][0]}`);
  }
  const cr = c.getBoundingClientRect();
  const outside = boxes.filter(([, r]) => r.left < cr.left - 0.5 || r.right > cr.right + 0.5).map(([s]) => s);
  return { hits, outside, height: Math.round(cr.height * 10) / 10, width: Math.round(cr.width * 10) / 10 };
});

const page = await open(1440, 1000);
const cards = page.locator(".event-groups__pool-card--card");
// 새가족 + 부분 참석 카드를 고른다(없으면 새가족 카드).
const pick = async () => {
  const n = await cards.count();
  for (let i = 0; i < n; i++) {
    const c = cards.nth(i);
    const t = await c.textContent();
    if (t.includes("새가족") && t.includes("부분 참석")) return c;
  }
  return cards.filter({ hasText: "새가족" }).first();
};
const card = await pick();
const li = card.locator("xpath=..");
const natural = await li.evaluate((el) => el.getBoundingClientRect().width);
console.log(tag, "natural card width", natural);

// 1) 미배정 영역 전체(1440)
const pool = page.locator(".event-groups__people--cards").first();
await pool.scrollIntoViewIfNeeded();
await pool.screenshot({ path: `${outDir}/${tag}-pool-1440.png` });
const gridInfo = await pool.evaluate((el) => ({ cards: el.children.length, height: Math.round(el.getBoundingClientRect().height) }));
console.log(tag, "pool 1440", JSON.stringify(gridInfo));

// 2) 카드 한 장(자연 폭) 확대 + 폭별 겹침
const all = [];
for (const [name, width] of [["card", Math.round(natural)], ["narrow-300", 300], ["tight-180", 180]]) {
  await li.evaluate((el, w) => { el.style.width = `${w}px`; el.style.minWidth = `${w}px`; el.style.maxWidth = `${w}px`; }, width);
  await page.waitForTimeout(200);
  const r = await measure(card);
  all.push({ name, ...r });
  console.log(tag, name, JSON.stringify(r));
  if (name === "card") await card.screenshot({ path: `${outDir}/${tag}-card.png` });
}
// 1440 화면의 모든 미배정 카드(원래 폭) 겹침 합계
await li.evaluate((el) => { el.style.width = ""; el.style.minWidth = ""; el.style.maxWidth = ""; });
await page.waitForTimeout(200);
const total = await cards.evaluateAll((els) => els.length);
let bad = 0, tallest = 0;
for (let i = 0; i < total; i++) { const r = await measure(cards.nth(i)); if (r.hits.length || r.outside.length) bad++; tallest = Math.max(tallest, r.height); }
console.log(tag, `1440 전체 카드 ${total}장, 겹침/넘침 카드 ${bad}장, 가장 높은 카드 ${tallest}px`);
await page.context().close();

// 3) 390px
const phone = await open(390, 844);
const pcards = phone.locator(".event-groups__pool-card--card");
const pn = await pcards.count();
let pbad = 0, ptall = 0;
for (let i = 0; i < pn; i++) { const r = await measure(pcards.nth(i)); if (r.hits.length || r.outside.length) pbad++; ptall = Math.max(ptall, r.height); }
console.log(tag, `390 전체 카드 ${pn}장, 겹침/넘침 카드 ${pbad}장, 가장 높은 카드 ${ptall}px`);
const ppool = phone.locator(".event-groups__people--cards").first();
await ppool.scrollIntoViewIfNeeded();
await ppool.screenshot({ path: `${outDir}/${tag}-pool-390.png` });
await browser.close();
