// Usage: node click-none.cjs (after `python3 -I setup.py --no-rides`). The "차량 없음" event (DEC-113 §15):
// no vehicle anywhere on the participant home, 내 정보 and 알림함 (390), and no 차량 column on 참가 현황 (1440).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const seed = JSON.parse(fs.readFileSync(path.join(OUT, "seed-none.json"), "utf8"));
const WEB = "http://localhost:5173";
const log = [];
const note = (line) => {
  log.push(line);
  console.log(line);
};

(async () => {
  const res = await fetch("http://localhost:8080/api/v1/operator/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf", Cookie: "XSRF-TOKEN=dev-csrf" },
    body: JSON.stringify({ userId: "00000000-0000-4000-8000-000000000001" }),
  });
  const sid = /SCENE_SESSION=([^;]+)/.exec(res.headers.get("set-cookie"))[1];
  const browser = await chromium.launch();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "ko-KR", isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: "SCENE_PSESSION", value: seed.participantCookie, url: WEB }]);
  const p = await phone.newPage();
  const shots = [
    ["", "09-none-participant-home.png", "도착 QR"],
    ["/me", "10-none-participant-me.png", "내 정보"],
    ["/inbox", "11-none-participant-inbox.png", "알림"],
  ];
  for (const [suffix, file, wait] of shots) {
    await p.goto(`${WEB}/participate/${seed.eventId}${suffix}`);
    await p.getByText(wait).first().waitFor({ timeout: 15000 });
    await p.waitForTimeout(2000);
    await p.screenshot({ path: path.join(OUT, file), fullPage: true });
    const text = await p.locator("body").innerText();
    note(`${file}: 차량 글자 ${/차량/.test(text) ? "있음" : "없음"}`);
  }

  const op = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR" });
  await op.addCookies([
    { name: "SCENE_SESSION", value: sid, url: WEB },
    { name: "XSRF-TOKEN", value: "dev-csrf", url: WEB },
  ]);
  const page = await op.newPage();
  await page.goto(`${WEB}/events/${seed.eventId}/participants`);
  await page.getByRole("columnheader").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "12-none-operator-table.png") });
  const headers = (await page.getByRole("columnheader").allInnerTexts()).join(" | ");
  note(`12-none-operator-table.png: 차량 열 ${/차량/.test(headers) ? "있음" : "없음"}`);
  await page.goto(`${WEB}/events/${seed.eventId}`);
  await page.waitForTimeout(2500);
  const home = await page.locator("main").innerText();
  note(`행사 홈 본문: 차량 글자 ${/차량/.test(home) ? "있음" : "없음"}`);

  fs.writeFileSync(path.join(OUT, "click-none-log.txt"), log.join("\n") + "\n");
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
