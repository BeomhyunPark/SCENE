// #1000: 업무 추가 창의 체크리스트 줄, 업무 상세의 항목 추가·이름 바꾸기·삭제 캡처 (VITE_API_MOCK=1).
// Usage: node shots.mjs <appUrl> <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MANAGER = "00000000-0000-4000-8000-000000000002";

const browser = await chromium.launch();
const sizes = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};

async function go(page, to) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
}

for (const size of [1440, 390]) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.tasks && navigator.serviceWorker?.controller);
  const ids = await page.evaluate(({ EVENT, OWNER, MANAGER }) => {
    const { tasks, schedule, operator } = window.sceneMock;
    operator.setLifecycle(EVENT, "ACTIVE", 2);
    schedule.setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
    const add = (body) => tasks.createTask(EVENT, OWNER, body);
    const ride = add({
      title: "차량별 최종 탑승 인원 확인",
      dueDate: "2027-01-20",
      primaryAssigneeUserId: MANAGER,
      checklist: ["최종 참가자 명단과 취소자 반영 확인", "부분 참석자의 이동 구간 확인", "차량별 탑승 인원 재집계", "운전자·인솔자에게 최종 명단 전달"],
    });
    const empty = add({ title: "현수막 주문", dueDate: "2027-01-12" });
    return { ride: ride.taskId, empty: empty.taskId };
  }, { EVENT, OWNER, MANAGER });
  await page.evaluate(async (userId) => {
    await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId }),
    });
  }, OWNER);

  // 1. 업무 추가 창: 체크리스트 줄 세 개.
  await go(page, `/events/${EVENT}/tasks?view=list`);
  await page.getByRole("button", { name: "업무 추가" }).first().click();
  const drawer = page.getByRole("dialog", { name: "새 업무 만들기" });
  await drawer.waitFor();
  await drawer.getByLabel("업무 제목").fill("예배 음향·프로젝터 장비 점검");
  await drawer.getByRole("textbox", { name: "체크리스트 항목 1" }).fill("마이크 배터리 교체");
  await drawer.getByRole("textbox", { name: "체크리스트 항목 1" }).press("Enter");
  await drawer.getByRole("textbox", { name: "체크리스트 항목 2" }).fill("프로젝터 연결 확인");
  await drawer.getByRole("button", { name: "체크리스트 추가" }).click();
  await drawer.getByRole("textbox", { name: "업무 제목" }).focus();
  await page.evaluate(() => document.querySelector(".task-create__body")?.scrollTo(0, 9999));
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${outDir}/${size}-1-create-drawer.png` });
  await drawer.getByRole("button", { name: "업무 만들기" }).click();
  await drawer.waitFor({ state: "detached" });

  // 2. 상세: 체크리스트, 항목 메뉴 열림.
  await go(page, `/events/${EVENT}/tasks/${ids.ride}`);
  await page.getByRole("checkbox", { name: "차량별 탑승 인원 재집계" }).waitFor();
  await page.getByRole("checkbox", { name: "최종 참가자 명단과 취소자 반영 확인" }).click();
  await page.getByText("1/4 완료").waitFor();
  await page.getByRole("button", { name: "부분 참석자의 이동 구간 확인 메뉴" }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${size}-2-detail-menu.png`, fullPage: true });
  await page.keyboard.press("Escape");

  // 3. 상세: 이름 바꾸기 중.
  await page.getByRole("button", { name: "차량별 탑승 인원 재집계 메뉴" }).click();
  await page.getByRole("menuitem", { name: "이름 바꾸기" }).click();
  await page.getByRole("textbox", { name: "차량별 탑승 인원 재집계 이름" }).fill("차량별 탑승 인원 재집계·좌석 확인");
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${outDir}/${size}-3-detail-rename.png`, fullPage: true });
  await page.getByRole("textbox", { name: "차량별 탑승 인원 재집계 이름" }).press("Enter");
  await page.getByRole("checkbox", { name: "차량별 탑승 인원 재집계·좌석 확인" }).waitFor();

  // 4. 상세: 항목 추가 칸.
  await page.getByRole("button", { name: "항목 추가" }).click();
  await page.getByRole("textbox", { name: "새 체크리스트 항목" }).fill("현장 변경 대응 연락망 공유");
  await page.getByRole("textbox", { name: "새 체크리스트 항목" }).press("Enter");
  await page.getByRole("checkbox", { name: "현장 변경 대응 연락망 공유" }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${size}-4-detail-adding.png`, fullPage: true });
  await page.keyboard.press("Escape");

  // 5. 체크리스트가 없는 업무: 제목과 "+ 항목 추가"만.
  await go(page, `/events/${EVENT}/tasks/${ids.empty}`);
  await page.getByRole("button", { name: "항목 추가" }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${size}-5-empty-checklist.png`, fullPage: true });

  // 6. 완료된 업무: 메뉴와 "+ 항목 추가"가 없다.
  await page.getByRole("button", { name: "업무 완료" }).click();
  await page.getByRole("button", { name: "다시 진행" }).waitFor();
  await page.getByRole("button", { name: "항목 추가" }).click({ trial: true, timeout: 500 }).then(
    () => { throw new Error("add still shown on a done task"); },
    () => undefined,
  );
  await page.screenshot({ path: `${outDir}/${size}-6-done-locked.png`, fullPage: true });
  console.log(size, "ok");
  await ctx.close();
}
await browser.close();
