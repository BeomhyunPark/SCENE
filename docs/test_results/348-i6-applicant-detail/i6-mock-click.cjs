// I6 (#348) mock re-check (2026-12-03, after merging main): on 현장 운영 (1440 detail panel, 390 list), 조 편성 and
// 숙소 the participant name opens the same 신청 상세, and its back arrow returns to the screen it came from.
// The 미배정 card keeps the name as the pick button. VITE_API_MOCK=1 Vite on :5199.
// Usage: NODE_PATH=<playwright> node i6-mock-click.cjs <outDir>
const fs = require("fs");
const { chromium, open, DESKTOP, PHONE } = require("./mock-setup.cjs");
const OUT = process.argv[2];
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const NAME = "이조원";

(async () => {
  const browser = await chromium.launch();
  const d = await open(browser, DESKTOP);
  const page = d.page;
  const expected = `/events/${d.eventId}/participants/${d.apps[1]}`;
  const back = async (from, shot) => {
    await page.getByRole("heading", { name: "신청 내용" }).waitFor({ timeout: 30000 });
    const path = new URL(page.url()).pathname;
    mark(`${from} → ${path === expected ? "같은 신청 상세" : `다른 주소 ${path}`}`);
    if (shot) await page.screenshot({ path: `${OUT}/${shot}`, fullPage: true });
    await page.getByRole("link", { name: "이전 화면" }).click();
    await page.waitForURL((url) => !url.pathname.includes("/participants/"), { timeout: 30000 });
    mark(`  뒤로 → ${new URL(page.url()).pathname.replace(`/events/${d.eventId}`, "")}`);
  };

  // 현장 운영 1440: the row selects; the name in the detail panel is the link.
  await d.go(`/events/${d.eventId}/field`);
  await page.getByRole("button", { name: new RegExp(NAME) }).first().click();
  const panelName = page.locator(".event-field__detail-name").getByRole("link", { name: NAME });
  await panelName.waitFor({ timeout: 30000 });
  await page.screenshot({ path: `${OUT}/01-field-1440-panel-name.png`, fullPage: true });
  await panelName.click();
  await back("현장 운영 1440(상세 패널 이름)", "02-detail-from-field-1440.png");

  for (const [label, segment, shot] of [["조 편성 1440", "groups", "03-groups-1440.png"], ["숙소 1440", "rooms", "04-rooms-1440.png"]]) {
    await d.go(`/events/${d.eventId}/${segment}`);
    const link = page.getByRole("link", { name: NAME }).first();
    await link.waitFor({ timeout: 30000 });
    await page.screenshot({ path: `${OUT}/${shot}`, fullPage: true });
    const href = await link.getAttribute("href");
    mark(`${label}: 이름 링크 ${href === expected ? "같은 상세" : href}`);
    const unassigned = await page.getByRole("link", { name: "최세나" }).count();
    mark(`${label}: 미배정 최세나 이름 링크 ${unassigned}개`);
    await link.click();
    await back(label);
  }
  mark(`1440 페이지 오류 ${d.errors.length}건`);
  await d.ctx.close();

  // 현장 운영 390: the name in the list is the link.
  const p = await open(browser, PHONE);
  const sp = p.page;
  await p.go(`/events/${p.eventId}/field`);
  const phoneLink = sp.getByRole("link", { name: NAME }).first();
  await phoneLink.waitFor({ timeout: 30000 });
  await sp.screenshot({ path: `${OUT}/05-field-390.png`, fullPage: true });
  mark(`현장 운영 390 가로 넘침 ${await p.overflow()}`);
  await phoneLink.click();
  await sp.getByRole("heading", { name: "신청 내용" }).waitFor({ timeout: 30000 });
  mark(`현장 운영 390 → ${new URL(sp.url()).pathname === `/events/${p.eventId}/participants/${p.apps[1]}` ? "같은 신청 상세" : sp.url()}`);
  mark(`신청 상세 390 가로 넘침 ${await p.overflow()}`);
  await sp.screenshot({ path: `${OUT}/06-detail-from-field-390.png`, fullPage: true });
  await sp.getByRole("link", { name: "이전 화면" }).click();
  await sp.waitForURL((url) => url.pathname.endsWith("/field"), { timeout: 30000 });
  mark("  뒤로 → /field");
  for (const [label, segment] of [["조 편성 390", "groups"], ["숙소 390", "rooms"]]) {
    await p.go(`/events/${p.eventId}/${segment}`);
    const link = sp.getByRole("link", { name: NAME }).first();
    await link.waitFor({ timeout: 30000 });
    await link.click();
    await sp.getByRole("heading", { name: "신청 내용" }).waitFor({ timeout: 30000 });
    await sp.getByRole("link", { name: "이전 화면" }).click();
    await sp.waitForURL((url) => url.pathname.endsWith(`/${segment}`), { timeout: 30000 });
    mark(`${label}: 이름 → 신청 상세 → 뒤로 /${segment}, 가로 넘침 ${await p.overflow()}`);
  }

  // Opened from 참가 현황 (typed address inside the app), the back arrow still goes to 참가 현황.
  await p.go(`/events/${p.eventId}/participants/${p.apps[1]}`);
  await sp.getByRole("heading", { name: "신청 내용" }).waitFor({ timeout: 30000 });
  mark(`주소로 연 상세의 뒤로: ${await sp.getByRole("link", { name: "신청자 목록" }).getAttribute("href")}`);
  mark(`390 페이지 오류 ${p.errors.length}건`);
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nFAILED: " + e + "\n"); process.exit(1); });
