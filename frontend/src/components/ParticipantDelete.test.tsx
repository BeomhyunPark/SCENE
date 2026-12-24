import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";
import { addOperator } from "../mocks/taskStore";
import { RETREAT, seedFourApplicants } from "../test/summarySeed";

const OWNER = localUsers[0].userId;
const MANAGER = localUsers[1].userId;

function openDetail(applicationId: string, deleted: string[] = []) {
  server.use(
    http.post("/api/v1/operator/events/:eventId/participants/:participantId/delete", ({ params }) => {
      deleted.push(String(params.participantId));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/participants/${applicationId}`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("참가자 삭제 (#1394)", () => {
  it("lets the event's Owner delete one person after asking once more", async () => {
    const { full } = seedFourApplicants().ids;
    addOperator(RETREAT, OWNER, "Local owner", "OWNER");
    await login({ userId: OWNER });
    const deleted: string[] = [];
    openDetail(full, deleted);

    fireEvent.click(await screen.findByRole("button", { name: "참가자 삭제" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("하나를 삭제할까요?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "삭제" }));
    await expect.poll(() => deleted.length).toBe(1);
    expect(await screen.findByRole("heading", { name: "참가 현황" })).toBeInTheDocument();
  });

  it("shows nothing to a Manager", async () => {
    const { full } = seedFourApplicants().ids;
    addOperator(RETREAT, OWNER, "Local owner", "OWNER");
    addOperator(RETREAT, MANAGER, "Local manager", "MANAGER");
    await login({ userId: MANAGER });
    openDetail(full);

    expect(await screen.findByRole("heading", { name: "신청 내용" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "참가자 삭제" })).not.toBeInTheDocument();
  });
});
