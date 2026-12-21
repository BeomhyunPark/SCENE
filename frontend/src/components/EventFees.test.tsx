import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { accountNumber, feeTotals, parseWon, type FeePerson } from "../api/fees";
import { login } from "../api/session";
import { feePeople, feeSettingsOf, saveFeePerson } from "../mocks/feeStore";
import { localUsers } from "../mocks/fixtures/seed";
import { tableApplications, withdrawParticipantApplication } from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const OWNER = localUsers[0].userId;

function openFees() {
  return render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/fees`]}>
      <App />
    </MemoryRouter>,
  );
}

async function seedThree() {
  const retreat = seedRetreat(null);
  const ha = retreat.apply({ NAME: "하나", COHORT: "94" });
  retreat.apply({ NAME: "두리", COHORT: "95" });
  const gone = retreat.apply({ NAME: "세찬", COHORT: "96" });
  withdrawParticipantApplication(RETREAT, gone, {
    withdrawnAt: "2027-01-10T07:20:00Z",
    withdrawnBy: "OPERATOR",
    withdrawnByDisplayName: null,
    reason: null,
    reapplyBlocked: false,
  });
  await login({ userId: OWNER });
  await setFeature(RETREAT, "fees", true);
  const participant = (applicationId: string) => tableApplications(RETREAT).find((row) => row.applicationId === applicationId)!.participantId;
  return { ha: participant(ha) };
}

const row = (name: string) => screen.getByRole("listitem", { name }) as HTMLElement;

/** 위 요약 세 칸 중 하나: 이름(dt) 옆 값(dd). */
function totalCell(name: string): HTMLElement {
  const label = within(screen.getByRole("status")).getByText(name);
  return label.nextElementSibling as HTMLElement;
}

describe("회비 (DEC-132)", () => {
  it("saves the amount, guide and deadline, and lists SUBMITTED people only", async () => {
    await seedThree();
    openFees();
    const amount = await screen.findByLabelText("금액");
    expect(screen.getByRole("listitem", { name: "94 하나" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "95 두리" })).toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "96 세찬" })).not.toBeInTheDocument();
    expect(totalCell("확인")).toHaveTextContent("0 / 2명");

    fireEvent.change(amount, { target: { value: "150,000" } });
    fireEvent.change(screen.getByLabelText("입금 안내"), { target: { value: "국민 123456-01-234567 사랑의교회" } });
    fireEvent.change(screen.getByLabelText("마감"), { target: { value: "2027-01-15" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(feeSettingsOf(RETREAT).amount).toBe(150000));
    expect(feeSettingsOf(RETREAT)).toMatchObject({ guide: "국민 123456-01-234567 사랑의교회", dueDate: "2027-01-15", version: 1 });
    await waitFor(() => expect(totalCell("남은 금액")).toHaveTextContent("300,000원"));
    // 기본 금액은 설정에만 있고 줄마다 되풀이하지 않는다.
    expect(within(row("94 하나")).queryByText("150,000원")).not.toBeInTheDocument();
  });

  it("confirms with one tap, filters and searches, and edits one person's amount and memo", async () => {
    const { ha } = await seedThree();
    openFees();
    await screen.findByRole("listitem", { name: "94 하나" });
    fireEvent.click(within(row("94 하나")).getByRole("switch", { name: "94 하나 입금 확인" }));
    await waitFor(() => expect(feePeople(RETREAT).find((person) => person.participantId === ha)?.paid).toBe(true));
    await waitFor(() => expect(totalCell("확인")).toHaveTextContent("1 / 2명"));
    expect(within(row("94 하나")).getByRole("switch")).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "확인 전 1" }));
    expect(screen.queryByRole("listitem", { name: "94 하나" })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "95 두리" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "두리" } });
    expect(screen.queryByRole("listitem", { name: "94 하나" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "" } });

    fireEvent.click(within(row("95 두리")).getByRole("button", { name: "95 두리 금액·메모 수정" }));
    fireEvent.change(within(row("95 두리")).getByLabelText("이 사람 금액"), { target: { value: "80000" } });
    fireEvent.change(within(row("95 두리")).getByLabelText("메모"), { target: { value: "형제 할인" } });
    fireEvent.click(within(row("95 두리")).getByRole("button", { name: "저장" }));
    expect(await within(row("95 두리")).findByText("80,000원 · 금액 조정 · 형제 할인")).toBeInTheDocument();
  });

  it("asks for a newer copy when someone else changed the person first", async () => {
    const { ha } = await seedThree();
    openFees();
    await screen.findByRole("listitem", { name: "94 하나" });
    saveFeePerson(RETREAT, ha, "다른 운영자", { memo: "먼저" });
    fireEvent.click(within(row("94 하나")).getByRole("switch"));
    expect(await screen.findByText("다른 사람이 먼저 고쳤어요.")).toBeInTheDocument();
  });

  it("tells an operator without 회비 보기 to ask the OWNER, and reads only without 입금 확인", async () => {
    await seedThree();
    revokePermissions(RETREAT, OWNER, ["FINANCE_WRITE"]);
    const view = openFees();
    await screen.findByRole("listitem", { name: "94 하나" });
    expect(within(row("94 하나")).getByRole("switch")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "저장" })).not.toBeInTheDocument();
    view.unmount();

    revokePermissions(RETREAT, OWNER, ["FINANCE_READ"]);
    openFees();
    expect(await screen.findByText(/회비를 볼 권한이 없어요/)).toBeInTheDocument();
  });

  it("points an empty 회비 at 참가 신청 준비, and only the sentence without 신청서 권한 (#1295)", async () => {
    seedRetreat(null);
    await login({ userId: OWNER });
    await setFeature(RETREAT, "fees", true);
    const view = openFees();
    expect(await screen.findByText(/아직 신청한 사람이 없어요\./)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "참가 신청 준비" }, { timeout: 4000 })).toHaveAttribute("href", `/events/${RETREAT}/participants/setup`);
    view.unmount();

    revokePermissions(RETREAT, OWNER, ["FORM_WRITE"]);
    openFees();
    expect(await screen.findByText("아직 신청한 사람이 없어요.")).toBeInTheDocument();
    // 권한은 명단·회비보다 늦게 도착할 수 있다: 잠시 기다린 뒤에도 링크가 없어야 한다.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.queryByRole("link", { name: "참가 신청 준비" })).not.toBeInTheDocument();
  });

  it("shows the 꺼져 있어요 page while the feature is off", async () => {
    await seedThree();
    await setFeature(RETREAT, "fees", false);
    openFees();
    expect(await screen.findByRole("heading", { name: "회비 기능은 꺼져 있어요" })).toBeInTheDocument();
  });
});

describe("회비 helpers", () => {
  it("reads won with commas and rejects anything else", () => {
    expect(parseWon("150,000")).toBe(150000);
    expect(parseWon(" 150000원 ")).toBe(150000);
    expect(parseWon("")).toBeNull();
    expect(parseWon("15만")).toBeUndefined();
    expect(parseWon("100000001")).toBeUndefined();
  });

  it("finds the account number in the 입금 안내", () => {
    expect(accountNumber("국민은행 123456-01-234567 예금주 사랑의교회")).toBe("123456-01-234567");
    expect(accountNumber("카카오뱅크 3333 01 2345678 홍길동")).toBe("3333 01 2345678");
    expect(accountNumber("현장에서 현금")).toBeNull();
    expect(accountNumber(null)).toBeNull();
  });

  it("totals confirmed and remaining amounts", () => {
    const person = (paid: boolean, amount: number | null): FeePerson => ({
      participantId: String(Math.random()),
      applicationId: "",
      name: "",
      cohort: null,
      amount,
      customAmount: null,
      paid,
      paidAt: null,
      confirmedByName: null,
      memo: null,
      version: 0,
    });
    expect(feeTotals([person(true, 100), person(false, 80), person(false, null)])).toEqual({
      paid: 1,
      total: 3,
      received: 100,
      remaining: 80,
      priced: true,
    });
    expect(feeTotals([person(false, null)]).priced).toBe(false);
  });
});
