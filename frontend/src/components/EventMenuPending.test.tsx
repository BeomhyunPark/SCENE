import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { localEvent } from "../mocks/fixtures/seed";

/** Opens an address the way a typed or saved link would; the sidebar no longer offers it (#495). */
function GoTo({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(to)}>
      주소로 열기
    </button>
  );
}

describe("event sidebar pending menus", () => {
  it("shows 기능 더하기 in the event menu and opens it from the old 다른 기능 시작 address (#1006)", async () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
        <GoTo to={`/events/${localEvent.eventId}/areas`} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
    fireEvent.click(await screen.findByRole("link", { name: /Local event/ }));
    await screen.findAllByRole("link", { name: "현장 운영" });
    expect(screen.getAllByRole("link", { name: "기능 더하기" })[0]).toHaveAttribute(
      "href",
      `/events/${localEvent.eventId}/features`,
    );
    fireEvent.click(screen.getByRole("button", { name: "주소로 열기" }));
    expect(await screen.findByRole("heading", { level: 1, name: "기능 더하기" })).toBeInTheDocument();
  });

  it("opens the 현장 운영 check-in screen inside the event", async () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
    fireEvent.click(await screen.findByRole("link", { name: /Local event/ }));
    // The sidebar; the phone bottom bar repeats 현장 운영 and jsdom shows both.
    const sidebar = async () => within(await screen.findByRole("navigation", { name: "운영 메뉴" }));
    // Only the event sidebar has 현장 운영 (#376), so wait for the event to open.
    await screen.findAllByRole("link", { name: "현장 운영" });
    fireEvent.click((await sidebar()).getByRole("link", { name: "현장 운영" }));
    expect(await screen.findByLabelText("이름 또는 전화 끝 4자리")).toBeInTheDocument();
    expect((await sidebar()).getByRole("link", { name: "현장 운영" })).toHaveAttribute("aria-current", "page");
    expect((await sidebar()).getByRole("link", { name: "현장 운영" })).toHaveAttribute(
      "href",
      `/events/${localEvent.eventId}/field`,
    );
  });
});
