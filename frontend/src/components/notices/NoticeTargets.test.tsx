import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { setFeature } from "../../api/eventFeatures";
import { login } from "../../api/session";
import { saveFeePerson, saveFeeSettings } from "../../mocks/feeStore";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { readBoard, publish, seedAssignment } from "../../mocks/groupStore";
import { createOperatorNotice, listOperatorNotices, listParticipantNotices } from "../../mocks/noticeStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { readParticipantNotifications } from "../../mocks/participantNotificationStore";
import { checkInCandidates } from "../../mocks/participantStore";
import { assignRides, createRide, publishRides, readRideBoard } from "../../mocks/rideBoardStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
let people: string[];

function must<T>(value: T | { status: number; code: string }): T {
  if (value && typeof value === "object" && "code" in value) throw new Error(JSON.stringify(value));
  return value as T;
}

function ride(leg: "OUTBOUND" | "RETURN", name: string, members: string[]) {
  const made = must(createRide(EVENT, OWNER, { leg, kind: "VEHICLE", name, capacity: 40 })) as { ride: { rideId: string } };
  must(
    assignRides(EVENT, OWNER, {
      leg,
      kind: "VEHICLE",
      changes: members.map((participantId) => ({ participantId, fromRideId: null, toRideId: made.ride.rideId })),
    }),
  );
}

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function write(title: string) {
  open(`/events/${EVENT}/notices/new`);
  fireEvent.change(await screen.findByLabelText("제목", {}, WAIT), { target: { value: title } });
  fireEvent.change(screen.getByLabelText("내용"), { target: { value: "본문" } });
}

async function pick(chip: string, names: string[]) {
  fireEvent.click(await screen.findByRole("button", { name: chip }, WAIT));
  const dialog = await screen.findByRole("dialog", { name: chip });
  for (const name of names) fireEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(name) }));
  fireEvent.click(within(dialog).getByRole("button", { name: "선택" }));
}

function titles(participantId: string): string[] {
  const page = listParticipantNotices(EVENT, participantId, new URLSearchParams()) as { items: { title: string }[] };
  return page.items.map((item) => item.title);
}

beforeEach(async () => {
  setLifecycle(EVENT, "ACTIVE", 4);
  await login({ userId: OWNER });
  await setFeature(EVENT, "fees", true);
  seedDemoRoster(6);
  people = checkInCandidates(EVENT).map((person) => person.participantId);
  seedAssignment(EVENT, people[0], { groupId: "00000000-0000-4000-8000-0000000000a1", name: "찬양조", leader: true });
  seedAssignment(EVENT, people[1], { groupId: "00000000-0000-4000-8000-0000000000a1", name: "찬양조", leader: false });
  const groups = must(readBoard(EVENT, OWNER)) as { boardVersion: number };
  must(publish(EVENT, OWNER, { expectedBoardVersion: groups.boardVersion, confirmUnassigned: true }));
  ride("OUTBOUND", "1호차", [people[0], people[1]]);
  ride("OUTBOUND", "3호차", [people[2], people[3]]);
  ride("RETURN", "3호차", [people[4]]);
  const rides = must(readRideBoard(EVENT, OWNER, new URL("http://localhost/?leg=OUTBOUND&kind=VEHICLE"))) as { boardVersion: number };
  must(publishRides(EVENT, OWNER, { expectedBoardVersion: rides.boardVersion, confirmUnassigned: true }));
  saveFeeSettings(EVENT, { amount: 80000, guide: null, dueDate: null });
  for (const id of people.slice(1)) saveFeePerson(EVENT, id, "소유자", { paid: true });
});

// 받는 사람 골라 공지 보내기 (DEC-178).
describe("notice targets", () => {
  it("sends a notice to one bus and shows who it is for", async () => {
    await write("타는 곳이 바뀌었어요");
    // Nothing picked: no count, and every kind has its chip.
    expect(await screen.findByRole("button", { name: "차량" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/참가자 \d+명/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "차량" }));
    const dialog = await screen.findByRole("dialog", { name: "차량" });
    // The two 3호차 are told apart by 갈 때 and 올 때.
    fireEvent.click(within(within(dialog).getByRole("group", { name: "갈 때" })).getByRole("checkbox", { name: /3호차/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "선택" }));

    expect(screen.getByRole("button", { name: "3호차" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("참가자 2명")).toBeInTheDocument();
    // 전체 and 참가자 already hold everyone, so a pick takes their place.
    expect(screen.getByLabelText("전체")).not.toBeChecked();
    expect(screen.getByLabelText("참가자")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "발행" }));

    expect(await screen.findByText(/2명에게 알렸어요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("받는 사람 · 3호차")).toBeInTheDocument();
    expect(people.filter((id) => titles(id).length > 0)).toEqual([people[2], people[3]]);
  });

  it("counts a person in two picks once, and lets 참가자 take over again", async () => {
    await write("모두 확인해 주세요");
    await pick("조", ["찬양조"]);
    await pick("차량", ["1호차"]);
    fireEvent.click(await screen.findByLabelText("회비 미납자", {}, WAIT));
    // 찬양조, 1호차 and the one who has not paid are the same two people.
    expect(screen.getByText("참가자 2명")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("운영진"));
    expect(screen.getByText("참가자 2명")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("참가자"));
    expect(screen.queryByText(/참가자 \d+명/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("회비 미납자")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "차량" })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the picks when a notice is opened again to edit", async () => {
    await write("올 때 안내");
    fireEvent.click(await screen.findByRole("button", { name: "차량" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "차량" });
    fireEvent.click(within(within(dialog).getByRole("group", { name: "올 때" })).getByRole("checkbox", { name: /3호차/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "선택" }));
    fireEvent.click(screen.getByRole("button", { name: "초안으로 저장" }));
    expect(await screen.findByText("받는 사람 · 올 때 3호차", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "수정하기" }));
    expect(await screen.findByRole("button", { name: "올 때 3호차" }, WAIT)).toHaveAttribute("aria-pressed", "true");
  });

  it("tells only the people who have not read a notice, once per visit", async () => {
    const made = must(createOperatorNotice(EVENT, OWNER, { title: "집합 장소", body: "본문", audience: [{ type: "ALL" }], publish: true })) as {
      notice: { noticeId: string };
    };
    const target = { type: "NOTICE", id: made.notice.noticeId };
    readParticipantNotifications(people[0], { target });
    open(`/events/${EVENT}/notices/${made.notice.noticeId}`);
    fireEvent.click(await screen.findByRole("button", { name: "안 읽은 5명에게 다시 알리기" }, WAIT));
    expect(await screen.findByText("5명에게 알렸어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: /다시 알리기/ })).not.toBeInTheDocument());
    const list = listOperatorNotices(EVENT, OWNER, new URLSearchParams()) as { items: { reads: unknown }[] };
    expect(list.items[0].reads).toEqual({ read: 1, total: 6 });
  });
});
