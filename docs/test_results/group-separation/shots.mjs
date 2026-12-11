// 같은 조 피하기 (DEC-125, #1105) against Vite with VITE_API_MOCK=1. 40 people, 4 groups with leaders.
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP = "http://localhost:5173", outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";
const SIZES = {
  1440: { viewport: { width: 1440, height: 1000 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const browser = await chromium.launch();
const go = (page, path) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

/** Seeds as the OWNER through the mock API: leaders for 4 groups, a pair of two unassigned people, a pair put in 1조 by hand. */
async function open(size, viewer, options = {}) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?mockGroups=40&mockGroupCount=4`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.evaluate(async ({ EVENT, OWNER, MANAGER, viewer, options }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 1);
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    const base = `/api/v1/operator/events/${EVENT}`;
    const post = (path, body, method = "POST") => fetch(`${base}${path}`, { method, headers: h, body: JSON.stringify(body) });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    let board = await (await fetch(`${base}/group-board`)).json();
    const free = board.participants.filter((p) => p.groupId === null);
    for (let i = 0; i < board.groups.length; i += 1) {
      const group = board.groups[i];
      const person = free.shift();
      await post("/group-assignments", { changes: [{ participantId: person.participantId, fromGroupId: null, toGroupId: group.groupId }] });
      await post(`/groups/${group.groupId}/leaders`, { participantIds: [person.participantId], expectedVersion: group.version }, "PUT");
    }
    const [a, b, c, d, e] = free;
    await post("/group-separations", { participantIds: [a.participantId, b.participantId] });
    await post("/group-separations", { participantIds: [c.participantId, d.participantId] });
    await post("/group-assignments", { changes: [c, d].map((p) => ({ participantId: p.participantId, fromGroupId: null, toGroupId: board.groups[0].groupId })) });
    if (options.unavoidable) {
      board = await (await fetch(`${base}/group-board`)).json();
      for (const leader of board.participants.filter((p) => p.leader)) {
        await post("/group-separations", { participantIds: [e.participantId, leader.participantId] });
      }
    }
    if (options.leaderPair) {
      const leader = (await (await fetch(`${base}/group-board`)).json()).participants.find((p) => p.leader && p.groupId === board.groups[0].groupId);
      await post("/group-separations", { participantIds: [leader.participantId, c.participantId] });
    }
    if (options.managerDeputy) {
      // A MANAGER without the key makes the leader's pair the group's deputy: saved as usual.
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: MANAGER }) });
      const group = (await (await fetch(`${base}/group-board`)).json()).groups[0];
      const leader = (await (await fetch(`${base}/group-board`)).json()).participants.find((p) => p.leader && p.groupId === group.groupId);
      const r = await post(`/groups/${group.groupId}/leaders`, { participantIds: [leader.participantId], deputyIds: [c.participantId], expectedVersion: group.version }, "PUT");
      window.__managerDeputy = r.status;
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    }
    if (options.grant) await post(`/operators/${MANAGER}/permissions`, { grants: ["GROUP_SEPARATION_MANAGE"], revokes: [] }, "PUT");
    if (viewer !== OWNER) await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: viewer }) });
  }, { EVENT, OWNER, MANAGER, viewer, options });
  return { ctx, page };
}

async function shot(page, name, size, full = false) {
  await page.waitForTimeout(1000);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: `${outDir}/${size}-${name}.png`, fullPage: full });
  mark(`${size} ${name} horizontalOverflow=${overflow}`);
}

async function groups(page) {
  await go(page, `/events/${EVENT}/groups`);
  await page.getByText(/^전체 \d+ · 배정 \d/).waitFor();
  const auto = page.getByRole("button", { name: /자동 편성$/ });
  await auto.waitFor();
  // The button turns into the AI one once the key check answers; scroll after that.
  await page.waitForTimeout(1000);
  await auto.scrollIntoViewIfNeeded();
  return auto;
}

for (const size of Object.keys(SIZES)) {
  // OWNER: the entry, the sheet, then 자동 편성 with one pair that cannot be kept apart.
  {
    const { ctx, page } = await open(size, OWNER, { unavoidable: false });
    await groups(page);
    const entry = page.getByRole("button", { name: "같은 조 피하기", exact: true });
    mark(`${size} owner entry=${await entry.count()}`);
    await shot(page, "01-owner-board", size);
    await entry.click();
    const sheet = page.getByRole("dialog", { name: "같은 조 피하기" });
    await sheet.getByText("같은 조 · 1조").waitFor();
    mark(`${size} owner sheet pairs=${await sheet.locator(".separation-sheet__pair").count()} together=${await sheet.getByText("같은 조 · 1조").count()}`);
    await shot(page, "02-owner-sheet", size);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(size, OWNER, { unavoidable: true });
    const auto = await groups(page);
    await auto.click();
    const done = page.getByText(/조장·부조장과 짝이라 1명은 미배정으로 남겼어요/);
    await done.waitFor();
    mark(`${size} owner auto: "${await page.locator(".event-groups__toast").textContent()}"`);
    await shot(page, "03-owner-auto", size);
    await ctx.close();
  }
  // 조장 정하기: a pair cannot be one group's leader and deputy; the line names no pair.
  {
    const { ctx, page } = await open(size, OWNER, { leaderPair: true });
    await groups(page);
    await page.getByRole("button", { name: "조장 정하기" }).click();
    const sheet = page.getByRole("dialog", { name: "조장 정하기" });
    await sheet.getByRole("combobox", { name: "1조 부조장" }).click();
    await page.getByRole("option").filter({ hasNotText: "없음" }).first().click();
    const line = sheet.getByText(/같은 조 피하기로 정한 두 사람이에요/);
    await line.waitFor();
    await line.scrollIntoViewIfNeeded();
    mark(`${size} leader sheet refused: "${await line.textContent()}"`);
    await shot(page, "08-owner-leader-sheet-refused", size);
    await ctx.close();
  }
  // Board warnings: the same state (a MANAGER without the key made the leader's pair the deputy), seen by the OWNER
  // and by that MANAGER.
  for (const [viewer, name] of [[OWNER, "09-owner-board-warnings"], [MANAGER, "10-manager-board-same-state"]]) {
    const { ctx, page } = await open(size, viewer, { leaderPair: true, managerDeputy: true });
    await go(page, `/events/${EVENT}/groups`);
    const card = page.getByRole("article", { name: "1조" });
    await card.waitFor();
    await page.waitForTimeout(1200);
    await card.scrollIntoViewIfNeeded();
    const chip = await card.getByText(/같은 조 피하기 \d쌍/).count();
    const marks = await card.getByRole("button", { name: /^같은 조 피하기:/ }).count();
    if (chip) await card.getByRole("button", { name: /^같은 조 피하기:/ }).first().click();
    mark(`${size} ${name}: chip=${chip} marks=${marks}`);
    await shot(page, name, size);
    if (viewer === OWNER) {
      await page.getByRole("button", { name: "같은 조 피하기", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "같은 조 피하기" });
      await sheet.getByText(/조장·부조장\)/).waitFor();
      mark(`${size} owner sheet leading pair="${await sheet.getByText(/조장·부조장\)/).textContent()}"`);
      await shot(page, "11-owner-sheet-leading-pair", size);
    }
    await ctx.close();
  }
  // MANAGER with the OWNER's grant: the same sheet.
  {
    const { ctx, page } = await open(size, MANAGER, { grant: true });
    await groups(page);
    await page.getByRole("button", { name: "같은 조 피하기", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "같은 조 피하기" });
    await sheet.getByText("같은 조 · 1조").waitFor();
    mark(`${size} granted manager sheet pairs=${await sheet.locator(".separation-sheet__pair").count()}`);
    await shot(page, "04-granted-manager-sheet", size);
    await ctx.close();
  }
  // MANAGER without it: no entry, no request, and 자동 편성 says nothing about pairs.
  {
    const { ctx, page } = await open(size, MANAGER, { unavoidable: true });
    const asked = [];
    page.on("request", (request) => { if (request.url().includes("group-separations")) asked.push(request.url()); });
    const auto = await groups(page);
    mark(`${size} manager entry=${await page.getByRole("button", { name: "같은 조 피하기", exact: true }).count()}`);
    await shot(page, "05-manager-board", size);
    await auto.click();
    await page.getByText(/명을 조에 나눴어요/).waitFor();
    const text = await page.locator(".event-groups__toast").textContent();
    mark(`${size} manager auto: "${text}" mentionsPair=${/짝|같은 조 피하기/.test(await page.locator("body").innerText())} separationRequests=${asked.length}`);
    await shot(page, "06-manager-auto", size);
    await ctx.close();
  }
  // OWNER's permission editor for the MANAGER: the new row, off by default.
  {
    const { ctx, page } = await open(size, OWNER);
    await go(page, `/events/${EVENT}/operators`);
    await page.getByRole("button", { name: "Local manager 메뉴" }).click();
    await page.getByRole("menuitem", { name: "권한" }).click();
    const editor = page.getByRole("dialog", { name: /Local manager님의 권한/ });
    const row = editor.getByText("같은 조 피하기", { exact: true });
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    mark(`${size} permission editor row=${await row.count()}`);
    await shot(page, "07-owner-permission-editor", size);
    await ctx.close();
  }
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
