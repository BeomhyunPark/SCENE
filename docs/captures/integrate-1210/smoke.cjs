const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const OUT = "/home/user/SCENE/docs/captures/integrate-1210";
const WEB = "http://localhost:4173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const E = process.argv[2];
const log = [];
const note = (l) => { log.push(l); console.log(l); };
const sql = (q) => execSync(`docker exec scene-local-postgres-1 psql -U scene -d scene -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();

async function cookie() {
  const res = await fetch("http://localhost:8080/api/v1/operator/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf", Cookie: "XSRF-TOKEN=dev-csrf" },
    body: JSON.stringify({ userId: OWNER }),
  });
  return /SCENE_SESSION=([^;]+)/.exec(res.headers.get("set-cookie") || "")[1];
}
async function step(name, fn) {
  try { await fn(); note(`OK   ${name}`); } catch (e) { note(`FAIL ${name}: ${String(e.message).split("\n")[0]}`); }
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "SCENE_SESSION", value: await cookie(), url: WEB }, { name: "XSRF-TOKEN", value: "dev-csrf", url: WEB }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} :: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()} :: pageerror ${e.message}`));
  page.on("response", (r) => r.url().includes("/api/") && r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
  const shot = (f) => page.screenshot({ path: path.join(OUT, f), fullPage: true });

  await step("현장 운영(도착) 열기 + 체크인", async () => {
    await page.goto(`${WEB}/events/${E}/field`);
    await page.getByRole("button", { name: "떠남", exact: true }).first().waitFor();
    const btn = page.getByRole("button", { name: /^(체크인|도착)$/ }).first();
    if (await btn.count()) { await btn.click(); await page.waitForTimeout(1200); }
    await shot("01-field-arrival-1440.png");
  });
  await step("현장 운영 떠남 모드 + 떠남 기록", async () => {
    await page.locator('[aria-pressed]').filter({ hasText: /^떠남$/ }).first().click();
    await page.waitForTimeout(800);
    if (!(await page.getByRole("button", { name: "떠남 1" }).count())) {
      await page.locator("button.scene-button--primary", { hasText: /^떠남$/ }).click();
    }
    await page.getByRole("button", { name: "떠남 1" }).first().waitFor();
    await page.waitForTimeout(500);
    await shot("02-field-departure-1440.png");
  });
  await step("인쇄본(조별) 열기", async () => {
    await page.goto(`${WEB}/events/${E}/print`);
    await page.waitForLoadState("networkidle");
    await shot("03-print-1440.png");
  });
  await step("차량 배정판 열기", async () => {
    await page.goto(`${WEB}/events/${E}/rides`);
    await page.waitForLoadState("networkidle");
    await shot("04-rides-1440.png");
  });
  await step("새 행사 만들기에서 지난 행사 고르기", async () => {
    await page.goto(`${WEB}/events/new`);
    await page.getByText("지난 행사에서 가져오기 (선택)").waitFor();
    await page.getByRole("combobox", { name: "지난 행사에서 가져오기 (선택)" }).click();
    await page.getByRole("option", { name: /E2E 수련회/ }).first().click();
    await page.waitForTimeout(500);
    await shot("05-event-copy-1440.png");
  });

  // 행사를 끝낸다(로컬 시험 데이터). 설문·차량 배정은 SQL로 붙여 삭제 대상까지 실제로 확인한다.
  sql(`UPDATE events SET lifecycle_status='ENDED', lifecycle_version=lifecycle_version+1 WHERE id='${E}'`);
  await step("설문 열기(행사 종료 뒤)", async () => {
    await page.goto(`${WEB}/events/${E}/survey`);
    await page.waitForLoadState("networkidle");
    const open = page.getByRole("button", { name: /설문 열기|^열기$/ }).first();
    if (await open.count()) {
      await open.click();
      const dlg = page.getByRole("dialog");
      if (await dlg.count()) await dlg.getByRole("button", { name: /열기/ }).last().click();
      await page.waitForTimeout(1200);
    }
    await shot("06-survey-1440.png");
  });
  const pid = sql(`SELECT id FROM participants WHERE event_id='${E}' LIMIT 1`);
  const space = sql(`SELECT space_id FROM events WHERE id='${E}'`);
  sql(`INSERT INTO event_survey_responses (id, space_id, event_id, participant_id, answers, submitted_at, updated_at) SELECT gen_random_uuid(), '${space}', '${E}', '${pid}', '[]'::jsonb, now(), now() WHERE EXISTS (SELECT 1 FROM event_surveys WHERE event_id='${E}') ON CONFLICT DO NOTHING`);
  sql(`INSERT INTO ride_boards (space_id, event_id, version, updated_at) VALUES ('${space}','${E}',1,now()) ON CONFLICT DO NOTHING`);
  const RIDE = require("crypto").randomUUID();
  sql(`INSERT INTO rides (id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at) VALUES ('${RIDE}','${space}','${E}','1호차',0,0,'${OWNER}',now(),now()) ON CONFLICT DO NOTHING`);
  sql(`INSERT INTO ride_assignments (space_id, event_id, participant_id, ride_id, updated_by, updated_at) VALUES ('${space}','${E}','${pid}','${RIDE}','${OWNER}',now()) ON CONFLICT DO NOTHING`);
  const tables = ["participants","event_survey_responses","departures","departure_logs","ride_assignments","checkins","event_surveys","rides"];
  const count = () => tables.map((t) => `${t}=${sql(`SELECT count(*) FROM ${t} WHERE event_id='${E}'`)}`).join(" ");
  note(`before: ${count()}`);

  await step("행사 설정 → 개인정보 삭제 실행", async () => {
    await page.goto(`${WEB}/events/${E}/settings`);
    await page.getByRole("button", { name: /개인정보 삭제/ }).first().click();
    await page.locator("#privacy-cleanup-name").waitFor();
    const name = sql(`SELECT name FROM events WHERE id='${E}'`);
    await page.locator("#privacy-cleanup-name").fill(name);
    await shot("07-privacy-confirm-1440.png");
    await page.getByRole("button", { name: "개인정보 삭제", exact: true }).click();
    await page.waitForURL(/\/settings$/);
    await page.waitForLoadState("networkidle");
    await shot("08-privacy-done-1440.png");
  });
  note(`after:  ${count()}`);

  // 참가자 390: 설문이 열린 행사의 홈은 위에서 지웠으므로 생략. 인쇄 미리보기 대신 390 조별 인쇄본만.
  await page.setViewportSize({ width: 390, height: 844 });
  await step("390 인쇄본·차량", async () => {
    await page.goto(`${WEB}/events/${E}/rides`); await page.waitForLoadState("networkidle"); await shot("09-rides-390.png");
  });
  note(`console/page/5xx errors: ${errors.length}`);
  errors.forEach((e) => note(`  ${e}`));
  require("fs").writeFileSync(path.join(OUT, "smoke-log.txt"), log.join("\n") + "\n");
  await browser.close();
})();
