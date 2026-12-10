import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent } from "../api/events";
import { createForm, putSetup, type FormSetup } from "../api/forms";
import { login } from "../api/session";
import { localSpace, localUsers } from "../mocks/fixtures/seed";
import { checkedInCount, seedCheckIn, seededParticipants } from "../mocks/checkInStore";
import { eventFormDetail, markSubmitted } from "../mocks/formStore";
import { eventById, operatorRequests } from "../mocks/operatorStore";
import { revokePermissions } from "../mocks/taskStore";
import { fitSchedule } from "./formBuilder/fitSchedule";

const ARRIVE = { breakfast: false, lunch: false, dinner: true, worship: true };
const FULL = { breakfast: true, lunch: true, dinner: true, worship: true };
const LEAVE = { breakfast: true, lunch: false, dinner: false, worship: false };

const SETUP: FormSetup = {
  gender: true,
  middleGroup: false,
  cell: false,
  middleGroups: [],
  cells: [],
  attendance: { partial: true, worshipOnly: false, mode: "RANGE", noLodging: true },
  schedule: [ARRIVE, FULL, LEAVE],
  transport: { groupBus: true, worshipShuttle: false, car: true, publicTransit: true, support: false, partialByTime: true },
};

async function retreat(): Promise<string> {
  await login({ userId: localUsers[0].userId });
  const event = await createEvent(localSpace.spaceId, {
    name: "겨울 수련회",
    startDate: "2027-01-22",
    endDate: "2027-01-24",
    place: "양평",
  });
  return event.eventId;
}

function openSettings(eventId: string) {
  return render(
    <MemoryRouter initialEntries={[`/events/${eventId}/settings`]}>
      <App />
    </MemoryRouter>,
  );
}

function pick(id: string, value: string) {
  fireEvent.change(document.getElementById(`${id}-picker`)!, { target: { value } });
}

describe("event settings: 행사 정보 (DEC-092)", () => {
  it("moves the period and place, and the form setup follows", async () => {
    const eventId = await retreat();
    const form = await createForm(eventId);
    await putSetup(eventId, form.formId, SETUP);
    openSettings(eventId);

    const place = await screen.findByLabelText("장소", {}, { timeout: 4000 });
    expect(place).toHaveValue("양평");
    expect(await screen.findByRole("button", { name: "저장" })).toBeDisabled();

    // A start past the end moves the whole period and keeps three days.
    pick("event-info-start", "2027-02-26");
    expect(screen.getByLabelText("종료일")).toHaveValue("2027. 2. 28");
    fireEvent.change(place, { target: { value: "  양평 수양관 " } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    const sent = operatorRequests.filter((request) => request.method === "PATCH").at(-1);
    expect(sent?.body).toEqual({ startDate: "2027-02-26", endDate: "2027-02-28", place: "양평 수양관" });
    expect(eventById(eventId)).toMatchObject({ startDate: "2027-02-26", endDate: "2027-02-28", place: "양평 수양관" });
    expect(eventFormDetail(eventId)?.setup).toMatchObject({
      generatedFor: { startDate: "2027-02-26", endDate: "2027-02-28" },
      schedule: [ARRIVE, FULL, LEAVE],
    });
    expect(screen.getByLabelText("장소")).toHaveValue("양평 수양관");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });

  it("fits a longer period's day table and refuses a new period once an application is in", async () => {
    const eventId = await retreat();
    const form = await createForm(eventId);
    await putSetup(eventId, form.formId, SETUP);
    openSettings(eventId);

    await screen.findByRole("button", { name: "저장" }, { timeout: 4000 });
    pick("event-info-end", "2027-01-25");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventFormDetail(eventId)?.setup?.schedule).toEqual([ARRIVE, FULL, FULL, LEAVE]);

    markSubmitted(eventId, form.formId);
    pick("event-info-end", "2027-01-26");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("신청이 들어와서 기간을 바꿀 수 없어요.");
    expect(eventById(eventId)?.endDate).toBe("2027-01-25");
    // The card reads the lock again and offers the date shift instead of a new end date (#916).
    expect(await screen.findByRole("button", { name: "날짜 옮기기" })).toBeDisabled();
    expect(screen.getByLabelText("종료일")).toBeDisabled();

    // The place still changes.
    fireEvent.change(screen.getByLabelText("장소"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(eventId)?.place).toBeNull();
  });

  it("moves a locked event to a new start date of the same length after a confirm (#916)", async () => {
    const eventId = await retreat();
    const form = await createForm(eventId);
    await putSetup(eventId, form.formId, SETUP);
    markSubmitted(eventId, form.formId);
    openSettings(eventId);

    const move = await screen.findByRole("button", { name: "날짜 옮기기" }, { timeout: 4000 });
    expect(move).toBeDisabled();
    expect(screen.queryByLabelText("종료일 선택")).not.toBeInTheDocument();
    pick("event-info-start", "2027-02-26");
    expect(screen.getByLabelText("종료일")).toHaveValue("2027. 2. 28");
    // The place save stays for the place alone.
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    fireEvent.click(move);

    const dialog = await screen.findByRole("dialog", { name: "날짜 옮기기" });
    expect(dialog).toHaveTextContent("1월 22일 (금) ~ 1월 24일 (일)→ 2월 26일 (금) ~ 2월 28일 (일)");
    expect(dialog).toHaveTextContent("일정·신청 답이 함께 옮겨지고 참가자에게 알림이 가요.");
    expect(dialog).not.toHaveTextContent("체크인");
    const go = within(dialog).getByRole("button", { name: "옮기기" });
    await waitFor(() => expect(go).toBeEnabled());
    fireEvent.click(go);

    expect(await screen.findByRole("status")).toHaveTextContent("날짜를 옮겼어요.");
    const sent = operatorRequests.filter((request) => request.method === "POST").at(-1);
    expect(sent).toMatchObject({ url: `/api/v1/operator/events/${eventId}/shift-dates`, body: { startDate: "2027-02-26", confirmCheckInReset: false } });
    expect(eventById(eventId)).toMatchObject({ startDate: "2027-02-26", endDate: "2027-02-28" });
    expect(eventFormDetail(eventId)?.setup).toMatchObject({
      generatedFor: { startDate: "2027-02-26", endDate: "2027-02-28" },
      schedule: [ARRIVE, FULL, LEAVE],
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "날짜 옮기기" })).toBeDisabled();
  });

  it("says how many check-ins are cancelled and cancels them with the move", async () => {
    const eventId = await retreat();
    const form = await createForm(eventId);
    await putSetup(eventId, form.formId, SETUP);
    markSubmitted(eventId, form.formId);
    seedCheckIn(eventId, seededParticipants()[0].participantId);
    openSettings(eventId);

    await screen.findByRole("button", { name: "날짜 옮기기" }, { timeout: 4000 });
    pick("event-info-start", "2027-02-26");
    fireEvent.click(screen.getByRole("button", { name: "날짜 옮기기" }));
    const dialog = await screen.findByRole("dialog", { name: "날짜 옮기기" });
    const go = within(dialog).getByRole("button", { name: "옮기기" });
    await waitFor(() => expect(go).toBeEnabled());
    // The mock's summary does not count this seeded person, so the server's answer brings the count:
    // the first click is refused with CONFIRMATION_REQUIRED and the dialog asks once more.
    fireEvent.click(go);
    expect(await within(dialog).findByText("체크인 1명이 취소돼요.")).toBeInTheDocument();
    expect(eventById(eventId)?.startDate).toBe("2027-01-22");
    fireEvent.click(within(dialog).getByRole("button", { name: "옮기기" }));

    expect(await screen.findByRole("status")).toHaveTextContent("날짜를 옮겼어요.");
    const sent = operatorRequests.filter((request) => request.method === "POST").at(-1);
    expect(sent?.body).toEqual({ startDate: "2027-02-26", confirmCheckInReset: true });
    expect(eventById(eventId)?.startDate).toBe("2027-02-26");
    expect(checkedInCount(eventId)).toBe(0);
  });

  it("shows the period and place as text with a one-line notice to an operator without EVENT_UPDATE", async () => {
    const eventId = await retreat();
    revokePermissions(eventId, localUsers[0].userId, ["EVENT_UPDATE"]);
    openSettings(eventId);
    expect(await screen.findByText("행사 정보를 바꿀 권한이 없어요.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByLabelText("장소")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "저장" })).not.toBeInTheDocument();
    expect(screen.getByText("장소").closest("div")).toHaveTextContent("장소");
  });
});

describe("fitSchedule", () => {
  it("keeps the first and last day and copies the last middle day", () => {
    expect(fitSchedule([ARRIVE, FULL, LEAVE], 3)).toEqual([ARRIVE, FULL, LEAVE]);
    expect(fitSchedule([ARRIVE, FULL, LEAVE], 5)).toEqual([ARRIVE, FULL, FULL, FULL, LEAVE]);
    expect(fitSchedule([ARRIVE, FULL, LEAVE], 2)).toEqual([ARRIVE, LEAVE]);
    expect(fitSchedule([ARRIVE, LEAVE], 3)).toEqual([ARRIVE, FULL, LEAVE]);
    expect(fitSchedule(undefined, 1)).toEqual([{ breakfast: false, lunch: true, dinner: true, worship: true }]);
  });
});
