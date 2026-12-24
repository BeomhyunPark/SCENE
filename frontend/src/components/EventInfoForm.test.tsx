import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent } from "../api/events";
import { turnOnFeature } from "../api/eventFeatures";
import { createForm } from "../api/forms";
import { login } from "../api/session";
import { localSpace, localUsers } from "../mocks/fixtures/seed";
import { markSubmitted } from "../mocks/formStore";
import { eventById } from "../mocks/operatorStore";
import { eventOverviews } from "../mocks/handlers/eventOverview";
import { chooseOption } from "../test/select";

function pick(id: string, value: string) {
  fireEvent.change(document.getElementById(`${id}-picker`)!, { target: { value } });
}

/** An event made without dates and a form that already has an application (#907). */
async function appliedWithoutDates(): Promise<string> {
  await login({ userId: localUsers[0].userId });
  const event = await createEvent(localSpace.spaceId, { name: "날짜 없는 행사" });
  const form = await createForm(event.eventId);
  markSubmitted(event.eventId, form.formId);
  return event.eventId;
}

describe("행사 정보: 처음 정하는 기간 (#907)", () => {
  it("saves the first dates even though an application is in, and locks them after that", async () => {
    const eventId = await appliedWithoutDates();
    render(
      <MemoryRouter initialEntries={[`/events/${eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("button", { name: "저장" }, { timeout: 4000 });
    pick("event-info-start", "2027-03-05");
    pick("event-info-end", "2027-03-07");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(eventId)).toMatchObject({ startDate: "2027-03-05", endDate: "2027-03-07" });

    // From now on the period keeps its length: only the whole period moves (#916).
    expect(await screen.findByRole("button", { name: "날짜 옮기기" }, { timeout: 4000 })).toBeDisabled();
    expect(screen.getByLabelText("종료일")).toBeDisabled();
    expect(document.getElementById("event-info-end-picker")).toBeNull();
    expect(eventById(eventId)?.endDate).toBe("2027-03-07");
  });
});

describe("행사 정보: 목적·대상·예산 (#1208)", () => {
  it("shows what was saved and saves a change with the same 저장", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, { name: "개요 행사" });
    eventOverviews.set(event.eventId, { purpose: "새가족 정착", audience: null, budgetWon: 3_000_000 });
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const budget = await screen.findByRole("textbox", { name: "예산" }, { timeout: 4000 });
    expect(await screen.findByDisplayValue("새가족 정착")).toBeInTheDocument();
    expect(budget).toHaveValue("300");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox", { name: "대상" }), { target: { value: "청년부" } });
    fireEvent.change(budget, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventOverviews.get(event.eventId)).toEqual({ purpose: "새가족 정착", audience: "청년부", budgetWon: null });
  });
});

describe("행사 정보: 시간대 (DEC-131)", () => {
  it("starts in Seoul and saves another zone with the same 저장", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, {
      name: "캄보디아 비전트립",
      eventType: "VISION_TRIP",
      startDate: "2027-01-20",
      endDate: "2027-01-27",
    });
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const zone = await screen.findByRole("combobox", { name: "시간대" }, { timeout: 4000 });
    expect(zone).toHaveValue("한국");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();

    // Typed with a slip, as people do (#1415).
    fireEvent.focus(zone);
    fireEvent.change(zone, { target: { value: "캄보디어" } });
    const option = screen.getByRole("option", { name: /캄보디아/ });
    expect(option).toHaveTextContent("2시간 느림");
    fireEvent.click(option);
    expect(zone).toHaveValue("캄보디아");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(event.eventId)?.timeZone).toBe("Asia/Phnom_Penh");
    expect(eventById(event.eventId)).toMatchObject({ startDate: "2027-01-20", endDate: "2027-01-27" });
  });
});

describe("행사 정보: 행사명 (#1279)", () => {
  it("saves a new name with the same 저장 and refuses an empty one", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, { name: "이름 바꿀 행사" });
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const name = await screen.findByLabelText("행사명", undefined, { timeout: 4000 });
    expect(name).toHaveValue("이름 바꿀 행사");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();

    fireEvent.change(name, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("행사명을 입력해 주세요.");
    expect(eventById(event.eventId)?.name).toBe("이름 바꿀 행사");

    fireEvent.change(name, { target: { value: "2027 겨울 수련회" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(event.eventId)?.name).toBe("2027 겨울 수련회");
  });
});

describe("행사 정보: 날마다 도착·귀가 (#1305)", () => {
  it("shows a 성경학교 its 도착·귀가 choice and saves 행사 동안 한 번 with the same 저장", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, {
      name: "여름 성경학교",
      eventType: "BIBLE_SCHOOL",
      startDate: "2027-07-20",
      endDate: "2027-07-22",
      checkInDaily: true,
    });
    await turnOnFeature(event.eventId, "checkin");
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const choice = await screen.findByRole("combobox", { name: "도착·귀가" }, { timeout: 4000 });
    expect(choice).toHaveTextContent("날마다");
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    chooseOption(choice, "once");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(event.eventId)?.checkInDaily).toBe(false);
  });

  it("keeps a 수련회 as it is: no 도착·귀가 choice", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, {
      name: "겨울 수련회",
      eventType: "RETREAT",
      startDate: "2027-02-25",
      endDate: "2027-02-27",
    });
    await turnOnFeature(event.eventId, "checkin");
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole("combobox", { name: "시간대" }, { timeout: 4000 });
    expect(screen.queryByRole("combobox", { name: "도착·귀가" })).toBeNull();
    expect(eventById(event.eventId)?.checkInDaily).toBe(false);
  });
});

describe("행사 정보: 행사 종류 (#1343)", () => {
  it("changes a kind picked by mistake, with the words and 도착·귀가 the new kind starts with", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, {
      name: "잘못 고른 행사",
      eventType: "RETREAT",
      startDate: "2027-07-20",
      endDate: "2027-07-22",
    });
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const kind = await screen.findByRole("combobox", { name: "행사 종류" }, { timeout: 4000 });
    expect(kind).toHaveTextContent("수련회");
    chooseOption(kind, "BIBLE_SCHOOL");
    expect(screen.getByRole("combobox", { name: "묶음 이름" })).toHaveTextContent("반·교사");
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status")).toHaveTextContent("저장했어요.");
    expect(eventById(event.eventId)).toMatchObject({
      eventType: "BIBLE_SCHOOL",
      checkInDaily: true,
      words: { cohort: "AGE", meeting: "WORSHIP", group: "CLASS" },
    });
  });

  it("keeps the kind once an application is in", async () => {
    await login({ userId: localUsers[0].userId });
    const event = await createEvent(localSpace.spaceId, { name: "신청 받은 행사", eventType: "CAMP" });
    const form = await createForm(event.eventId);
    markSubmitted(event.eventId, form.formId);
    render(
      <MemoryRouter initialEntries={[`/events/${event.eventId}/settings`]}>
        <App />
      </MemoryRouter>,
    );

    const kind = await screen.findByRole("combobox", { name: "행사 종류" }, { timeout: 4000 });
    await waitFor(() => expect(kind).toBeDisabled());
    expect(kind).toHaveTextContent("캠프");
  });
});
