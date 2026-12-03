// I6 (#348) 미배정 card after the user's 2026-12-03 decision ("열 길이 필요함"): a small 신청 보기 link beside the
// name opens the same 신청 상세; the name still picks. VITE_API_MOCK=1 Vite on :5199.
// Usage: NODE_PATH=<playwright> node i6-unassigned-click.cjs <outDir>
const fs = require("fs");
const { chromium, open, DESKTOP, PHONE } = require("./mock-setup.cjs");
const OUT = process.argv[2];
const log = [];
const mark = (line) => { log.push(line); console.log(line); };
const NAME = "최세나"; // the one left 미배정 by mock-setup

(async () => {
  const browser = await chromium.launch();
  for (const [label, viewport] of [["1440", DESKTOP], ["390", PHONE]]) {
    const s = await open(browser, viewport);
    const page = s.page;
    for (const segment of ["groups", "rooms"]) {
      await s.go(`/events/${s.eventId}/${segment}`);
      const pick = page.getByRole("checkbox", { name: `96 ${NAME} 고르기` });
      await pick.waitFor({ timeout: 30000 });
      await page.getByText(`96 ${NAME}`, { exact: true }).click();
      mark(`${label} ${segment}: 이름 누르면 고르기 ${await pick.isChecked()}`);
      await page.getByText(`96 ${NAME}`, { exact: true }).click();
      const link = page.getByRole("link", { name: `96 ${NAME} 신청 보기` });
      await link.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/0${segment === "groups" ? 7 : 8}-unassigned-${segment}-${label}.png`, fullPage: true });
      await link.click();
      await page.getByRole("heading", { name: "신청 내용" }).waitFor({ timeout: 30000 });
      mark(`${label} ${segment}: 신청 보기 → ${new URL(page.url()).pathname === `/events/${s.eventId}/participants/${s.apps[3]}` ? "같은 신청 상세" : page.url()}`);
      await page.getByRole("link", { name: "이전 화면" }).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/${segment}`), { timeout: 30000 });
      mark(`  뒤로 → /${segment}, 가로 넘침 ${await s.overflow()}`);
    }
    mark(`${label}: 페이지 오류 ${s.errors.length}건`);
    await s.ctx.close();
  }
  fs.writeFileSync(`${OUT}/unassigned-click-log.txt`, log.join("\n") + "\n");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
