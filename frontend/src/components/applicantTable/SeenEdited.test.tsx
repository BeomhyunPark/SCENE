import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { reviseApplication, tableApplications } from "../../mocks/participantStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PATH = `/events/${EVENT}/participants`;

function openApp() {
  return render(
    <MemoryRouter initialEntries={[PATH]}>
      <App />
    </MemoryRouter>,
  );
}

function editedCount(grid: HTMLElement): number {
  return grid.querySelectorAll(".roster__tag--edited").length;
}

describe("수정됨 per operator (#844)", () => {
  it("goes away once the operator opens the application, and comes back after the next edit", async () => {
    const { fields } = seedDemoRoster(3);
    const age = fields.find((field) => field.label === "나이")!;
    const person = tableApplications(EVENT)[0];
    reviseApplication(EVENT, person.applicationId, { [age.fieldId]: { number: 70 } });
    await login({ userId: OWNER });
    const view = openApp();
    let grid = await screen.findByRole("grid", { name: "신청자 명단" });
    await waitFor(() => expect(editedCount(grid)).toBe(1));

    const tag = grid.querySelector(".roster__tag--edited")!;
    fireEvent.click(within(tag.closest("td")!).getByRole("link"));
    await screen.findByText(/^70/);
    fireEvent.click(screen.getByRole("link", { name: "신청자 목록" }));
    grid = await screen.findByRole("grid", { name: "신청자 명단" });
    expect(editedCount(grid)).toBe(0);

    const current = tableApplications(EVENT).find((row) => row.participantId === person.participantId)!;
    reviseApplication(EVENT, current.applicationId, { [age.fieldId]: { number: 71 } });
    view.unmount();
    openApp();
    grid = await screen.findByRole("grid", { name: "신청자 명단" });
    await waitFor(() => expect(editedCount(grid)).toBe(1));
  });
});
