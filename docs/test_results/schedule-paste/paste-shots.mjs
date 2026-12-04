// 일정표 붙여넣기 (DEC-104, #624) against Vite with VITE_API_MOCK=1. The mock reads lines with a small
// rule reader; it calls no AI. Setup goes through `window.sceneMock`, moves are in-app (a reload clears
// the mock). Usage: NODE_PATH=<playwright> node paste-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2027-02-10T01:00:00Z");
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

export const PASTED = `2027 겨울 수련회 일정표
1일차 (2/26 금)
14:00~15:00 등록 및 개회예배 (본당)
15:30~17:30 레크리에이션 (체육관)
18:00 저녁 (식당)
19:30~21:30 저녁 집회 (본당)
22:00~23:00 조 모임 (숙소)
2일차 (2/27 토)
오전 7시반 기상
8:00 아침 (식당)
9:30~12:00 오전 특강 / 소강당
12:00 점심 (식당)
14:00~17:00 자유 시간
18:00 저녁 (식당)
19:30~21:30 찬양 집회 (본당)
22:30~21:00 조별 나눔 (숙소)
3일차 (2/28 일)
8:00 아침 (식당)
10:00~11:30 파송 예배 (본당)
4일차
13:00 해산
문의: 총무 010-1234-5678`;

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
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { schedule, operator } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-02-26", "2027-02-28");
      // What the form setup puts in by itself (DEC-090): 식사·집회 at the default times.
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      add({ day: 1, startTime: "18:00", title: "저녁", category: "MEAL", slotId: "opt_d1_dinner" });
      add({ day: 1, startTime: "19:30", title: "집회", category: "WORSHIP", slotId: "opt_d1_worship" });
      add({ day: 2, startTime: "08:00", title: "아침", category: "MEAL", slotId: "opt_d2_breakfast" });
      add({ day: 2, startTime: "12:00", title: "점심", category: "MEAL", slotId: "opt_d2_lunch" });
      add({ day: 2, startTime: "18:00", title: "저녁", category: "MEAL", slotId: "opt_d2_dinner" });
      add({ day: 2, startTime: "19:30", title: "집회", category: "WORSHIP", slotId: "opt_d2_worship" });
      add({ day: 3, startTime: "08:00", title: "아침", category: "MEAL", slotId: "opt_d3_breakfast" });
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
const board = (page) =>
  page.evaluate(async (EVENT) => {
    const b = await (await fetch(`/api/v1/operator/events/${EVENT}/schedule`)).json();
    return { items: b.items.length, published: b.publication.lastPublishedAt };
  }, EVENT);

for (const size of ["390", "1440"]) {
  {
    const { ctx, page } = await open(size);
    await go(page, `/events/${EVENT}/schedule`);
    await enterIfAsked(page, page.getByRole("heading", { name: "일정표" }));
    await page.getByRole("link", { name: "붙여넣기" }).waitFor();
    await page.waitForTimeout(400);
    mark(`[${size}] 일정표: "붙여넣기" 버튼 있음, 작업본 ${JSON.stringify(await board(page))}`);
    await page.screenshot({ path: `${outDir}/${size}-01-board.png` });

    await page.getByRole("link", { name: "붙여넣기" }).click();
    const text = page.getByLabel("한글·엑셀·카톡에서 복사한 일정표");
    await text.fill(PASTED);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${outDir}/${size}-02-pasted.png` });

    await page.getByRole("button", { name: "표로 만들기" }).click();
    const rows = page.getByRole("list", { name: "붙여 넣은 일정" });
    await rows.waitFor();
    await page.waitForTimeout(400);
    const notes = await rows.locator(".schedule-paste__note").allInnerTexts();
    mark(`[${size}] 표 ${await rows.getByRole("listitem").count()}줄, 표시:\n  ${notes.join("\n  ")}`);
    mark(`[${size}] 버튼: ${await page.getByRole("button", { name: /작업본에 추가/ }).innerText()}, 가로 넘침 ${await overflow(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-03-table.png`, fullPage: true });

    // 기간 밖 줄(4일차 해산)을 3일차로 고친다.
    const last = rows.getByRole("listitem").last();
    await last.getByRole("combobox", { name: /일차/ }).click();
    await page.getByRole("option", { name: /^3일차/ }).click();
    await page.waitForTimeout(300);
    mark(`[${size}] 해산을 3일차로 고친 뒤 버튼: ${await page.getByRole("button", { name: /작업본에 추가/ }).innerText()}`);
    await last.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${outDir}/${size}-04-fixed.png` });

    await page.getByRole("button", { name: /작업본에 추가/ }).click();
    await page.getByText(/작업본에 더했어요/).waitFor();
    await page.waitForTimeout(500);
    mark(`[${size}] 추가 뒤 안내: "${await page.getByText(/작업본에 더했어요/).innerText()}", 작업본 ${JSON.stringify(await board(page))}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${outDir}/${size}-05-added.png` });
    await ctx.close();
  }
  {
    const { ctx, page } = await open(size);
    await go(page, `/events/${EVENT}/schedule/paste`);
    await enterIfAsked(page, page.getByLabel("한글·엑셀·카톡에서 복사한 일정표"));
    const failing = "1일차\n14:00 개회예배 (실패 확인용)";
    await page.getByLabel("한글·엑셀·카톡에서 복사한 일정표").fill(failing);
    await page.getByRole("button", { name: "표로 만들기" }).click();
    await page.getByRole("alert").waitFor();
    mark(`[${size}] 실패 줄: "${await page.getByRole("alert").innerText()}", 글 그대로: ${(await page.getByLabel("한글·엑셀·카톡에서 복사한 일정표").inputValue()) === failing}`);
    await page.screenshot({ path: `${outDir}/${size}-06-failed.png` });
    await ctx.close();
  }
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
