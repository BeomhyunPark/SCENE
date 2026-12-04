// 회고 "초안 받기" (DEC-101, #617) against Vite with VITE_API_MOCK=1. The mock returns a fixed draft; it
// calls no AI. Setup goes through `window.sceneMock`, moves are in-app (a reload clears the mock).
// Usage: NODE_PATH=<playwright> node retro-draft-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2027-01-25T11:00:00Z");
const LABEL = "이 행사를 마치고 남길 내용을 적어 주세요.";
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

const browser = await chromium.launch();
const sizes = {
  "390": { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  "1440": { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 },
};

async function open(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.operator);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      window.sceneMock.operator.setLifecycle(EVENT, "ENDED", 4);
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER },
  );
  return { ctx, page };
}

async function go(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function enterIfAsked(page, ready) {
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([ready.waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await ready.waitFor({ timeout: 10000 });
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const storedVersion = (page) =>
  page.evaluate(async (EVENT) => (await (await fetch(`/api/v1/operator/events/${EVENT}/retrospective`)).json()).version, EVENT);

for (const size of ["390", "1440"]) {
  const { ctx, page } = await open(size);
  await go(page, `/events/${EVENT}/retrospective`);
  const box = page.getByLabel(LABEL);
  await enterIfAsked(page, box);
  await page.getByRole("button", { name: "초안 받기" }).waitFor();
  await page.waitForTimeout(300);
  mark(`[${size}] 끝난 행사 회고: 빈 칸, "초안 받기" 하나, 가로 넘침 ${await overflow(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-01-empty.png` });

  await page.getByRole("button", { name: "초안 받기" }).click();
  await page.getByText("초안을 채웠어요.", { exact: false }).waitFor();
  await page.waitForTimeout(300);
  mark(`[${size}] 초안 받기 뒤 칸:\n${await box.inputValue()}`);
  mark(`[${size}] 이때 저장된 버전 ${await storedVersion(page)} (저장 없음), 가로 넘침 ${await overflow(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-02-filled.png`, fullPage: true });

  await box.fill((await box.inputValue()) + "\n- 다음 수련회 장소 답사는 11월 안에 마쳐요.");
  await page.getByRole("button", { name: "저장" }).click();
  await page.getByText("저장했어요.").waitFor();
  mark(`[${size}] 고쳐서 저장 뒤 버전 ${await storedVersion(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-03-saved.png`, fullPage: true });

  await page.getByRole("button", { name: "초안 받기" }).click();
  await page.getByRole("dialog").waitFor();
  mark(`[${size}] 글이 있을 때 확인: "${(await page.getByRole("dialog").innerText()).replace(/\n+/g, " / ")}"`);
  await page.screenshot({ path: `${outDir}/${size}-04-confirm.png` });

  const saved = await box.inputValue();
  await page.getByRole("button", { name: "바꾸기" }).click();
  await page.getByRole("button", { name: "되돌리기" }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${size}-05-replaced.png` });
  await page.getByRole("button", { name: "되돌리기" }).click();
  mark(`[${size}] 되돌리기 뒤 저장한 글과 같음: ${(await box.inputValue()) === saved}, 버전 ${await storedVersion(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-06-undone.png` });
  await ctx.close();
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
