// C8 (#551) against Vite with VITE_API_MOCK=1. Mock stores live in the page: the event, items and a
// participant are seeded through `window.sceneMock` and the app moves with in-app navigation (a full
// reload would clear the mock and the login). Clock: 12:40 on day 1 in Seoul, before 본당 세팅.
// Usage: NODE_PATH=<playwright> node c8-shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000003";
const NOW = new Date("2027-01-22T03:40:00Z");
const log = [];
const mark = (line) => { log.push(line); console.log(line); };

const browser = await chromium.launch();
const sizes = {
  "390": { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  "1440": { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 },
};

async function open(size, operatorId) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.schedule);
  await page.evaluate(
    async ({ EVENT, OWNER, operatorId }) => {
      const { schedule, operator, forms, participants } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
      const add = (item) => schedule.seedScheduleItem(EVENT, item);
      add({ day: 1, startTime: "13:00", endTime: "14:00", title: "본당 세팅", place: "본당", category: "OTHER", audience: "STAFF", description: "담당 김하늘 · 준비물 앰프, 멀티탭, 이름표" });
      add({ day: 1, startTime: "14:00", endTime: "15:00", title: "여는 예배", place: "본당", category: "WORSHIP" });
      add({ day: 1, startTime: "15:30", endTime: "17:30", title: "조별 나눔", place: "각 조 모임 장소", category: "GROUP" });
      add({ day: 1, startTime: "18:00", endTime: "19:00", title: "저녁", place: "식당", category: "MEAL" });
      add({ day: 1, startTime: "19:30", endTime: "21:30", title: "저녁 집회", place: "본당", category: "WORSHIP" });
      add({ day: 1, startTime: "22:00", endTime: "22:30", title: "운영진 모임", place: "본부", category: "OTHER", audience: "STAFF", description: "담당 박서준 · 내일 아침 세팅 확인" });
      add({ day: 2, startTime: "07:30", endTime: "08:30", title: "아침", place: "식당", category: "MEAL" });
      add({ day: 2, startTime: "09:00", endTime: "10:30", title: "말씀과 묵상", place: "본당", category: "WORSHIP" });
      add({ day: 3, startTime: "09:00", endTime: "10:30", title: "마무리 예배", place: "본당", category: "WORSHIP" });
      schedule.publishAsOtherOperator(EVENT);
      // A participant (the mock signs in the last applicant).
      const form = forms.createForm(EVENT, OWNER, {});
      forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: "김가람" }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: "010-2222-3300" }] : [],
      );
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
      await fetch("/api/v1/operator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
        body: JSON.stringify({ userId: operatorId }),
      });
    },
    { EVENT, OWNER, operatorId },
  );
  return { ctx, page };
}

async function go(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function board(page, user) {
  await go(page, `/events/${EVENT}/schedule`);
  // The dev login panel (DevLoginPanel) signs in the chosen seed operator and returns to the schedule.
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([page.getByRole("heading", { name: "일정표" }).waitFor(), enter.waitFor()]);
  if (await enter.count()) {
    await page.getByLabel("시드 사용자").click();
    await page.getByRole("option", { name: user }).click();
    await enter.click();
  }
  await page.getByRole("heading", { name: "일정표" }).waitFor({ timeout: 10000 });
  await page.getByText("저녁 집회").first().waitFor();
  await page.waitForTimeout(600);
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

for (const size of ["1440", "390"]) {
  // 1. Owner: the timetable marks the staff item on its time line; the editor shows the hint.
  {
    const { ctx, page } = await open(size, OWNER);
    await board(page, "Local owner");
    const row = page.getByRole("link", { name: "13:00 본당 세팅 고치기" });
    mark(`[${size}] 운영자(OWNER) 시간표 '본당 세팅' 칸: ${JSON.stringify(await row.innerText())}, 가로 넘침 ${await overflow(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-01-owner-board.png` });
    await row.click();
    await page.getByRole("heading", { name: "일정 고치기" }).waitFor();
    await page.getByText("담당자·준비물은 설명에 적어요").waitFor();
    mark(`[${size}] 운영자 항목 편집: 대상 '운영진' 안내 "운영진 일정은 참가자에게 보이지 않아요. 담당자·준비물은 설명에 적어요."`);
    await page.screenshot({ path: `${outDir}/${size}-02-owner-editor.png`, fullPage: true });
    await ctx.close();
  }
  // 2. STAFF operator (no SCHEDULE_WRITE): opens the item read-only and reads the 설명.
  {
    const { ctx, page } = await open(size, STAFF);
    await board(page, "Local staff");
    const row = page.getByRole("link", { name: "13:00 본당 세팅 보기" });
    mark(`[${size}] 운영진(STAFF) 시간표 '본당 세팅' 칸: ${JSON.stringify(await row.innerText())}`);
    await page.screenshot({ path: `${outDir}/${size}-03-staff-board.png` });
    await row.click();
    await page.getByRole("heading", { name: "일정 보기" }).waitFor();
    const memo = await page.locator("textarea").inputValue();
    mark(`[${size}] 운영진 항목 보기: 제목 '일정 보기', 설명 "${memo}", 저장 버튼 ${await page.getByRole("button", { name: "저장하고 바로 공개" }).count()}개`);
    await page.screenshot({ path: `${outDir}/${size}-04-staff-item.png`, fullPage: true });
    // 3. Participant on the same page (the mock participant session is separate from the operator one).
    await go(page, `/participate/${EVENT}/schedule`);
    await page.getByRole("heading", { name: "일정" }).waitFor();
    await page.getByText("여는 예배").first().waitFor();
    await page.waitForTimeout(800);
    const text = await page.locator("main").innerText();
    mark(`[${size}] 참가자 일정 탭: '본당 세팅' ${text.includes("본당 세팅")}, '운영진 모임' ${text.includes("운영진 모임")}, '여는 예배' ${text.includes("여는 예배")}, 가로 넘침 ${await overflow(page)}`);
    await page.screenshot({ path: `${outDir}/${size}-05-participant-schedule.png`, fullPage: true });
    await go(page, `/participate/${EVENT}`);
    await page.waitForTimeout(1200);
    const home = await page.locator("main").innerText();
    mark(`[${size}] 참가자 홈: '본당 세팅' ${home.includes("본당 세팅")}, 다음 일정 '여는 예배' ${home.includes("여는 예배")}`);
    await page.screenshot({ path: `${outDir}/${size}-06-participant-home.png`, fullPage: true });
    await ctx.close();
  }
}
writeFileSync(`${outDir}/click-log.txt`, log.join("\n") + "\n");
await browser.close();
