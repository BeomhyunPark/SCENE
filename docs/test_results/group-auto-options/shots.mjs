// 자동 편성 창 (DEC-126, #1137): options, 꼭 같은 조, 같은 조 피하기(권한자만) against Vite with VITE_API_MOCK=1. 40 people, 4 groups with leaders.
// Usage: node shots.mjs <appUrl> <outDir>. Captures stay out of the repository (docs/ ignores images).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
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

/**
 * Leaders: 1조 여 96, 2조 여 94, 3조 남 97, 4조 남 01 (2001). Optionally a pair (for the MANAGER view): one unassigned
 * woman paired with both women leaders, so under 안 섞기 she can only stay unassigned for the pair.
 */
async function open(size, viewer, seed = {}) {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.goto(`${APP}/login?mockGroups=40&mockGroupCount=4`);
  await page.waitForFunction(() => window.sceneMock?.operator && navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.evaluate(async ({ EVENT, OWNER, viewer, seed }) => {
    window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 1);
    const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
    const base = `/api/v1/operator/events/${EVENT}`;
    const post = (path, body, method = "POST") => fetch(`${base}${path}`, { method, headers: h, body: JSON.stringify(body) });
    await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: OWNER }) });
    const board = await (await fetch(`${base}/group-board`)).json();
    const free = board.participants.filter((p) => p.groupId === null);
    const wanted = [["opt_female", "96"], ["opt_female", "94"], ["opt_male", "97"], ["opt_male", "01"]];
    const leaders = [];
    for (let i = 0; i < board.groups.length; i += 1) {
      const group = board.groups[i];
      const [gender, cohort] = wanted[i];
      const person = free.find((p) => p.gender?.optionId === gender && p.cohort === cohort && !leaders.includes(p));
      leaders.push(person);
      await post("/group-assignments", { changes: [{ participantId: person.participantId, fromGroupId: null, toGroupId: group.groupId }] });
      await post(`/groups/${group.groupId}/leaders`, { participantIds: [person.participantId], expectedVersion: group.version }, "PUT");
    }
    if (seed.together) {
      // A man and a woman always together, and a bundle of three.
      const man = free.find((p) => p.gender?.optionId === "opt_male" && !leaders.includes(p) && p.cohort === "95");
      const woman = free.find((p) => p.gender?.optionId === "opt_female" && !leaders.includes(p) && p.cohort === "96");
      await post("/group-togethers", { participantIds: [man.participantId, woman.participantId] });
      const [x, y, z] = free.filter((p) => p.cohort === "92").slice(0, 3);
      await post("/group-togethers", { participantIds: [x.participantId, y.participantId] });
      await post("/group-togethers", { participantIds: [y.participantId, z.participantId] });
    }
    if (seed.pair) {
      const woman = free.find((p) => p.gender?.optionId === "opt_female" && !leaders.includes(p) && p.cohort === "98");
      for (const leader of leaders.slice(0, 2)) await post("/group-separations", { participantIds: [woman.participantId, leader.participantId] });
    }
    if (viewer !== OWNER) await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: viewer }) });
  }, { EVENT, OWNER, viewer, seed });
  await go(page, `/events/${EVENT}/groups`);
  await page.getByText(/^전체 \d+ · 배정 \d/).waitFor();
  await page.waitForTimeout(1000);
  return { ctx, page };
}

async function shot(page, name, size, full = false) {
  await page.waitForTimeout(800);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: `${outDir}/${size}-${name}.png`, fullPage: full });
  mark(`${size} ${name} horizontalOverflow=${overflow}`);
}

/** Presses one segment of a SegmentedControl in the window. */
async function segment(dialog, group, name) {
  await dialog.getByRole("group", { name: group }).getByRole("button", { name, exact: true }).click();
}

async function steps(dialog, group, times) {
  for (let i = 0; i < times; i += 1) await dialog.getByRole("group", { name: group }).getByRole("button", { name: `${group} 늘리기` }).click();
}

async function span(dialog, years) {
  await dialog.getByRole("switch", { name: "조원 나이 폭" }).click();
  const now = 2;
  for (let i = now; i < years; i += 1) await dialog.getByRole("group", { name: "조원 나이 폭" }).getByRole("button", { name: "조원 나이 폭 늘리기" }).click();
}

/** Opens the options, sets them, runs, and returns the notice text. */
async function run(page, set) {
  const auto = page.getByRole("button", { name: /자동 편성$/ });
  await auto.scrollIntoViewIfNeeded();
  await auto.click();
  const dialog = page.getByRole("dialog", { name: "자동 편성" });
  await dialog.waitFor();
  await set(dialog);
  await dialog.getByRole("button", { name: "자동 편성 시작" }).click();
  await dialog.waitFor({ state: "detached" });
  const toast = page.locator(".event-groups__toast");
  await toast.waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  return (await toast.textContent())?.trim();
}

/** Group cards as "1조: 여97, 남96 …" for the click log. */
async function cards(page) {
  return page.evaluate(async (EVENT) => {
    const board = await (await fetch(`/api/v1/operator/events/${EVENT}/group-board`)).json();
    return board.groups.map((group) => {
      const people = board.participants.filter((p) => p.groupId === group.groupId);
      const gender = (p) => (p.gender?.optionId === "opt_female" ? "여" : p.gender?.optionId === "opt_male" ? "남" : "?");
      return `${group.name}: ${people.map((p) => `${p.leader ? "*" : ""}${gender(p)}${p.cohort ?? "-"}`).join(" ")}`;
    }).concat(`미배정 ${board.participants.filter((p) => p.groupId === null).length}`);
  }, EVENT);
}

const RUNS = [
  ["02-mix", "섞기(기본)", async () => {}],
  ["03-separate", "안 섞기", async (d) => segment(d, "성비", "안 섞기")],
  ["04-leader-up-to-2", "조장보다 2살 많은 것까지", async (d) => { await segment(d, "조장 기준 나이", "N살 많은 것까지"); await steps(d, "조장보다 많은 나이", 2); }],
  ["05-leader-younger", "조장보다 어린 사람만", async (d) => segment(d, "조장 기준 나이", "조장보다 어린 사람만")],
  ["06-span-2", "조원 나이 폭 2살 이내", async (d) => span(d, 2)],
];

for (const size of Object.keys(SIZES)) {
  // The window: OWNER (holds the pair key) and a MANAGER without it, then each 관리 opened.
  for (const [viewer, name] of [[OWNER, "01-window-owner"], [MANAGER, "01-window-manager"]]) {
    const { ctx, page } = await open(size, viewer, { together: true, pair: true });
    await page.getByRole("button", { name: /자동 편성$/ }).click();
    const dialog = page.getByRole("dialog", { name: "자동 편성" });
    await dialog.getByText(/^\d+쌍$/).first().waitFor();
    mark(`${size} ${name}: sections=${await dialog.locator("h3").allTextContents()}`);
    await shot(page, name, size);
    if (viewer === OWNER) {
      await segment(dialog, "성비", "안 섞기");
      await segment(dialog, "조장 기준 나이", "N살 많은 것까지");
      await steps(dialog, "조장보다 많은 나이", 2);
      await span(dialog, 3);
      await shot(page, "01b-window-set", size);
      await dialog.getByRole("region", { name: "꼭 같은 조", exact: true }).getByRole("button", { name: "관리" }).click();
      await dialog.getByRole("region", { name: "꼭 같은 조", exact: true }).scrollIntoViewIfNeeded();
      await shot(page, "01c-together-manage", size);
      await dialog.getByRole("region", { name: "같은 조 피하기", exact: true }).getByRole("button", { name: "관리" }).click();
      await dialog.getByRole("region", { name: "같은 조 피하기", exact: true }).scrollIntoViewIfNeeded();
      await shot(page, "01d-apart-manage-owner-only", size);
    }
    await ctx.close();
  }
  for (const [name, label, set] of RUNS) {
    const { ctx, page } = await open(size, OWNER);
    const text = await run(page, (d) => set(d, page));
    mark(`${size} ${label}: "${text}"`);
    for (const line of await cards(page)) mark(`  ${line}`);
    await shot(page, name, size, size === "1440");
    await ctx.close();
  }
  // Saved options: a MANAGER (no pair key) opens the dialog and sees what the OWNER last ran.
  {
    const { ctx, page } = await open(size, OWNER, { pair: true });
    await run(page, async (d) => {
      await segment(d, "성비", "안 섞기");
      await span(d, 2);
    });
    await page.evaluate(async () => {
      const h = { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: h, body: JSON.stringify({ userId: "00000000-0000-4000-8000-000000000002" }) });
    });
    // The mock lives in the page: move away and back instead of reloading.
    await go(page, `/events/${EVENT}`);
    await page.waitForTimeout(800);
    await go(page, `/events/${EVENT}/groups`);
    await page.getByText(/^전체 \d+ · 배정 \d/).waitFor();
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: /자동 편성$/ }).click();
    await page.getByRole("dialog", { name: "자동 편성" }).waitFor();
    await shot(page, "07-manager-sees-saved-options", size);
    await ctx.close();
  }
  // Pairs and options together: the holder reads both counts, a MANAGER without the key only the options one.
  for (const [viewer, name] of [[OWNER, "08-owner-options-and-pair"], [MANAGER, "09-manager-options-and-pair"]]) {
    const { ctx, page } = await open(size, viewer, { pair: true });
    const text = await run(page, async (d) => {
      await segment(d, "성비", "안 섞기");
      await span(d, 2);
    });
    mark(`${size} ${name}: "${text}"`);
    await shot(page, name, size);
    await ctx.close();
  }
  // 꼭 같은 조 under 안 섞기: the man–woman pair goes in together as an exception, the bundle of three stays whole.
  {
    const { ctx, page } = await open(size, MANAGER, { together: true });
    const text = await run(page, (d) => segment(d, "성비", "안 섞기"));
    mark(`${size} together: "${text}"`);
    for (const line of await cards(page)) mark(`  ${line}`);
    await shot(page, "10-together-exception", size, size === "1440");
    await ctx.close();
  }
}
await browser.close();
console.log(log.join("\n"));
