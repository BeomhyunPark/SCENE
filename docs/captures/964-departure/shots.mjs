// 떠남 확인 캡처 (#964). 실제 로컬 서버(local 프로필) + Vite 프록시. 시드는 같은 폴더의 설명대로 실제 API로 넣었다.
// 사용: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();

async function context(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message));
  return { ctx, page };
}

async function operator(width, height) {
  const { ctx, page } = await context(width, height);
  await page.goto(`${APP}/login`);
  await page.evaluate(async (OWNER) => {
    await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId: OWNER }),
    });
  }, OWNER);
  await page.goto(`${APP}/events/${EVENT}/field`);
  await page.getByRole("list", { name: "체크인 명단" }).waitFor();
  await page.waitForTimeout(800);
  return { ctx, page };
}

async function departure(page) {
  await page.getByRole("group", { name: "체크" }).getByRole("button", { name: "떠남" }).click();
  await page.getByRole("button", { name: /^떠날 예정 \d+명$/ }).waitFor();
  await page.waitForTimeout(800);
}

for (const [name, width, height] of [
  ["1-operator-departure-1440", 1440, 1000],
  ["3-operator-departure-390", 390, 844],
]) {
  const { ctx, page } = await operator(width, height);
  await departure(page);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true });
  if (width === 390) {
    await page.getByRole("button", { name: /^떠날 예정 \d+명$/ }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${outDir}/4-operator-due-filter-390.png`, fullPage: true });
  } else {
    await page.getByRole("group", { name: "체크" }).getByRole("button", { name: "도착" }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${outDir}/2-operator-arrival-1440.png`, fullPage: true });
  }
  await ctx.close();
}

// 조장 김하늘 (seed phone 010-5555-1001, pin 730914).
{
  const { ctx, page } = await context(390, 844);
  await page.goto(`${APP}/login`);
  await page.evaluate(async (EVENT) => {
    await fetch(`/api/v1/public/events/${EVENT}/participant-sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ name: "김하늘", phone: "010-5555-1001", pin: "730914" }),
    });
  }, EVENT);
  await page.goto(`${APP}/participate/${EVENT}/group`);
  await page.getByRole("list", { name: "우리 조 조원" }).waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/5-leader-group-390.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
