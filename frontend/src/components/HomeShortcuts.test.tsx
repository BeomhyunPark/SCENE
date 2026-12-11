import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { shortcutsKey } from "./homeShortcuts";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const USER = localUsers[0].userId;

async function openHome() {
  await login({ userId: USER });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}`]}>
      <App />
    </MemoryRouter>,
  );
  return screen.findByRole("navigation", { name: "바로가기" }, WAIT);
}

/** 행사 홈 바로가기 (#1118): each operator picks their own screens, kept in this browser under their id. */
describe("event home shortcuts", () => {
  beforeEach(() => localStorage.clear());

  it("shows only an add button when nothing is picked", async () => {
    const row = await openHome();
    expect(within(row).getByRole("button", { name: "바로가기 추가" })).toBeInTheDocument();
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
  });

  it("saves the picks in menu order under the operator's id and links to each screen", async () => {
    const row = await openHome();
    fireEvent.click(within(row).getByRole("button", { name: "바로가기 추가" }));
    const dialog = await screen.findByRole("dialog", { name: "바로가기" });
    // Ticked out of order: the row still follows the menu.
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "조 편성" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "명찰" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "현장 운영" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));

    const links = within(row).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["명찰", "현장 운영", "조 편성"]);
    expect(links[0]).toHaveAttribute("href", `/events/${EVENT}/participants/name-tags`);
    expect(JSON.parse(localStorage.getItem(shortcutsKey(USER))!)).toEqual(["nameTags", "field", "groups"]);
  });

  it("reads the saved picks back and lets no more than six be ticked", async () => {
    localStorage.setItem(shortcutsKey(USER), JSON.stringify(["notices", "unknown", "schedule"]));
    const row = await openHome();
    expect(within(row).getAllByRole("link").map((link) => link.textContent)).toEqual(["일정표", "공지"]);

    fireEvent.click(within(row).getByRole("button", { name: "편집" }));
    const dialog = await screen.findByRole("dialog", { name: "바로가기" });
    for (const name of ["알림", "준비 업무", "참가 현황", "명찰"]) fireEvent.click(within(dialog).getByRole("checkbox", { name }));
    expect(within(dialog).getByRole("checkbox", { name: "숙소" })).toBeDisabled();
    expect(within(dialog).getByRole("checkbox", { name: "공지" })).toBeEnabled();
  });

  it("keeps another operator's picks apart", async () => {
    localStorage.setItem(shortcutsKey("someone-else"), JSON.stringify(["field"]));
    const row = await openHome();
    expect(within(row).getByRole("button", { name: "바로가기 추가" })).toBeInTheDocument();
  });
});
