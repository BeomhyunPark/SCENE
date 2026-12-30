import { expect, test, type Locator, type Page } from "@playwright/test";
import { api, desktop, SEED_STAFF, seoulDay, signInOperator } from "./support";

/**
 * #1077 (DEC-122): a new retreat with every feature off but 준비 업무 (DEC-127), run from the home's 지금 할 일 alone —
 * 신청 받기 → 일정 → 조·숙소·식수 → 체크인 → 회고. Each step is a press on a 지금 할 일 button; a step in a feature
 * that is off turns it on with that press. What the opened screen itself does (filling the form,
 * checking a person in, ending the event) is done through the operator API, because those screens have
 * their own tests (retreat-flow). Dates move with shift-dates so the same event reaches its first day.
 */
type Field = { fieldId: string; label: string; presetKey: string | null };

test("할 일만 켠 새 행사를 홈의 지금 할 일만 눌러 회고까지 간다", async ({ browser, baseURL }) => {
  const base = baseURL!;
  const operator = await browser.newContext(desktop);
  await signInOperator(operator, base);
  const { items } = await api<{ items: { spaceId: string }[] }>(operator.request, "GET", "/api/v1/operator/spaces");
  const { eventId } = await api<{ eventId: string }>(operator.request, "POST", `/api/v1/operator/spaces/${items[0].spaceId}/events`, {
    name: `E2E 지금 할 일 ${Date.now()}`,
    eventType: "RETREAT",
    startDate: seoulDay(3),
    endDate: seoulDay(4),
    place: "양평 수양관",
  });
  const ev = `/api/v1/operator/events/${eventId}`;
  const features = async () => (await api<{ features: string[] }>(operator.request, "GET", ev)).features;
  expect(await features()).toEqual(["tasks"]);
  await api(operator.request, "POST", `${ev}/operators`, { userId: SEED_STAFF, role: "STAFF" });
  const page = await operator.newPage();
  let participantId = "";

  await test.step("1. 신청 받기: 첫 줄이 신청서 설정으로 보낸다", async () => {
    await press(page, eventId, "신청서를 만들어 신청을 받으세요", "신청서 설정");
    await expect(page).toHaveURL(new RegExp(`/events/${eventId}/participants/setup$`));
    // The setup screen's own work: a form from the setup card with lodging and meals, open, one applicant.
    const { formId } = await api<{ formId: string }>(operator.request, "POST", `${ev}/forms`, {});
    const { fields } = await api<{ fields: Field[] }>(operator.request, "PUT", `${ev}/forms/${formId}/setup`, {
      gender: false,
      middleGroup: false,
      cell: false,
      attendance: { partial: true, worshipOnly: false, mode: "SLOTS" },
      schedule: [
        { breakfast: false, lunch: false, dinner: true, worship: true },
        { breakfast: true, lunch: true, dinner: false, worship: false },
      ],
      transport: { groupBus: false, worshipShuttle: false, car: false, publicTransit: false, support: false },
    });
    await api(operator.request, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
    const field = (key: string) => fields.find((item) => item.presetKey === key || item.label === key)!.fieldId;
    ({ participantId } = await api<{ participantId: string }>(operator.request, "POST", `${ev}/applications`, {
      formId,
      answers: [
        { fieldId: field("이름"), text: "김하늘" },
        { fieldId: field("전화"), text: "010-3300-0077" },
        { fieldId: field("또래"), text: "94" },
        { fieldId: field("ATTENDANCE"), value: { optionId: "opt_full" } },
      ],
    }));
  });

  await test.step("2. 행사 Owner가 아닌 운영자에게는 기능을 켜야 하는 줄이 없다", async () => {
    const staff = await browser.newContext(desktop);
    await signInOperator(staff, base, SEED_STAFF);
    const staffPage = await staff.newPage();
    await staffPage.goto(`/events/${eventId}`);
    await expect(staffPage.getByRole("region", { name: "운영 요약" })).toBeVisible();
    // The owner's lines that turn a feature on, in this order on the owner's home below.
    const ownerOnly = /도착을 QR로|조로 나눠|숙박 신청/;
    await expect(staffPage.getByRole("region", { name: "지금 할 일" }).getByRole("listitem").filter({ hasText: ownerOnly })).toHaveCount(0);
    await staff.close();
  });

  await test.step("3. 일정: 공개 전 일정표로 가서 공개한다", async () => {
    await press(page, eventId, /일정표에 공개하지 않은 변경이 \d+개 있어요/, "일정표");
    await expect(page.getByRole("heading", { level: 1, name: "일정표" })).toBeVisible();
    const board = await api<{ boardVersion: number }>(operator.request, "GET", `${ev}/schedule`);
    await api(operator.request, "POST", `${ev}/schedule/publish`, { expectedBoardVersion: board.boardVersion, notify: false });
  });

  await test.step("4. 조: 버튼 한 번으로 조 편성을 켜고 열고, 편성해 공개한다", async () => {
    await press(page, eventId, "신청한 1명을 조로 나눠 보세요", "조 편성 시작");
    await expect(page.getByRole("heading", { level: 1, name: "조 편성" })).toBeVisible();
    expect(await features()).toContain("groups");
    // The screen's own work: one group, the applicant in it, published.
    const { group } = await api<{ group: { groupId: string } }>(operator.request, "POST", `${ev}/groups`, { name: "1조" });
    await api(operator.request, "POST", `${ev}/group-assignments`, {
      changes: [{ participantId, fromGroupId: null, toGroupId: group.groupId }],
    });
    const board = await api<{ boardVersion: number }>(operator.request, "GET", `${ev}/group-board`);
    await api(operator.request, "POST", `${ev}/groups/publish`, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
  });

  await test.step("5. 숙소: 숙박 신청으로 숙소를 켜고 열고, 배정해 공개한다", async () => {
    await press(page, eventId, "숙박 신청이 1명 있어요", "숙소 배정 시작");
    await expect(page.getByRole("heading", { level: 1, name: "숙소" })).toBeVisible();
    expect(await features()).toContain("rooms");
    const { room } = await api<{ room: { roomId: string } }>(operator.request, "POST", `${ev}/rooms`, { name: "301호" });
    await api(operator.request, "POST", `${ev}/room-assignments`, {
      changes: [{ participantId, fromRoomId: null, toRoomId: room.roomId }],
    });
    const board = await api<{ boardVersion: number }>(operator.request, "GET", `${ev}/room-board`);
    await api(operator.request, "POST", `${ev}/rooms/publish`, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true, notify: false });
  });

  await test.step("6. 식수: 식사를 물은 신청서라 식수 현황을 켜고 연다", async () => {
    await press(page, eventId, "신청한 1명의 식사 인원을 끼니별로 보세요", "식수 현황 시작");
    await expect(page.getByRole("heading", { level: 1, name: "식수 현황" })).toBeVisible();
    expect(await features()).toContain("meals");
  });

  await test.step("6-1. 참석 확인: 시작 일주일 안이라 신청자에게 다시 묻고, 답변 대기로 보인다", async () => {
    await press(page, eventId, "참가자 1명의 참석을 다시 확인하세요", "참석 확인");
    await page.getByRole("dialog", { name: "참석 확인" }).getByRole("button", { name: "1명에게 알리기" }).click();
    await expect(page.getByRole("region", { name: "참석 확인" }).getByRole("button", { name: "답변 대기 1" })).toBeVisible();
  });

  await test.step("7. 체크인: 참가자에게 보일 것 다음, 시작 일주일 안이라 체크인을 켜고 연다", async () => {
    await press(page, eventId, "신청한 1명의 도착을 QR로 확인하세요", "체크인 시작");
    await expect(page.getByRole("heading", { level: 1, name: "현장 운영" })).toBeVisible();
    expect(await features()).toContain("checkin");
  });

  await test.step("8. 행사 기간: 홈에서 행사 운영을 시작하고, 미도착 줄이 현장 운영으로 보낸다", async () => {
    // Started yesterday, so the first meal has passed and the applicant counts as 미도착, not 도착 예정,
    // whatever time of day the test runs.
    await api(operator.request, "POST", `${ev}/shift-dates`, { startDate: seoulDay(-1) });
    const line = await lineOf(page, eventId, "행사 기간이에요");
    await line.getByRole("button", { name: "행사 운영 시작" }).click();
    await page.getByRole("dialog", { name: "행사 운영을 시작할까요?" }).getByRole("button", { name: "운영 시작" }).click();
    const absent = card(page).getByRole("listitem").filter({ hasText: "미도착 1명을 확인하세요" });
    await expect(absent).toBeVisible();
    await absent.getByRole("button", { name: "현장 운영" }).click();
    await expect(page).toHaveURL(new RegExp(`/events/${eventId}/field$`));
  });

  await test.step("9. 설문·회고: 끝난 행사에서 설문·회고를 켜고, 설문과 회고를 연다", async () => {
    const detail = await api<{ lifecycleVersion: number }>(operator.request, "GET", ev);
    await api(operator.request, "POST", `${ev}/end`, { expectedLifecycleVersion: detail.lifecycleVersion, acknowledgeWarnings: true });
    // 설문·회고 is offered once, on its first line (설문); 회고 has its own line once it is on.
    await press(page, eventId, "참가자 1명에게 설문을 여세요", "설문·회고 시작");
    await expect(page.getByRole("heading", { level: 1, name: "설문" })).toBeVisible();
    expect(await features()).toContain("wrapup");
    await press(page, eventId, "운영진 회고를 남기세요", "회고");
    await expect(page.getByRole("heading", { level: 1, name: "회고" })).toBeVisible();
  });

  await operator.close();
});

const card = (page: Page) => page.getByRole("region", { name: "지금 할 일" });

async function lineOf(page: Page, eventId: string, text: string | RegExp): Promise<Locator> {
  await page.goto(`/events/${eventId}`);
  const line = card(page).getByRole("listitem").filter({ hasText: text });
  await expect(line).toBeVisible();
  return line;
}

/** Opens the home, finds the 지금 할 일 line and presses its one button. */
async function press(page: Page, eventId: string, text: string | RegExp, button: string): Promise<void> {
  const line = await lineOf(page, eventId, text);
  await line.getByRole("button", { name: button }).click();
  await expect(page).not.toHaveURL(new RegExp(`/events/${eventId}$`));
}
