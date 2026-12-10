// 시트 AI 채팅 (#856) against Vite with VITE_API_MOCK=1. The mock calls no AI: it reads the ask for a few
// words and writes a proposal from the sheet shape it was sent. Setup goes through `window.sceneMock`;
// moves are in-app. Usage: NODE_PATH=<playwright> node chat-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/`);
await page.waitForFunction(() => window.sceneMock?.demo && navigator.serviceWorker?.controller, null, { timeout: 60000 });
await page.evaluate(async ({ EVENT, OWNER }) => {
  window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
  window.sceneMock.demo.seedDemoRoster(40, EVENT);
  await fetch("/api/v1/operator/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
    body: JSON.stringify({ userId: OWNER }),
  });
}, { EVENT, OWNER });
await page.waitForTimeout(2000);
await page.evaluate((to) => { window.history.pushState({}, "", to); window.dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/participants`);

await page.getByRole("grid", { name: "신청자 명단" }).waitFor({ timeout: 60000 });
mark("1. 참가현황 스프레드시트 보기 열림");

const button = page.getByRole("button", { name: "AI에게 부탁하기" });
await button.click();
const panel = page.getByRole("complementary", { name: "AI에게 부탁하기" });
await panel.waitFor();
await page.screenshot({ path: `${outDir}/1440-01-panel.png` });
mark("2. 'AI에게 부탁하기' 클릭 → 오른쪽 패널, 보내는 내용 한 줄 안내, 아래 이번 달 크레딧 한 줄");

const input = panel.getByRole("textbox", { name: "부탁할 내용" });
await input.fill("도착 예정 중 셔틀 타는 사람 수");
await input.press("Enter");
await panel.getByRole("table", { name: "미리보기" }).waitFor();
await page.screenshot({ path: `${outDir}/1440-02-shuttle.png` });
mark(`3. 셔틀 부탁 → 미리보기: ${(await panel.getByRole("table", { name: "미리보기" }).innerText()).replace(/\s+/g, " ")}`);

await input.fill("또래별 인원 표");
await input.press("Enter");
await panel.getByRole("table", { name: "미리보기" }).nth(1).waitFor();
await page.screenshot({ path: `${outDir}/1440-03-cohort.png` });
mark("4. 또래별 인원 표 → 미리보기 표(또래, 인원, 합계)");

await panel.getByRole("button", { name: "적용" }).last().click();
await panel.getByText("시트에 넣었어요.").waitFor();
await page.waitForTimeout(400);
const sheet = page.locator(".roster__sheet");
await sheet.evaluate((el) => { el.scrollTop = el.scrollHeight; });
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/1440-04-applied.png` });
mark("5. 적용 → 시트 맨 아래 운영자 행에 표가 들어감");

await sheet.evaluate((el) => { el.scrollTop = 0; });
await input.fill("차량 배정표 탭 만들어줘");
await input.press("Enter");
await panel.getByText("새 탭 · 차량 배정표").waitFor();
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/1440-05-tab-proposal.png` });
mark("6. '차량 배정표 탭 만들어줘' → 새 탭 이름과 표(참가자!S:S 참조) 미리보기, 탭은 아직 없음");

await panel.getByRole("button", { name: "적용" }).last().click();
await page.getByRole("grid", { name: "차량 배정표" }).waitFor();
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/1440-06-tab-applied.png` });
mark("7. 적용 → 아래 탭 줄에 '차량 배정표' 탭이 생기고 열림, 수식 값이 실제 명단으로 계산됨");

await input.fill("실패하는 부탁");
await input.press("Enter");
await panel.getByRole("alert").waitFor();
await page.screenshot({ path: `${outDir}/1440-07-failed.png` });
mark("8. 모델 실패 → 경고 상자, 시트는 그대로. 아래 '이번 달 AI 크레딧 N 남음' 한 줄은 항상 보임");

writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
