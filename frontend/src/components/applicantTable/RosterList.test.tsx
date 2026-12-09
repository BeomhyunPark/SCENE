import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";

const PATH = `/events/${localEvent.eventId}/participants`;

function openApp() {
  return render(
    <MemoryRouter initialEntries={[PATH]}>
      <App />
    </MemoryRouter>,
  );
}

describe("명단 보기 방식 (#842)", () => {
  afterEach(() => localStorage.clear());

  it("switches between the sheet and a list that shares the search, and remembers the choice", async () => {
    seedDemoRoster(20);
    await login({ userId: localUsers[0].userId });
    const first = openApp();

    await screen.findByRole("grid", { name: "신청자 명단" });
    const layout = screen.getByRole("radiogroup", { name: "보기 방식" });
    expect(within(layout).getByRole("radio", { name: "스프레드시트로 보기" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(within(layout).getByRole("radio", { name: "목록으로 보기" }));
    expect(screen.queryByRole("grid", { name: "신청자 명단" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "줄 간격" })).not.toBeInTheDocument();
    const list = screen.getByRole("list", { name: "신청자 목록" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(20);

    // The search above the table narrows the list too.
    const name = within(items[0]).getByRole("link").textContent!.replace(/^\d+\s+/, "");
    fireEvent.change(screen.getByRole("searchbox", { name: "이름, 연락처, 소속, 메모 검색" }), { target: { value: name } });
    const narrowed = within(screen.getByRole("list", { name: "신청자 목록" })).getAllByRole("listitem");
    expect(narrowed.length).toBeLessThan(20);
    expect(narrowed[0]).toHaveTextContent(name);

    first.unmount();
    openApp();
    expect(await screen.findByRole("list", { name: "신청자 목록" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "목록으로 보기" })).toHaveAttribute("aria-checked", "true");
  });
});
