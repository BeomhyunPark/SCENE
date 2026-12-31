import { expect, test, type Page } from "@playwright/test";
import { QR_CAMERA_FILE } from "../playwright.config";
import { api, desktop, phone, seoulDay, signInOperator, withCsrf, writeQrCamera } from "./support";

/**
 * J5 (#593): 신청 → 다시 들어오기 → 수정 → QR(준비 중) → 운영 시작 → 체크인 → 조 공개 → 일정·공지 공개 → 참가자 확인.
 *
 * Who is on screen: one participant on two phones (A applies, B signs in again), the operator at a
 * desk (1440px) and the operator at the 접수대 on a phone. Only the event and its form are made
 * through the operator API, because the form setup screen is not part of this flow. Every step of
 * the flow itself is a click on the production bundle.
 */
const NAME = "김하늘";
const PHONE = "010-3300-0001";
/** The `local` profile has no Kakao keys, so the fake Kakao page stands in (DEC-121 §6). */
const KAKAO_MEMBER = `e2e-${Date.now()}`;
const GROUP = "1조";
const SCHEDULE_TITLE = "저녁 집회";
const NOTICE_TITLE = "첫날 저녁 안내";

test("신청부터 참가자 확인까지 한 흐름", async ({ browser, baseURL }) => {
  const base = baseURL!;
  const operator = await browser.newContext(desktop);
  await signInOperator(operator, base);

  // ---- 준비: 오늘 시작하는 수련회와 열린 신청서 (운영자 API) ----
  const { items } = await api<{ items: { spaceId: string }[] }>(operator.request, "GET", "/api/v1/operator/spaces");
  const spaceId = items[0].spaceId;
  const { eventId } = await api<{ eventId: string }>(operator.request, "POST", `/api/v1/operator/spaces/${spaceId}/events`, {
    name: `E2E 수련회 ${Date.now()}`,
    eventType: "RETREAT",
    startDate: seoulDay(0),
    endDate: seoulDay(2),
    place: "양평 수양관",
  });
  const ev = `/api/v1/operator/events/${eventId}`;
  // A new event starts with every feature off (#1007); the Owner turns on what this retreat uses.
  for (const feature of ["groups", "checkin"]) await api(operator.request, "PUT", `${ev}/features/${feature}`);
  const { formId } = await api<{ formId: string }>(operator.request, "POST", `${ev}/forms`, {});
  // DEC-111: applications open while the event is still 준비 중; the Owner starts it on the first day (step 5).
  await api(operator.request, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });

  const phoneA = await (await withCsrf(await browser.newContext(phone), base)).newPage();
  const phoneB = await (await withCsrf(await browser.newContext(phone), base)).newPage();

  await test.step("1. 신청: 휴대폰 A에서 카카오로 확인하고 신청서를 내면 바로 홈으로 들어간다", async () => {
    await phoneA.goto(`/apply/${eventId}/${formId}`);
    await phoneA.getByRole("link", { name: "카카오로 신청하기" }).click();
    await kakao(phoneA);
    await phoneA.getByLabel(/^이름/).fill(NAME);
    await phoneA.getByLabel(/^전화/).fill(PHONE);
    await phoneA.getByLabel(/^또래/).fill("94");
    await expect(phoneA.getByLabel(/^생년월일/)).toHaveCount(0);
    await phoneA.getByRole("button", { name: "신청하기" }).click();
    await expect(phoneA.getByRole("heading", { name: "신청했어요", level: 1 })).toBeVisible();
    await phoneA.getByRole("link", { name: "내 신청 보기" }).click();
    await expect(phoneA.getByText(`${NAME}님, 참가 신청을 마쳤어요.`)).toBeVisible();
  });

  await test.step("2. 다시 들어오기: 휴대폰 B에서 같은 카카오로 바로 홈에 들어온다", async () => {
    await phoneB.goto(`/participate/${eventId}`);
    await expect(phoneB.getByRole("heading", { name: "들어가기", level: 1 })).toBeVisible();
    await phoneB.getByRole("link", { name: "카카오로 들어가기" }).click();
    await kakao(phoneB);
    await expect(phoneB.getByText(`${NAME}님, 참가 신청을 마쳤어요.`)).toBeVisible();
  });

  await test.step("3. 수정: 휴대폰 B에서 또래를 고치고 휴대폰 A에도 보인다", async () => {
    await phoneB.getByRole("navigation", { name: "참가자 메뉴" }).getByRole("link", { name: "내 정보" }).click();
    await phoneB.getByRole("region", { name: "내 신청" }).getByRole("link", { name: "수정하기" }).click();
    const cohort = phoneB.getByLabel(/^또래/);
    await cohort.fill("95");
    await phoneB.getByRole("button", { name: /저장/ }).click();
    await expect(phoneB.getByRole("region", { name: "내 신청" }).getByRole("definition").filter({ hasText: /^95$/ })).toBeVisible();
    await phoneA.goto(`/participate/${eventId}/me`);
    await expect(phoneA.getByRole("region", { name: "내 신청" }).getByRole("definition").filter({ hasText: /^95$/ })).toBeVisible();
  });

  await test.step("4. QR: 휴대폰 B 홈에 도착 QR이 보인다", async () => {
    await phoneB.goto(`/participate/${eventId}`);
    const qr = phoneB.getByRole("region", { name: "도착 확인" }).getByRole("img", { name: "도착 QR" });
    await expect(qr).toBeVisible();
    await writeQrCamera(phoneB, 'section[aria-label="도착 확인"] svg[role="img"]', QR_CAMERA_FILE);
  });

  await test.step("5. 운영 시작: 행사 Owner가 첫날 행사 홈의 지금 할 일에서 행사 운영을 시작한다", async () => {
    const page = await operator.newPage();
    await page.goto(`/events/${eventId}`);
    // The first-day start is a 지금 할 일 line (#1077).
    const start = page.getByRole("region", { name: "지금 할 일" }).getByRole("listitem").filter({ hasText: "오늘 행사 첫날이에요" });
    await start.getByRole("button", { name: "행사 운영 시작" }).click();
    await page.getByRole("dialog", { name: "행사 운영을 시작할까요?" }).getByRole("button", { name: "운영 시작" }).click();
    await expect(start).toBeHidden();
    await expect(page.getByRole("region", { name: "운영 요약" }).getByRole("link", { name: /^현장 운영/ })).toBeVisible();
    await page.close();
  });

  await test.step("6. 체크인: 접수대 휴대폰이 카메라로 QR을 읽어 체크인한다", async () => {
    const desk = await browser.newContext({ ...phone, permissions: ["camera"] });
    await signInOperator(desk, base);
    const field = await desk.newPage();
    await field.goto(`/events/${eventId}/field`);
    await expect(field.getByRole("listitem", { name: `95 ${NAME}` })).toContainText("미도착");
    await field.getByRole("button", { name: "QR 스캔" }).click();
    const scan = field.getByRole("region", { name: "QR 스캔" });
    const result = scan.getByRole("status").filter({ hasText: "다음 스캔" });
    await expect(result).toContainText("체크인됨", { timeout: 30_000 });
    await expect(result).toContainText(`95 ${NAME}`);
    await scan.getByRole("button", { name: "스캔 닫기" }).click();
    await expect(field.getByRole("listitem", { name: `95 ${NAME}` })).not.toContainText("미도착");
    await desk.close();
  });

  await test.step("7. 조 공개: 운영자가 1조를 만들어 배정하고 공개한다", async () => {
    const page = await operator.newPage();
    await page.goto(`/events/${eventId}/groups`);
    // 조 추가는 이름 칸 없이 다음 번호 조를 만든다(#890). 첫 조라 1조다.
    await page.getByRole("button", { name: "조 추가" }).click();
    await expect(page.getByRole("article", { name: GROUP })).toBeVisible();
    await page.getByRole("checkbox", { name: `95 ${NAME} 고르기` }).check();
    await page.getByRole("article", { name: GROUP }).getByRole("button", { name: /이 조로 보내기$/ }).click();
    await expect(page.getByRole("article", { name: GROUP })).toContainText(NAME);
    await page.getByRole("button", { name: "참가자에게 공개" }).click();
    await confirmDialog(page);
    await expect(page.getByText("참가자에게 아직 공개하지 않은 변경이 있어요.")).toBeHidden();
    await page.close();
  });

  await test.step("8. 일정·공지 공개: 운영자가 일정을 저장하고 바로 공개하고, 공지를 발행한다", async () => {
    const page = await operator.newPage();
    await page.goto(`/events/${eventId}/schedule/new?day=1`);
    const form = page.getByRole("form", { name: "일정 추가" });
    await form.getByLabel("시작").fill("19:30");
    await form.getByLabel("제목").fill(SCHEDULE_TITLE);
    await form.getByLabel("장소 (선택)").fill("대강당");
    await page.getByRole("button", { name: "저장하고 바로 공개" }).click();
    await confirmDialog(page);
    await expect(page).toHaveURL(new RegExp(`/events/${eventId}/schedule`));

    await page.goto(`/events/${eventId}/notices/new`);
    await page.getByLabel("제목").fill(NOTICE_TITLE);
    await page.getByLabel("내용").fill("저녁 집회는 7시 30분 대강당에서 시작해요.");
    await page.getByRole("button", { name: "발행" }).click();
    await confirmDialog(page);
    await expect(page.getByText(NOTICE_TITLE).first()).toBeVisible();
    await page.close();
  });

  await test.step("9. 참가자 확인: 휴대폰 A 홈에 도착·조·일정·공지가 보인다", async () => {
    await phoneA.goto(`/participate/${eventId}`);
    await expect(phoneA.getByRole("region", { name: "도착 확인" })).toContainText("도착 확인됨");
    await expect(phoneA.getByRole("region", { name: "내 조" })).toContainText(GROUP);
    await expect(phoneA.getByRole("region", { name: "최신 공지" })).toContainText(NOTICE_TITLE);
    await phoneA.getByRole("navigation", { name: "참가자 메뉴" }).getByRole("link", { name: "일정" }).click();
    await expect(phoneA.getByText(SCHEDULE_TITLE).first()).toBeVisible();
    await phoneA.getByRole("navigation", { name: "참가자 메뉴" }).getByRole("link", { name: "공지" }).click();
    await phoneA.getByText(NOTICE_TITLE).first().click();
    await expect(phoneA.getByText("저녁 집회는 7시 30분 대강당에서 시작해요.")).toBeVisible();
  });
});

/** Some actions confirm in a dialog first. When one opens, press its primary button. */
async function confirmDialog(page: Page): Promise<void> {
  // The desktop 옆 창 (#1279) is a dialog too, but it is the screen itself, not a confirmation.
  const dialog = page.getByRole("dialog").and(page.locator(":not(.side-panel__panel)"));
  try {
    await dialog.waitFor({ state: "visible", timeout: 3_000 });
  } catch {
    return;
  }
  await dialog.getByRole("button").filter({ hasNotText: /취소|닫기/ }).last().click();
  await expect(dialog).toBeHidden();
}

/** The fake Kakao consent page of the `local` profile: the same member number is the same account. */
async function kakao(page: Page) {
  await expect(page.getByRole("heading", { name: "가짜 카카오 (개발용)" })).toBeVisible();
  await page.getByLabel("카카오 회원번호").fill(KAKAO_MEMBER);
  await page.getByRole("button", { name: "동의하고 계속하기" }).click();
}
