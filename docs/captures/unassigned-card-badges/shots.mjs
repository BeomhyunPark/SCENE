// 미배정 카드 새가족 배지·참석 라벨 겹침 전후 캡처. Vite + VITE_API_MOCK=1 목업 캡처이며 실제 서버 클릭 검증이 아니다.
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
const browser = await chromium_launch();
async function chromium_launch() { return pw.chromium.launch(); }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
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
await page.getByRole("link", { name: "조 편성" }).first().click();
await page.waitForTimeout(1500); if (process.env.DBG) await page.screenshot({ path: process.env.DBG });
const card = page.locator(".event-groups__pool-card--card", { hasText: "새가족" }).first();
await card.waitFor();
const li = card.locator("xpath=..");
const natural = await li.evaluate((el) => el.getBoundingClientRect().width);
console.log("natural card width", natural);
for (const [name, width] of [["narrow-300", 300], ["tight-180", 180], ["normal", Math.round(natural)]]) {
  await li.evaluate((el, w) => { el.style.width = `${w}px`; el.style.minWidth = `${w}px`; el.style.maxWidth = `${w}px`; }, width);
  await page.waitForTimeout(200);
  // 겹침 검사: 이름·배지·참석 라벨·메모·손잡이 상자가 서로 겹치는지
  const overlaps = await card.evaluate((c) => {
    const sels = [".event-groups__name", ".event-groups__newcomer", ".event-groups__tag", ".applicant-detail-link", ".event-groups__grip", "input[type=checkbox]"];
    const boxes = sels.map((s) => [s, c.querySelector(s)?.getBoundingClientRect()]).filter(([, r]) => r);
    const hits = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) hits.push(`${boxes[i][0]} × ${boxes[j][0]}`);
    }
    return hits;
  });
  console.log(tag, name, "overlaps:", overlaps.length ? overlaps.join(", ") : "none");
  await card.screenshot({ path: `${outDir}/${tag}-${name}.png` });
}
const rowOverlaps = () => page.evaluate(() => {
  const out = [];
  for (const row of document.querySelectorAll(".event-groups__member")) {
    const els = [...row.querySelectorAll(".event-groups__name, .event-groups__newcomer, .event-groups__tag, .event-groups__role, .event-groups__grip")];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
      if (a.width && b.width && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(row.textContent.slice(0, 20));
    }
  }
  return out;
});
console.log(tag, "조원 행 overlaps:", JSON.stringify(await rowOverlaps()));
const big = page.locator("[aria-label$=\"크게 보기\"]").first();
if (await big.count()) { await big.click(); await page.waitForTimeout(500); console.log(tag, "크게 보기 overlaps:", JSON.stringify(await rowOverlaps())); }
await browser.close();
