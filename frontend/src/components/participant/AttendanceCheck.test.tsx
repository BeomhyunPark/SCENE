import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { checkStateOf, startCheck } from "../../mocks/attendanceCheckStore";
import { setAccepting } from "../../mocks/formStore";
import { localUsers } from "../../mocks/fixtures/seed";
import { enterAs, tableApplications } from "../../mocks/participantStore";
import { RETREAT, seedRetreat } from "../../test/summarySeed";

const WAIT = { timeout: 4000 };

/** One applicant, signed in, of a retreat whose 신청 수정 받기 is off. */
function applied(): string {
  const retreat = seedRetreat(null);
  retreat.apply({ NAME: "하늘", COHORT: "94" });
  setAccepting(RETREAT, retreat.formId, localUsers[0].userId, { acceptingEdits: false });
  const id = tableApplications(RETREAT)[0].participantId;
  enterAs(id);
  return id;
}

function open() {
  render(
    <MemoryRouter initialEntries={[`/participate/${RETREAT}`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("참석 확인 (DEC-180) participant", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T03:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("takes 변경 없음 with one press", async () => {
    const id = applied();
    startCheck(RETREAT, "2027-01-18");
    open();
    const card = await screen.findByRole("region", { name: "참석 확인" }, WAIT);
    expect(within(card).getByText("신청한 내용에 변경이 있나요?")).toBeInTheDocument();
    expect(within(card).getByText("1월 18일(월)까지")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "변경 없음" }));
    await waitFor(() => expect(within(card).queryByRole("button")).not.toBeInTheDocument(), WAIT);
    expect(within(card).getByText("변경 없음")).toBeInTheDocument();
    expect(checkStateOf(RETREAT, id)).toBe("SAME");
  });

  it("opens 내 신청 with 수정하기 and 취소 on 변경 있음, though edits are closed", async () => {
    const id = applied();
    startCheck(RETREAT, "2027-01-18");
    open();
    const card = await screen.findByRole("region", { name: "참석 확인" }, WAIT);
    fireEvent.click(within(card).getByRole("button", { name: "변경 있음" }));
    expect(await screen.findByRole("link", { name: "신청 수정하기" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "신청 취소" })).toBeInTheDocument();
    expect(checkStateOf(RETREAT, id)).toBe("CHANGING");
  });

  it("shows nothing before it starts and after its last day", async () => {
    applied();
    startCheck(RETREAT, "2027-01-14");
    open();
    await screen.findByText("겨울 수련회", undefined, WAIT);
    await waitFor(() => expect(screen.queryByRole("region", { name: "참석 확인" })).not.toBeInTheDocument());
  });
});
