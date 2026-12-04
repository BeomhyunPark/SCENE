// 조 자동 편성 (DEC-103, #630) against Vite with VITE_API_MOCK=1. The mock calls no AI.
// 200 people, 16 groups (?mockGroups=200&mockGroupCount=16). Leaders are set through the mock API.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP = "http://localhost:5173", outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const browser = await chromium.launch();
const go = (page, path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

async function open(size) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?mockGroups=200&mockGroupCount=16`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.evaluate(async ({ EVENT, OWNER }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 1);
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
  }, { EVENT, OWNER });
  return { ctx, page };
}

/** Puts one person (alternating gender) in groups `from`…`count - 1` and marks them leader. */
async function leaders(page, from, count) {
  return page.evaluate(async ({ EVENT, from, count }) => {
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    const base = `/api/v1/operator/events/${EVENT}`;
    const board = await (await fetch(`${base}/group-board`)).json();
    const men = board.participants.filter((p) => p.groupId === null && p.gender?.optionId === "opt_male");
    const women = board.participants.filter((p) => p.groupId === null && p.gender?.optionId !== "opt_male");
    for (let i = from; i < count; i += 1) {
      const group = board.groups[i];
      const person = (i % 2 === 0 ? men : women).shift();
      await fetch(`${base}/group-assignments`, { method: "POST", headers: h, body: JSON.stringify({ changes: [{ participantId: person.participantId, fromGroupId: null, toGroupId: group.groupId }] }) });
      await fetch(`${base}/groups/${group.groupId}/leaders`, { method: "PUT", headers: h, body: JSON.stringify({ participantIds: [person.participantId], expectedVersion: group.version }) });
    }
    return board.groups.length;
  }, { EVENT, from, count });
}

async function shot(page, name, size, full = true) {
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: `${outDir}/${size}-${name}.png`, fullPage: full });
  mark(`${size} ${name} horizontalOverflow=${overflow}`);
}

for (const size of Object.keys(SIZES)) {
  const { ctx, page } = await open(size);
  const groups = await leaders(page, 0, 15);
  await go(page, `/events/${EVENT}/groups`);
  const button = page.getByRole("button", { name: "자동 편성" });
  await button.waitFor();
  await button.scrollIntoViewIfNeeded();
  mark(`${size} groups=${groups} leaders=15 disabled=${await button.isDisabled()} hint=${await page.getByText("조마다 조장을 먼저 정해 주세요.").count()}`);
  await shot(page, "01-leader-missing", size, false);

  await leaders(page, 15, 16);
  await go(page, `/events/${EVENT}/rooms`);
  await page.waitForTimeout(800);
  await go(page, `/events/${EVENT}/groups`);
  await button.waitFor();
  await button.scrollIntoViewIfNeeded();
  mark(`${size} leaders=16 disabled=${await button.isDisabled()} hint=${await page.getByText("조마다 조장을 먼저 정해 주세요.").count()}`);
  await shot(page, "02-ready", size, false);

  await button.click();
  const done = page.getByText(/명을 조에 나눴어요\. 고친 뒤 공개해 주세요\./);
  await done.waitFor();
  mark(`${size} after click: "${await done.textContent()}" chip="${await page.locator(".event-groups__chip").textContent()}" button=${await button.count()}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "03-assigned", size, false);
  await shot(page, "03-assigned-full", size, true);
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
