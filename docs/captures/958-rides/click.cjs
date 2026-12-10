// Usage: node click.cjs (after setup.py; backend :8080, frontend pnpm dev :5173 with the mock off).
// Operator 1440×900 and participant 390 captures for 차량 (DEC-113). Writes PNGs next to this file.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const seed = JSON.parse(fs.readFileSync(path.join(OUT, "seed.json"), "utf8"));
const WEB = "http://localhost:5173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const note = (line) => {
  log.push(line);
  console.log(line);
};

async function operatorCookie() {
  const res = await fetch("http://localhost:8080/api/v1/operator/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf", Cookie: "XSRF-TOKEN=dev-csrf" },
    body: JSON.stringify({ userId: OWNER }),
  });
  const set = res.headers.get("set-cookie") || "";
  return /SCENE_SESSION=([^;]+)/.exec(set)[1];
}

(async () => {
  const browser = await chromium.launch();
  const op = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR" });
  await op.addCookies([
    { name: "SCENE_SESSION", value: await operatorCookie(), url: WEB },
    { name: "XSRF-TOKEN", value: "dev-csrf", url: WEB },
  ]);
  const page = await op.newPage();
  page.on("console", (m) => m.type() === "error" && note(`console error: ${m.text()}`));
  await page.goto(`${WEB}/events/${seed.eventId}/rides`);
  await page.getByText(/^배정 \d/).waitFor();
  await page.screenshot({ path: path.join(OUT, "01-operator-board.png"), fullPage: true });
  note(`01 board: ${await page.getByText(/^배정 \d/).textContent()}`);

  // Pick the people who still need a vehicle and send them to 2호차 with the bar.
  await page.getByRole("checkbox", { name: "전체 선택" }).check();
  await page.getByRole("combobox", { name: "보낼 차량" }).click();
  await page.getByRole("option", { name: /^2호차/ }).click();
  await page.screenshot({ path: path.join(OUT, "02-operator-pick-and-send.png"), fullPage: true });
  await page.getByRole("region", { name: "고른 사람 옮기기" }).getByRole("button", { name: "보내기" }).click();
  await page.getByText(/2호차에 태웠어요/).waitFor();
  note(`02 send: ${await page.locator(".event-groups__notice").textContent()}`);
  await page.screenshot({ path: path.join(OUT, "03-operator-sent-over-capacity.png"), fullPage: true });

  await page.getByRole("button", { name: "참가자에게 공개" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.screenshot({ path: path.join(OUT, "04-operator-publish-dialog.png") });
  await dialog.getByRole("button", { name: "공개", exact: true }).click();
  await page.getByText(/참가자에게 차량을 공개했어요/).waitFor();
  note(`04 publish: ${await page.locator(".event-groups__notice").textContent()}`);
  await page.screenshot({ path: path.join(OUT, "05-operator-published.png"), fullPage: true });

  await page.goto(`${WEB}/events/${seed.eventId}/participants`);
  await page.getByRole("columnheader", { name: /차량/ }).first().waitFor({ timeout: 15000 });
  await page.screenshot({ path: path.join(OUT, "06-operator-table-ride-column.png") });
  note("06 table: 차량 column shown");

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "ko-KR", isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: "SCENE_PSESSION", value: seed.participantCookie, url: WEB }]);
  const p = await phone.newPage();
  p.on("console", (m) => m.type() === "error" && note(`participant console error: ${m.text()}`));
  await p.goto(`${WEB}/participate/${seed.eventId}`);
  await p.getByRole("region", { name: "내 차량" }).getByText("교회 앞 주차장").waitFor({ timeout: 15000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(OUT, "07-participant-home-ride-card.png"), fullPage: true });
  note(`07 participant: ${(await p.getByRole("region", { name: "내 차량" }).innerText()).replace(/\n/g, " / ")}`);
  note(`07 scrollWidth: ${await p.evaluate(() => document.documentElement.scrollWidth)}`);
  await p.goto(`${WEB}/participate/${seed.eventId}/inbox`);
  await p.getByText("차량이 정해졌어요").waitFor({ timeout: 15000 });
  await p.screenshot({ path: path.join(OUT, "08-participant-inbox.png") });
  note("08 inbox: 차량이 정해졌어요");

  fs.writeFileSync(path.join(OUT, "click-log.txt"), log.join("\n") + "\n");
  await browser.close();
})().catch((error) => {
  console.error(error);
  fs.writeFileSync(path.join(OUT, "click-log.txt"), log.join("\n") + "\nFAILED: " + error.message + "\n");
  process.exit(1);
});
