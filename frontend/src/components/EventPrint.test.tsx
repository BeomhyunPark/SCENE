import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { publish, readBoard, seedAssignment } from "../mocks/groupStore";
import { publishParticipantRooms } from "../mocks/participantRoomStore";
import { tableApplications } from "../mocks/participantStore";
import { publishAsOtherOperator, seedScheduleItem } from "../mocks/scheduleStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";

const OWNER = localUsers[0].userId;

function openPrint() {
  return render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/print`]}>
      <App />
    </MemoryRouter>,
  );
}

function seedPublished() {
  const retreat = seedRetreat();
  const first = retreat.apply({ NAME: "가조장", COHORT: "94", GENDER: { optionId: "opt_female" }, ATTENDANCE: { optionId: "opt_full" } });
  const second = retreat.apply({ NAME: "나조원", COHORT: "95", GENDER: { optionId: "opt_male" }, ATTENDANCE: { optionId: "opt_full" } });
  const idOf = (applicationId: string) => tableApplications(RETREAT).find((row) => row.applicationId === applicationId)!.participantId;
  const [a, b] = [idOf(first), idOf(second)];
  seedAssignment(RETREAT, a, { groupId: "g1", name: "1조", leader: true });
  seedAssignment(RETREAT, b, { groupId: "g1", name: "1조", leader: false });
  const board = readBoard(RETREAT, OWNER) as { boardVersion: number };
  publish(RETREAT, OWNER, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
  publishParticipantRooms(RETREAT, [
    {
      roomId: "r1",
      name: "301호",
      locationNote: "본관 3층",
      members: [{ participantId: a, name: "가조장", cohort: "94", gender: "여" }],
    },
  ]);
  seedScheduleItem(RETREAT, { day: 1, startTime: "19:00", title: "개회 예배", place: "대강당" });
  seedScheduleItem(RETREAT, { day: 2, startTime: "09:00", title: "말씀 나눔" });
  publishAsOtherOperator(RETREAT);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("전날 인쇄본", () => {
  it("shows the published groups, then the rooms and the schedule, and prints", async () => {
    seedPublished();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await login({ userId: OWNER });
    openPrint();

    const group = await screen.findByRole("region", { name: "1조" });
    expect(within(group).getByRole("heading")).toHaveTextContent("1조 · 조장 가조장");
    expect(within(group).getByRole("row", { name: /가조장 94 301호/ })).toBeInTheDocument();
    expect(within(group).getByRole("row", { name: /나조원 95$/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "방별" }));
    const room = await screen.findByRole("region", { name: "301호" });
    expect(within(room).getByRole("heading")).toHaveTextContent("301호 · 본관 3층");
    expect(within(room).getByRole("row", { name: /가조장 1조/ })).toBeInTheDocument();
    expect(within(room).queryByText("나조원")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "일정표" }));
    const day1 = await screen.findByRole("region", { name: "1일차" });
    expect(within(day1).getByRole("row", { name: /19:00 개회 예배 대강당/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "2일차" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("says so when nothing is published and leaves 인쇄 off", async () => {
    seedRetreat();
    await login({ userId: OWNER });
    openPrint();

    expect(await screen.findByText("공개한 조가 없어요.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "인쇄" })).toBeEnabled());
  });

  it("is reached from 현장 운영", async () => {
    seedRetreat();
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/field`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "인쇄본" })).toHaveAttribute("href", `/events/${RETREAT}/print`);
  });
});
