import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { operatorRequests, setLifecycle } from "../mocks/operatorStore";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { addOperator as seedOperator } from "../mocks/taskStore";
import { chooseOption, optionLabels, selectValue } from "../test/select";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const MANAGER = localUsers[1].userId;
const MEMBER = localUsers[4];
const ADD_PATH = `/api/v1/operator/events/${EVENT}/operators`;

function openApp() {
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/operators`]}>
      <App />
    </MemoryRouter>,
  );
}

/** Opens the "운영 멤버 추가" dialog, which starts on the organization member way (#494). */
async function addSection() {
  fireEvent.click(await screen.findByRole("button", { name: "멤버 추가" }));
  const dialog = await screen.findByRole("dialog", { name: "운영 멤버 추가" });
  expect(within(dialog).getByRole("radio", { name: "조직 멤버 추가" })).toBeChecked();
  return dialog;
}

function operatorsRegion() {
  return screen.getByRole("region", { name: "운영 멤버" });
}

function postFails(status: number, code: string, errors?: { field: string }[]) {
  server.use(http.post(ADD_PATH, () => problem(status, code, { detail: "hidden", errors })));
}

describe("event owner adds organization members (#363)", () => {
  it("lists only members who are not operators yet and adds one as STAFF", async () => {
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    const member = await within(section).findByLabelText("조직 멤버");
    expect(optionLabels(member)).toEqual(["Local member"]);
    expect(selectValue(within(section).getByLabelText("역할"))).toBe("STAFF");
    expect(within(section).getByLabelText("역할")).toHaveTextContent("Staff");

    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    const operators = operatorsRegion();
    expect(await within(operators).findByRole("status")).toHaveTextContent("Local member님을 Staff 역할로 추가했어요.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const row = (await within(operators).findByText("Local member")).closest("li");
    expect(row).toHaveTextContent("Staff");
    expect(within(operators).getByText("4명")).toBeInTheDocument();
    expect(operatorRequests.find((request) => request.method === "POST" && request.url === ADD_PATH)?.body).toEqual({
      userId: MEMBER.userId,
      role: "STAFF",
    });
    const again = await addSection();
    expect(await within(again).findByText("추가할 수 있는 조직 멤버가 없어요. 모두 이 행사의 운영 멤버예요.")).toBeInTheDocument();
    expect(within(again).getByRole("button", { name: "운영 멤버로 추가" })).toBeDisabled();
  });

  it("says in one line what MANAGER and STAFF do by default (DEC-079 Follow-up 2026-11-20)", async () => {
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    const role = await within(section).findByLabelText("역할");
    expect(role).toHaveAccessibleDescription(
      "Manager: 행사 시작·종료, 운영 멤버 관리, 같은 조 피하기만 빼고 모두 할 수 있어요 · Staff: 체크인과 보기만 할 수 있어요",
    );
  });

  it("adds a member as MANAGER", async () => {
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    chooseOption(await within(section).findByLabelText("역할"), "MANAGER");
    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    const operators = screen.getByRole("region", { name: "운영 멤버" });
    const row = (await within(operators).findByText("Local member")).closest("li");
    expect(row).toHaveTextContent("Manager");
  });

  it("is hidden from a non-owner, who never reads the member list", async () => {
    await login({ userId: MANAGER });
    openApp();

    expect(await screen.findByText("Local owner")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "멤버 추가" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "운영 멤버로 추가" })).not.toBeInTheDocument();
    expect(operatorRequests.some((request) => request.url.includes("/members"))).toBe(false);
  });

  it("says when every member is already an operator", async () => {
    seedOperator(EVENT, MEMBER.userId, MEMBER.displayName, "STAFF");
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    expect(await within(section).findByText("추가할 수 있는 조직 멤버가 없어요. 모두 이 행사의 운영 멤버예요.")).toBeInTheDocument();
    expect(within(section).queryByLabelText("조직 멤버")).not.toBeInTheDocument();
  });

  it("explains an already-operator conflict and refreshes the list", async () => {
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    await within(section).findByLabelText("조직 멤버");
    // Someone else adds the member after the list loaded.
    seedOperator(EVENT, MEMBER.userId, MEMBER.displayName, "MANAGER");
    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    expect(await within(section).findByRole("alert")).toHaveTextContent("이미 이 행사의 운영 멤버예요.");
    const operators = screen.getByRole("region", { name: "운영 멤버" });
    expect(await within(operators).findByText("Local member")).toBeInTheDocument();
    expect(await within(section).findByText("추가할 수 있는 조직 멤버가 없어요. 모두 이 행사의 운영 멤버예요.")).toBeInTheDocument();
  });

  it("explains a target who is no longer a member", async () => {
    postFails(404, "RESOURCE_NOT_FOUND");
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    await within(section).findByLabelText("조직 멤버");
    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    expect(await within(section).findByRole("alert")).toHaveTextContent(
      "조직 멤버가 아니라서 추가할 수 없어요. 멤버 목록을 새로 불러왔어요.",
    );
  });

  it("explains an archived event", async () => {
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    await within(section).findByLabelText("조직 멤버");
    setLifecycle(EVENT, "ARCHIVED", 3);
    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    expect(await within(section).findByRole("alert")).toHaveTextContent("보관한 행사에는 운영 멤버를 추가할 수 없어요.");
  });

  it("does not offer the add on an archived event", async () => {
    setLifecycle(EVENT, "ARCHIVED", 3);
    await login({ userId: OWNER });
    openApp();

    const operators = await screen.findByRole("region", { name: "운영 멤버" });
    expect(
      await within(operators).findByText(
        "보관한 행사에는 운영 멤버를 추가할 수 없어요. 역할은 바꿀 수 없고, 멤버를 빼는 것만 할 수 있어요.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "멤버 추가" })).not.toBeInTheDocument();
  });

  it("explains a forbidden add", async () => {
    postFails(403, "FORBIDDEN");
    await login({ userId: OWNER });
    openApp();

    const section = await addSection();
    await within(section).findByLabelText("조직 멤버");
    fireEvent.click(within(section).getByRole("button", { name: "운영 멤버로 추가" }));

    expect(await within(section).findByRole("alert")).toHaveTextContent("운영 멤버를 추가할 권한이 없어요.");
  });

  it("keeps the outsider invitation as the other way in the same dialog", async () => {
    await login({ userId: OWNER });
    openApp();

    const dialog = await addSection();
    fireEvent.click(within(dialog).getByRole("radio", { name: "외부 협력자 초대" }));
    expect(within(dialog).getByText(/같은 이메일로 로그인하면 운영 멤버가 돼요/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("이메일")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("조직 멤버")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "초대 메일 보내기" })).toBeInTheDocument();
    // The role picker and its summary appear once for either way (DEC-079 Follow-up).
    expect(within(dialog).getAllByLabelText("역할")).toHaveLength(1);
    expect(within(dialog).getByLabelText("역할")).toHaveAccessibleDescription(/^Manager: .* · Staff: /);
  });

  it("closes with Escape and returns focus to the add button", async () => {
    await login({ userId: OWNER });
    openApp();

    const opener = await screen.findByRole("button", { name: "멤버 추가" });
    opener.focus();
    const dialog = await addSection();
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});
