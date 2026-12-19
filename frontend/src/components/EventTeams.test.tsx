import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createTask, placeOperator, setOperatorTeam } from "../mocks/taskStore";
import { addTeam, teamBoard } from "../mocks/teamStore";
import { createScheduleItem, readScheduleBoard, setScheduleItemTeams } from "../mocks/scheduleStore";
import { chooseOption } from "../test/select";
import { createOperatorNotice, listOperatorNotices } from "../mocks/noticeStore";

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

  it("offers team names to tap, but makes no team until the OWNER adds one", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    broadcastTeam();
    openApp(`/events/${EVENT}/operators`);
    fireEvent.click(await screen.findByRole("button", { name: "팀 추가" }, { timeout: 4000 }));
    const add = await screen.findByRole("dialog", { name: "팀 추가" });
    const names = within(add).getByRole("group", { name: "팀 이름 제안" });
    expect(within(names).queryByRole("button", { name: "방송팀" })).not.toBeInTheDocument();
    fireEvent.click(within(names).getByRole("button", { name: "찬양팀" }));
    expect(within(add).getByLabelText("팀 이름")).toHaveValue("찬양팀");
    fireEvent.change(within(add).getByLabelText("팀 이름"), { target: { value: "새가족팀" } });
    fireEvent.click(within(add).getByRole("button", { name: "추가" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "팀 추가" })).not.toBeInTheDocument());
    expect(await screen.findByText("새가족팀")).toBeInTheDocument();
    expect(teamBoard(EVENT, OWNER).items.map((team) => team.name)).toEqual(["방송팀", "새가족팀"]);
  });

  it("lets the OWNER add a team and invite a STAFF into it", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    openApp(`/events/${EVENT}/operators`);
    fireEvent.click(await screen.findByRole("button", { name: "팀 추가" }, { timeout: 4000 }));
    const add = await screen.findByRole("dialog", { name: "팀 추가" });
    fireEvent.change(within(add).getByLabelText("팀 이름"), { target: { value: "찬양팀" } });
    fireEvent.click(within(add).getByRole("button", { name: "추가" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "팀 추가" })).not.toBeInTheDocument());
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

  it("shows a team STAFF only the schedule items shared with their team, without their notes", async () => {
    const teamId = broadcastTeam();
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    const add = (title: string, startTime: string) => {
      const result = createScheduleItem(EVENT, OWNER, {
        day: 1,
        startTime,
        title,
        place: "대강당",
        description: "1부 찬양 20분",
        category: "WORSHIP",
        audience: [{ type: "ALL" }],
        publish: false,
        confirmOtherChanges: false,
        notify: false,
      }) as { body: { item: { itemId: string } } };
      return result.body.item.itemId;
    };
    const shared = add("저녁 집회", "19:30");
    add("조장 모임", "21:40");
    setScheduleItemTeams(EVENT, shared, OWNER, { teamIds: [teamId] });
    setOperatorTeam(EVENT, STAFF, teamId);
    await login({ userId: STAFF });
    openApp(`/events/${EVENT}/schedule?day=1`);
    expect((await screen.findAllByText("저녁 집회", {}, { timeout: 4000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText("조장 모임")).not.toBeInTheDocument();
    expect(screen.queryByText(/1부 찬양/)).not.toBeInTheDocument();
    expect(screen.queryByText(/공개하면 참가자/)).not.toBeInTheDocument();
  });

  it("lets the 준비팀 share a saved item with a team in one tap", async () => {
    broadcastTeam();
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    const result = createScheduleItem(EVENT, OWNER, {
      day: 1,
      startTime: "19:30",
      title: "저녁 집회",
      category: "WORSHIP",
      audience: [{ type: "ALL" }],
      publish: false,
      confirmOtherChanges: false,
      notify: false,
    }) as { body: { item: { itemId: string } } };
    const itemId = result.body.item.itemId;
    openApp(`/events/${EVENT}/schedule/${itemId}`);
    fireEvent.click(await screen.findByRole("checkbox", { name: "방송팀" }, { timeout: 4000 }));
    await waitFor(() => {
      const board = readScheduleBoard(EVENT, OWNER) as { items: { itemId: string; teamIds?: string[] }[] };
      expect(board.items.find((item) => item.itemId === itemId)?.teamIds).toHaveLength(1);
    });
  });

  it("invites into 미배정 by default, and moves someone into the 준비팀 as a Manager", async () => {
    broadcastTeam();
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    placeOperator(EVENT, STAFF, null, true);
    openApp(`/events/${EVENT}/operators`);
    fireEvent.click(await screen.findByRole("button", { name: "멤버 추가" }, { timeout: 4000 }));
    const dialog = await screen.findByRole("dialog", { name: "운영 멤버 추가" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "외부 협력자 초대" }));
    fireEvent.change(within(dialog).getByLabelText("이메일"), { target: { value: "new@example.com" } });
    expect(within(dialog).queryByLabelText("역할")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "초대 메일 보내기" }));
    const pending = await screen.findByRole("list", { name: "대기 중인 초대" }, { timeout: 4000 });
    await waitFor(() => expect(within(pending).getByText("미배정")).toBeInTheDocument());

    const name = localUsers[2].displayName;
    fireEvent.click(await screen.findByRole("button", { name: `${name} 메뉴` }));
    expect(screen.queryByRole("menuitem", { name: "권한" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "팀 바꾸기" }));
    const move = await screen.findByRole("dialog", { name: `${name}님 팀` });
    chooseOption(within(move).getByLabelText("팀"), "MANAGER");
    fireEvent.click(within(move).getByRole("button", { name: "팀 바꾸기" }));
    expect(await screen.findByText(`${name}님을 준비팀 · Manager로 옮겼어요.`)).toBeInTheDocument();
  });

  it("shows someone in 미배정 only the event's 홈 and 알림", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    placeOperator(EVENT, STAFF, null, true);
    await login({ userId: STAFF });
    openApp(`/events/${EVENT}`);
    expect(await screen.findByText("팀 배정 전이에요.", {}, { timeout: 4000 })).toBeInTheDocument();
    const nav = screen.getAllByRole("navigation")[0];
    expect(within(nav).queryByRole("link", { name: /준비 업무|일정표|공지|운영 멤버|참가 현황/ })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /알림/ })).toBeInTheDocument();
  });

  const teamTitles = () =>
    ((listOperatorNotices(EVENT, STAFF, new URLSearchParams()) as { items: { title: string }[] }).items ?? []).map(
      (item) => item.title,
    );

  it("lets the 준비팀 pick the teams that read a notice, and a team reads only those", async () => {
    const teamId = broadcastTeam();
    await login({ userId: OWNER });
    await setFeature(EVENT, "teams", true);
    setOperatorTeam(EVENT, STAFF, teamId);
    openApp(`/events/${EVENT}/notices/new`);
    fireEvent.change(await screen.findByLabelText("제목", {}, { timeout: 4000 }), { target: { value: "집회 순서" } });
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: "찬양 20분" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: "방송팀" }, { timeout: 4000 }));
    fireEvent.click(screen.getByRole("button", { name: "발행" }));
    expect(await screen.findByRole("status", {}, { timeout: 4000 })).toHaveTextContent("발행했어요.");
    expect(teamTitles()).toEqual(["집회 순서"]);
    createOperatorNotice(EVENT, OWNER, { title: "숙소 계약", body: "본문", audience: [{ type: "STAFF" }], publish: true });
    expect(teamTitles()).toEqual(["집회 순서"]);
  });
});
