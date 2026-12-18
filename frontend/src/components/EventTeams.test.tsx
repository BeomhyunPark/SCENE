import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createTask, setOperatorTeam } from "../mocks/taskStore";
import { addTeam, teamBoard } from "../mocks/teamStore";
import { chooseOption } from "../test/select";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const STAFF = localUsers[2].userId;

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function broadcastTeam(): string {
  const team = addTeam(EVENT, "방송팀");
  if (typeof team === "string") throw new Error(team);
  return team.teamId;
}

describe("팀 (#1273)", () => {
  it("shows the 준비팀 each team as one line, and opens its tasks only on a tap", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    const teamId = broadcastTeam();
    createTask(EVENT, OWNER, { title: "송출 점검", teamId });
    createTask(EVENT, OWNER, { title: "자막 준비", teamId });
    openApp(`/events/${EVENT}/tasks`);
    const line = await screen.findByRole("button", { name: /방송팀/ }, { timeout: 4000 });
    expect(line).toHaveTextContent("0/2");
    expect(screen.queryByText("송출 점검")).not.toBeInTheDocument();
    fireEvent.click(line);
    expect(await screen.findByText("송출 점검")).toBeInTheDocument();
  });

  it("gives a team STAFF their team's tasks only, with no other preparation menu", async () => {
    const teamId = broadcastTeam();
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    createTask(EVENT, OWNER, { title: "송출 점검", teamId });
    setOperatorTeam(EVENT, STAFF, teamId);
    await login({ userId: STAFF });
    openApp(`/events/${EVENT}/tasks`);
    expect(await screen.findByRole("link", { name: /송출 점검/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /안내문 출력/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /방송팀/ })).not.toBeInTheDocument();
    const nav = screen.getAllByRole("navigation")[0];
    expect(within(nav).queryByRole("link", { name: /참가자|조 편성|숙소/ })).not.toBeInTheDocument();
  });

  it("lets the OWNER add a team and invite a STAFF into it", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    openApp(`/events/${EVENT}/operators`);
    fireEvent.click(await screen.findByRole("button", { name: "팀 추가" }, { timeout: 4000 }));
    const add = await screen.findByRole("dialog", { name: "팀 추가" });
    fireEvent.change(within(add).getByLabelText("팀 이름"), { target: { value: "찬양팀" } });
    fireEvent.click(within(add).getByRole("button", { name: "추가" }));
    expect(await screen.findByText("찬양팀")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "멤버 추가" }));
    const dialog = await screen.findByRole("dialog", { name: "운영 멤버 추가" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "외부 협력자 초대" }));
    fireEvent.change(within(dialog).getByLabelText("이메일"), { target: { value: "leader@example.com" } });
    chooseOption(within(dialog).getByLabelText("팀"), teamBoard(EVENT, OWNER).items[0].teamId);
    fireEvent.click(within(dialog).getByRole("button", { name: "초대 메일 보내기" }));
    const pending = await screen.findByRole("list", { name: "대기 중인 초대" }, { timeout: 4000 });
    await waitFor(() => expect(within(pending).getByText("Staff · 찬양팀")).toBeInTheDocument());
  });
});
