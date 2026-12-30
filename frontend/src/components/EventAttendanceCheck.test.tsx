import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkClosesOn, pressCheck, startCheck } from "../mocks/attendanceCheckStore";
import { localUsers } from "../mocks/fixtures/seed";
import { participantNotificationCount } from "../mocks/participantNotificationStore";
import { tableApplications } from "../mocks/participantStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const WAIT = { timeout: 4000 };

/** The retreat starts 2027-01-22. */
function today(date: string) {
  vi.setSystemTime(new Date(`${date}T03:00:00Z`));
}

async function seed(names: string[]): Promise<Record<string, string>> {
  const retreat = seedRetreat(null);
  const ids: Record<string, string> = {};
  for (const name of names) {
    const applicationId = retreat.apply({ NAME: name, COHORT: "94" });
    ids[name] = tableApplications(RETREAT).find((row) => row.applicationId === applicationId)!.participantId;
  }
  await login({ userId: localUsers[0].userId });
  return ids;
}

function open(query = "") {
  render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/participants${query}`]}>
      <App />
    </MemoryRouter>,
  );
}

const told = (id: string) => participantNotificationCount(id, "ATTENDANCE_CHECK");

describe("참석 확인 (DEC-180) operator", () => {
  beforeEach(() => {
    localStorage.setItem("scene.roster.layout", "list");
    vi.useFakeTimers({ toFake: ["Date"] });
    today("2027-01-15");
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("starts from 지금 할 일 with the last day four days before, and tells everyone once", async () => {
    const ids = await seed(["하늘", "바다"]);
    open("?check=start");
    const dialog = await screen.findByRole("dialog", { name: "참석 확인" }, WAIT);
    expect(within(dialog).getByLabelText("마감")).toHaveValue("2027-01-18");
    expect(within(dialog).getByText(/신청한 내용에 변경이 있는지 1월 18일\(월\)까지 확인해 주세요/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "2명에게 알리기" }));
    const bar = await screen.findByRole("region", { name: "참석 확인" }, WAIT);
    expect(within(bar).getByRole("button", { name: "답변 대기 2" })).toBeInTheDocument();
    expect([told(ids["하늘"]), told(ids["바다"])]).toEqual([1, 1]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("filters the table by a count and tells only the silent again", async () => {
    const ids = await seed(["하늘", "바다", "새벽"]);
    startCheck(RETREAT, "2027-01-18");
    pressCheck(RETREAT, ids["하늘"], false);
    pressCheck(RETREAT, ids["바다"], true);
    open();
    const bar = await screen.findByRole("region", { name: "참석 확인" }, WAIT);
    expect(within(bar).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "1월 18일(월)까지",
      "변경 없음 1",
      "수정 완료 0",
      "수정 전 1",
      "답변 대기 1",
      "1명에게 다시 알리기",
    ]);
    fireEvent.click(within(bar).getByRole("button", { name: "답변 대기 1" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: /하늘/ })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /새벽/ })).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: "1명에게 다시 알리기" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "1명에게 다시 알릴까요?" })).getByRole("button", { name: "알리기" }));
    await waitFor(() => expect(told(ids["새벽"])).toBe(1));
    expect([told(ids["하늘"]), told(ids["바다"])]).toEqual([0, 0]);
  });

  it("moves the last day, and stops reminding after it", async () => {
    await seed(["하늘"]);
    startCheck(RETREAT, "2027-01-18");
    today("2027-01-19");
    open();
    const bar = await screen.findByRole("region", { name: "참석 확인" }, WAIT);
    expect(within(bar).queryByRole("button", { name: /다시 알리기/ })).not.toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: "1월 18일(월)까지" }));
    const dialog = await screen.findByRole("dialog", { name: "마감 바꾸기" });
    const save = within(dialog).getByRole("button", { name: "저장" });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("마감"), { target: { value: "2027-01-22" } });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("마감"), { target: { value: "2027-01-20" } });
    fireEvent.click(save);
    expect(await within(bar).findByRole("button", { name: "1명에게 다시 알리기" }, WAIT)).toBeInTheDocument();
    expect(checkClosesOn(RETREAT)).toBe("2027-01-20");
  });

  it("offers the tool from two weeks before", async () => {
    await seed(["하늘"]);
    today("2027-01-07");
    open();
    await screen.findByRole("link", { name: /신청서 설정/ }, WAIT);
    expect(screen.queryByRole("button", { name: "참석 확인" })).not.toBeInTheDocument();
  });
});
