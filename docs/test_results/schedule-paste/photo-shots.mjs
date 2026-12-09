// 일정표 붙여넣기 사진 (#884, DEC-104 Follow-up 2026-12-09) against Vite with VITE_API_MOCK=1. The mock
// reads no photo: photo N stands for day N of a fixed timetable. What this checks is the screen, in the
// real browser: choosing photos, the on-device text reader (served by Vite from /ocr) painting the phone
// number black, the large view where a box is added by dragging, the 1,568px JPEG that is sent (saved as
// sent-photo-1.jpg), removing a photo, and the table that comes back. Usage: NODE_PATH=<playwright> node photo-shots.mjs <appUrl> <outDir>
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

const browser = await chromium.launch();

// Sample "photos": a printed day sheet rendered at 3x, about 2,400px wide like a phone photo.
const DAYS = [
  ["1일차 2/26 (금)", ["14:00~15:00 개회예배 · 본당", "15:30~17:30 레크리에이션 · 체육관", "18:00 저녁 · 식당", "19:30~21:30 저녁 집회 · 본당"]],
  ["2일차 2/27 (토)", ["8:00 아침 · 식당", "9:30~12:00 오전 특강 · 소강당", "14:00~17:00 자유 시간", "22:00~23:00 조 모임 · 숙소"]],
  ["3일차 2/28 (일)", ["8:00 아침 · 식당", "10:00~11:30 파송 예배 · 본당", "13:00 해산"]],
];
const photos = [];
{
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 3 });
  for (const [index, [title, lines]] of DAYS.entries()) {
    await page.setContent(`<body style="margin:0;background:#e9e4d8;font-family:sans-serif">
      <div style="margin:40px;padding:36px;background:#fffdf6;box-shadow:0 2px 8px #0003;transform:rotate(-1.2deg)">
        <h1 style="margin:0 0 20px;font-size:34px">2027 겨울 수련회 · ${title}</h1>
        ${lines.map((l) => `<p style="margin:10px 0;font-size:26px">${l}</p>`).join("")}
        <p style="margin-top:24px;font-size:18px;color:#666">문의: 총무 010-1234-5678</p>
      </div></body>`);
    const path = `${outDir}/sample-photo-${index + 1}.png`;
    await page.screenshot({ path });
    photos.push(path);
  }
  await page.close();
}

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
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      add({ day: 1, startTime: "18:00", title: "저녁", category: "MEAL", slotId: "opt_d1_dinner" });
      add({ day: 1, startTime: "19:30", title: "집회", category: "WORSHIP", slotId: "opt_d1_worship" });
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: OWNER }),
      });
    },
    { EVENT, OWNER },
  );
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/events/${EVENT}/schedule/paste`);
  const ready = page.getByRole("button", { name: "사진 고르기" });
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([ready.waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: "Local owner" }).click();
    await enter.click();
  }
  await ready.waitFor({ timeout: 10000 });
  return { ctx, page };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

for (const size of ["390", "1440"]) {
  const { ctx, page } = await open(size);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${size}-07-photo-empty.png` });

  // The button opens the hidden input; Playwright answers the file chooser.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "사진 고르기" }).click()]);
  mark(`[${size}] 파일 선택: 여러 장 ${chooser.isMultiple()}`);
  const started = Date.now();
  await chooser.setFiles(photos);
  const thumbs = page.getByRole("list", { name: "고른 사진" });
  await thumbs.getByRole("img").nth(2).waitFor({ timeout: 120000 });
  mark(`[${size}] 사진 3장 줄이기+글자 읽기+가리기: ${((Date.now() - started) / 1000).toFixed(1)}초(처음 불러오기 포함, 이 컨테이너 CPU·로컬망)`);
  await page.waitForTimeout(300);
  mark(`[${size}] 썸네일 ${await thumbs.getByRole("img").count()}장, 가로 넘침 ${await overflow(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-08-photos.png` });

  // Large view: the reader's box over the phone number; drag one more box over the title.
  await page.getByRole("button", { name: "사진 1 크게 보기" }).click();
  const dialog = page.getByRole("dialog", { name: "사진 1" });
  const canvas = dialog.getByRole("img");
  mark(`[${size}] 크게 보기: ${await canvas.getAttribute("aria-label")}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${size}-10-mask-auto.png` });
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.19, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  mark(`[${size}] 끌어서 한 칸 더: ${await canvas.getAttribute("aria-label")}`);
  await page.screenshot({ path: `${outDir}/${size}-11-mask-drawn.png` });
  // A tap on the new box takes it away again, then 완료.
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.15);
  await page.waitForTimeout(200);
  mark(`[${size}] 상자를 눌러 지움: ${await canvas.getAttribute("aria-label")}`);
  await dialog.getByRole("button", { name: "완료" }).click();

  await page.getByRole("button", { name: "사진 3 빼기" }).click();
  mark(`[${size}] "사진 3 빼기" 뒤 썸네일 ${await thumbs.getByRole("img").count()}장`);

  const request = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/schedule-paste"));
  await page.getByRole("button", { name: "표로 만들기" }).click();
  const body = JSON.parse((await request).postData());
  const sizesSent = await page.evaluate(
    (images) =>
      Promise.all(
        images.map(
          (image) =>
            new Promise((resolve) => {
              const img = new Image();
              img.onload = () => resolve(`${image.mediaType} ${img.naturalWidth}x${img.naturalHeight} ${Math.round((image.data.length * 3) / 4 / 1024)}KB`);
              img.src = `data:${image.mediaType};base64,${image.data}`;
            }),
        ),
      ),
    body.images,
  );
  mark(`[${size}] 보낸 것: text ${JSON.stringify(body.text)}, 사진 ${sizesSent.join(", ")} (원본 2400x1800 PNG)`);
  if (size === "390") writeFileSync(`${outDir}/sent-photo-1.jpg`, Buffer.from(body.images[0].data, "base64"));

  const rows = page.getByRole("list", { name: "붙여 넣은 일정" });
  await rows.waitFor();
  await page.waitForTimeout(400);
  const notes = await rows.locator(".schedule-paste__note").allInnerTexts();
  mark(`[${size}] 표 ${await rows.getByRole("listitem").count()}줄, 표시: ${notes.join(" / ")}`);
  mark(`[${size}] 버튼: ${await page.getByRole("button", { name: /작업본에 추가/ }).innerText()}, 가로 넘침 ${await overflow(page)}`);
  await page.screenshot({ path: `${outDir}/${size}-09-photo-table.png`, fullPage: true });

  // Back to the form: the photos are still there.
  await page.getByRole("button", { name: "글 고치기" }).click();
  await thumbs.waitFor();
  mark(`[${size}] "글 고치기" 뒤 사진 ${await thumbs.getByRole("img").count()}장 그대로`);
  await ctx.close();
}
writeFileSync(`${outDir}/photo-click-log.txt`, log.join("\n") + "\n");
await browser.close();
