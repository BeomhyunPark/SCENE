// #1126: real clicks against the local server (local profile) and Vite dev server.
const { chromium } = require("playwright");
const { execSync } = require("node:child_process");
const W = "http://localhost:5173";
const SPACE = "00000000-0000-4000-8000-000000000010";
const STAFF = "00000000-0000-4000-8000-000000000003";
const OUT = __dirname;
const sql = (q) =>
  execSync(`psql -h localhost -U scene -d scene -tA -c "${q}"`, { env: { ...process.env, PGPASSWORD: "scene" } })
    .toString()
    .trim();

(async () => {
  const browser = await chromium.launch();
  const log = [];
  for (const [tag, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]]) {
    sql(`UPDATE members SET status = 'ACTIVE' WHERE space_id = '${SPACE}' AND user_id = '${STAFF}'`);
    sql(`INSERT INTO event_users (space_id, event_id, user_id, role) VALUES ('${SPACE}', '00000000-0000-4000-8000-000000000021', '${STAFF}', 'STAFF') ON CONFLICT DO NOTHING`);
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: "XSRF-TOKEN", value: "t", url: W }]);
    const r = await ctx.request.post(`${W}/api/v1/operator/auth/login`, { headers: { "X-XSRF-TOKEN": "t" }, data: { userId: STAFF } });
    log.push(`[${tag}] login ${r.status()}`);
    const refused = await ctx.request.post(`${W}/api/v1/operator/spaces/${SPACE}/me/leave`, {
      headers: { "X-XSRF-TOKEN": "t" },
      data: { keepEventIds: [] },
    });
    log.push(`[${tag}] leave dropping every event -> ${refused.status()} ${(await refused.json()).code}`);
    const page = await ctx.newPage();
    await page.goto(`${W}/organization`);
    await page.getByRole("button", { name: "조직에서 나가기" }).click();
    await page.getByRole("button", { name: "계속" }).click();
    await page.getByRole("heading", { name: "어떤 행사를 계속 볼까요?" }).waitFor();
    await page.getByText("맡은 업무 2건이 있어 계속 봐야 해요.").waitFor();
    const drops = page.getByRole("radio", { name: "그만 보기" });
    log.push(`[${tag}] rows: ${await drops.count()}`);
    for (let i = 0; i < (await drops.count()); i += 1) log.push(`[${tag}] 그만 보기 ${i} disabled: ${await drops.nth(i).isDisabled()}`);
    await page.screenshot({ path: `${OUT}/${tag}-1-choose.png`, fullPage: true });
    await page.getByRole("button", { name: "행사 1개는 남기고 나가기" }).click();
    await page.getByRole("heading", { name: "나갔어요" }).waitFor();
    await page.screenshot({ path: `${OUT}/${tag}-2-left.png`, fullPage: true });
    log.push(`[${tag}] member ${sql(`SELECT status FROM members WHERE space_id='${SPACE}' AND user_id='${STAFF}'`)}`);
    log.push(`[${tag}] events still operated: ${sql(`SELECT string_agg(e.name, ', ') FROM event_users u JOIN events e ON e.id = u.event_id WHERE u.user_id='${STAFF}'`)}`);
    log.push(`[${tag}] open tasks still assigned: ${sql(`SELECT count(*) FROM task_assignees WHERE user_id='${STAFF}'`)}`);
    await ctx.close();
  }
  await browser.close();
  console.log(log.join("\n"));
})();
