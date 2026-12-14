import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { createEvent, getEvent } from "../api/events";
import { setFeature } from "../api/eventFeatures";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";

function open(path = `/events/${localEvent.eventId}/features`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

/** The answers of one question: its 예·아니오 group. */
const answers = (question: string) => screen.getByRole("group", { name: question });
const row = (question: string) => screen.getByText(question).closest("li") as HTMLElement;

beforeEach(() => window.localStorage.clear());

describe("기능 더하기 질문 (#1006, #1200)", () => {
  it("asks one question per feature and shows 예 for each feature the event uses", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    await screen.findByRole("list", { name: "기능 더하기 질문" });
    for (const question of ["자고 오나요?", "식사를 준비하나요?", "차로 같이 이동하나요?", "조를 나누나요?", "현장에서 출석을 확인하나요?", "운영진끼리 할 일을 나누나요?", "끝나고 설문을 받나요?"]) {
      expect(within(answers(question)).getByRole("button", { name: "예" })).toHaveAttribute("aria-pressed", "true");
    }
    expect(within(row("자고 오나요?")).getByRole("link", { name: "숙소 열기" })).toHaveAttribute("href", `/events/${localEvent.eventId}/rooms`);
  });

  it("turns a feature off on 아니오 after asking, and back on with 예 without leaving the page", async () => {
    await login({ userId: localUsers[0].userId });
    open();
    await screen.findByRole("list", { name: "기능 더하기 질문" });
    fireEvent.click(within(answers("조를 나누나요?")).getByRole("button", { name: "아니오" }));
    const dialog = await screen.findByRole("dialog", { name: "조 편성을 끌까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "끄기" }));
    await waitFor(() => expect(within(answers("조를 나누나요?")).getByRole("button", { name: "아니오" })).toHaveAttribute("aria-pressed", "true"));
    expect((await getEvent(localEvent.eventId)).features).not.toContain("groups");
    expect(within(row("조를 나누나요?")).queryByRole("link")).toBeNull();

    fireEvent.click(within(answers("조를 나누나요?")).getByRole("button", { name: "예" }));
    expect(await within(row("조를 나누나요?")).findByRole("link", { name: "조 편성 열기" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "기능 더하기" })).toBeInTheDocument();
    expect((await getEvent(localEvent.eventId)).features).toContain("groups");
  });

  it("shows other operators the answers without buttons", async () => {
    await login({ userId: localUsers[0].userId });
    await setFeature(localEvent.eventId, "rides", false);
    await login({ userId: localUsers[1].userId });
    open();
    expect(await screen.findByText("행사 Owner만 기능을 켜고 끌 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "예" })).not.toBeInTheDocument();
    expect(within(row("차로 같이 이동하나요?")).getByText("아니오")).toBeInTheDocument();
    expect(within(row("자고 오나요?")).getByText("예")).toBeInTheDocument();
  });

  it("opens from the old 다른 기능 시작 address", async () => {
    await login({ userId: localUsers[0].userId });
    open(`/events/${localEvent.eventId}/areas`);
    expect(await screen.findByRole("heading", { level: 1, name: "기능 더하기" })).toBeInTheDocument();
  });
});

describe("새 행사는 준비 업무만 켠 채 시작한다 (#1007, DEC-127)", () => {
  it("leaves every question but 할 일 unanswered, and 아니오 on an off feature is only remembered", async () => {
    await login({ userId: localUsers[0].userId });
    const created = await createEvent(localSpace.spaceId, { name: "겨울 수련회", eventType: "RETREAT" });
    expect(created.features).toEqual(["tasks"]);
    open(`/events/${created.eventId}/features`);
    await screen.findByRole("list", { name: "기능 더하기 질문" });
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1);
    expect(within(answers("운영진끼리 할 일을 나누나요?")).getByRole("button", { name: "예" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(answers("차로 같이 이동하나요?")).getByRole("button", { name: "아니오" }));
    expect(within(answers("차로 같이 이동하나요?")).getByRole("button", { name: "아니오" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(within(answers("자고 오나요?")).getByRole("button", { name: "예" }));
    await waitFor(async () => expect((await getEvent(created.eventId)).features).toEqual(["rooms", "tasks"]));
  });
});
