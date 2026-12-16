import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { revokePermissions } from "../mocks/taskStore";
import {
  groupAssignmentLogs,
  groupContactReads,
  groupPeople,
  clearBoardSlots,
  moveAsOtherOperator,
  readParticipantGroup,
  setChosenSlots,
  renameAsOtherOperator,
  seedGroup,
  seedLargeGroupBoard,
  withdrawGroupParticipant,
} from "../mocks/groupStore";
import { setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { participantSettingsVersion, readParticipantSettings, setGroupRosterVisible } from "../mocks/participantSettingsStore";
import { chooseOption, chooseOptionByLabel, optionLabels } from "../test/select";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

/** Resolves when a GET whose path ends with `suffix` has been answered. */
function waitForRead(suffix: string): Promise<void> {
  return new Promise((resolve) => {
    const onResponse = ({ request }: { request: Request }) => {
      if (request.method === "GET" && new URL(request.url).pathname.endsWith(suffix)) {
        server.events.removeListener("response:mocked", onResponse);
        resolve();
      }
    };
    server.events.on("response:mocked", onResponse);
  });
}

/** The operator comes back to the tab: queries read again behind the open form (refetchOnWindowFocus). */
async function refocus(suffix: string) {
  const read = waitForRead(suffix);
  window.dispatchEvent(new Event("visibilitychange"));
  await read;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

function person(label: string) {
  const [cohort, name] = label.includes(" ") ? label.split(" ") : [null, label];
  return groupPeople(EVENT).find((item) => item.name === name && item.cohort === cohort)!;
}

async function openAs(userIndex: number, status: "DRAFT" | "ACTIVE" | "ENDED" | "ARCHIVED" = "ACTIVE") {
  setLifecycle(EVENT, status, 2);
  await login({ userId: localUsers[userIndex].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/groups`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText(/^전체 \d+ · 배정 \d/, {}, WAIT);
}

function card(name: string): HTMLElement {
  return screen.getByRole("article", { name });
}

async function findCard(name: string): Promise<HTMLElement> {
  return screen.findByRole("article", { name }, WAIT);
}

function pool(): HTMLElement {
  return screen.getByRole("list", { name: /참가자$/ });
}

function menu(group: string) {
  const button = screen.getByRole("button", { name: `${group} 조 메뉴` });
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
}

function pick(label: string) {
  fireEvent.click(screen.getByRole("checkbox", { name: `${label} 고르기` }));
}

/** Writes disable the buttons until the board is read again; wait for that before the next click. */
async function idle() {
  await waitFor(() => {
    for (const button of screen.queryAllByRole("button", { name: "조 추가" })) expect(button).toBeEnabled();
    expect(document.querySelector(".event-groups__fetching")).toBeNull();
  }, { timeout: 10000 });
}

function summary(): string {
  return within(screen.getByRole("region", { name: "편성 현황" })).getByText(/^전체 \d+ · 배정 \d/).textContent ?? "";
}

describe("group board (#301)", () => {
  it("shows groups with counts and distributions, the unassigned list as 또래 이름, and the sidebar entry", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one, true);
    moveAsOtherOperator(EVENT, person("95 한지우").participantId, one);
    await openAs(0);

    expect(summary()).toContain("배정 3 · 미배정 7");
    const group = await findCard("1조");
    expect(within(group).getByText("3명 · 남 1 · 여 1 · 응답 없음 1")).toBeInTheDocument();
    expect(within(group).getByText("전체 참석 2")).toBeInTheDocument();
    // 또래 줄은 참석 칩과 다른 줄이고 평균 나이가 맨 앞이다. 94·95·95는 평균 1994.67년생.
    const age = Math.round(new Date().getFullYear() - (1994 + 1995 + 1995) / 3);
    const dist = within(group).getByText(`평균 나이: ${age}세 /`).closest("p") as HTMLElement;
    expect(dist.textContent).toBe(`평균 나이: ${age}세 / 94 1 · 95 2`);
    expect(dist.closest(".event-groups__card-pills")).toBeNull();
    expect(within(dist).getByText("95 2")).toHaveClass("event-groups__card-dist-item");
    expect(within(group).getByText("부분 참석 1")).toBeInTheDocument();
    const members = within(within(group).getByRole("list", { name: "1조 조원" })).getAllByRole("listitem");
    // The leader is shown first, as in 간단히 보기 (only the shown order; the saved order is unchanged).
    expect(members.map((item) => item.textContent)).toEqual([
      expect.stringContaining("95 김하람"),
      expect.stringContaining("94 김하늘"),
      expect.stringContaining("95 한지우"),
    ]);
    // DEC-112: the leader is a fixed badge; there is no ♥ toggle on the card.
    expect(within(members[0]).getByText("조장")).toBeInTheDocument();
    expect(within(group).queryByRole("button", { name: /조장으로 지정|조장 해제/ })).not.toBeInTheDocument();
    expect(screen.getByText("이름 앞 점: 남 파랑, 여 분홍")).toBeInTheDocument();

    // 크게 보기: the same members in a dialog, with 조장 and each person's 소속, then closed again.
    fireEvent.click(within(group).getByRole("button", { name: "1조 크게 보기" }));
    const large = screen.getByRole("dialog", { name: "1조" });
    const rows = within(within(large).getByRole("list", { name: "1조 조원" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("조장")).toBeInTheDocument();
    fireEvent.click(within(large).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "1조" })).not.toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "미배정 참가자 7명" })).toBeInTheDocument();
    expect(within(pool()).getByText("96 박서준")).toBeInTheDocument();
    expect(within(pool()).getByText("정민호")).toBeInTheDocument();
    expect(screen.getByText(/참가자에게 아직 공개하지 않은 변경이 있어요/)).toBeInTheDocument();
    // 사이드바 1단 메뉴라 머리에 "← 행사 홈"이 없다(#873). 행사 홈은 메뉴의 "홈"으로 간다("행사 홈" 버튼은 #496에서 걷었다).
    expect(screen.queryByRole("link", { name: "행사 홈" })).toBeNull();
    expect(screen.queryByText(/바로 저장되지만/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "전체 1개 조 중 1번째" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "운영 메뉴" });
    expect(within(nav).getByRole("link", { name: "조 편성" })).toHaveAttribute("aria-current", "page");
  });

  it("filters by gender, 또래, attendance, 중그룹 and 셀, grouping missing answers as 응답 없음", async () => {
    await openAs(0);
    await screen.findByRole("heading", { name: "미배정 참가자 10명" }, WAIT);

    chooseOption(screen.getByLabelText("성별"), "__none__");
    expect(screen.getByRole("heading", { name: "미배정 참가자 1명" })).toBeInTheDocument();
    expect(within(pool()).getByText("95 한지우")).toBeInTheDocument();

    chooseOption(screen.getByLabelText("성별"), "opt_female");
    expect(screen.getByRole("heading", { name: "미배정 참가자 5명" })).toBeInTheDocument();
    chooseOption(screen.getByLabelText("또래"), "94");
    expect(screen.getByRole("heading", { name: "미배정 참가자 2명" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    chooseOption(screen.getByLabelText("참석 방식"), "WORSHIP_ONLY");
    expect(screen.getByRole("heading", { name: "미배정 참가자 1명" })).toBeInTheDocument();
    expect(within(pool()).getByText("97 이수아")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    chooseOption(screen.getByLabelText("중그룹"), "__none__");
    expect(screen.getByRole("heading", { name: "미배정 참가자 1명" })).toBeInTheDocument();
    expect(within(pool()).getByText("정민호")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    // 새가족 (등반X) people have no cell (DEC-070 Follow-up 2026-11-17).
    chooseOption(screen.getByLabelText("셀"), "__none__");
    expect(screen.getByRole("heading", { name: "미배정 참가자 4명" })).toBeInTheDocument();
    chooseOption(screen.getByLabelText("셀"), "다윗셀");
    expect(screen.getByRole("heading", { name: "미배정 참가자 2명" })).toBeInTheDocument();

    expect(screen.getAllByRole("combobox").some((filter) => optionLabels(filter).includes("응답 없음 (4)"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    chooseOption(screen.getByLabelText("중그룹"), "새가족 (등반X)");
    expect(screen.getByRole("heading", { name: "미배정 참가자 2명" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    chooseOption(screen.getByLabelText("새가족"), "yes");
    expect(screen.getByRole("heading", { name: "미배정 참가자 2명" })).toBeInTheDocument();
    // 미배정 카드: 새가족 배지는 없고, 맨 아랫줄(성별·소속)의 '새가족' 글씨만 강조된다(같은 새가족 판정).
    const emphasized = Array.from(pool().querySelectorAll(".event-groups__pool-newcomer"));
    expect(emphasized).toHaveLength(2);
    for (const mark of emphasized) {
      expect(mark.closest(".event-groups__meta")).not.toBeNull();
      expect(mark.closest(".event-groups__pill-name")).toBeNull();
      expect(mark.textContent).toContain("새가족");
    }
    expect(pool().querySelector(".event-groups__newcomer")).toBeNull();
    chooseOption(screen.getByLabelText("새가족"), "__none__");
    expect(screen.getByRole("heading", { name: "미배정 참가자 1명" })).toBeInTheDocument();
    expect(within(pool()).getByText("정민호")).toBeInTheDocument();
  });

  it("creates, renames, reorders and deletes groups; deleting asks first and unassigns its members", async () => {
    await openAs(0);
    fireEvent.click(await screen.findByRole("button", { name: "조 추가" }, WAIT));
    await findCard("1조");
    await idle();
    // No name field next to 조 추가 (#890): it makes the next numbered group, renamed from the group menu.
    expect(screen.queryByLabelText("새 조 이름")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "조 추가" }));
    await findCard("2조");
    await idle();
    menu("2조");
    fireEvent.click(screen.getByRole("menuitem", { name: "이름 바꾸기" }));
    fireEvent.change(screen.getByLabelText("2조 새 이름"), { target: { value: "  찬양조 " } });
    fireEvent.click(within(card("2조")).getByRole("button", { name: "저장" }));
    await findCard("찬양조");
    await idle();

    menu("찬양조");
    fireEvent.click(screen.getByRole("menuitem", { name: "앞으로 옮기기" }));
    await waitFor(() => {
      const titles = screen.getAllByRole("article").map((item) => item.querySelector("h3")?.textContent);
      // The number stays with the place (#1098): the group that moved to second is now 2조.
      expect(titles).toEqual(["찬양조", "2조"]);
    }, WAIT);
    await idle();

    menu("2조");
    fireEvent.click(screen.getByRole("menuitem", { name: "이름 바꾸기" }));
    fireEvent.change(screen.getByLabelText("2조 새 이름"), { target: { value: "새벽조" } });
    fireEvent.click(within(card("2조")).getByRole("button", { name: "저장" }));
    await findCard("새벽조");
    await idle();

    pick("94 김하늘");
    fireEvent.click(within(card("새벽조")).getByRole("button", { name: "고른 1명 이 조로 보내기" }));
    await waitFor(() => expect(within(card("새벽조")).getByText("94 김하늘")).toBeInTheDocument(), WAIT);
    await idle();

    menu("새벽조");
    // The menu is a dropdown under ••• (not a row inside the card); 삭제 is the last item, in the danger color (#577, #708).
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["이름 바꾸기", "앞으로 옮기기", "뒤로 옮기기", "삭제"]);
    expect(items[3]).toHaveClass("row-menu__item--danger");
    expect(card("새벽조").contains(screen.getByRole("menu"))).toBe(true);
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    const dialog = screen.getByRole("dialog", { name: "새벽조를 지울까요?" });
    expect(within(dialog).getByText(/조원 1명은 미배정이 되고/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("새벽조를 지웠어요. 1명이 미배정이 됐어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "새벽조" })).not.toBeInTheDocument();
    expect(within(pool()).getByText("94 김하늘")).toBeInTheDocument();
  });

  it("keeps group numbers with the place: deleting 2조 pulls the later groups up, a swap trades the people (#1098)", async () => {
    const ids = ["1조", "2조", "3조", "4조"].map((name) => seedGroup(EVENT, name));
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, ids[2]);
    await openAs(0);
    await findCard("4조");
    const titles = () => screen.getAllByRole("article").map((item) => item.querySelector("h3")?.textContent);

    menu("2조");
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    const dialog = screen.getByRole("dialog", { name: "2조를 지울까요?" });
    expect(within(dialog).getByText(/뒤의 조는 번호가 하나씩 당겨져요\./)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("2조를 지웠어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(titles()).toEqual(["1조", "2조", "3조"]), WAIT);
    // The old 3조 is now 2조, with its member.
    expect(within(card("2조")).getByText("94 김하늘")).toBeInTheDocument();
    await idle();

    // 2조 one place back: the names stay where they are and the member goes with the group to 3조.
    menu("2조");
    fireEvent.click(screen.getByRole("menuitem", { name: "뒤로 옮기기" }));
    await waitFor(() => expect(within(card("3조")).getByText("94 김하늘")).toBeInTheDocument(), WAIT);
    expect(titles()).toEqual(["1조", "2조", "3조"]);
    expect(within(card("2조")).queryByText("94 김하늘")).not.toBeInTheDocument();
    await idle();

    // The last group needs no warning: nothing comes after it.
    menu("3조");
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    expect(within(screen.getByRole("dialog", { name: "3조를 지울까요?" })).queryByText(/당겨져요/)).not.toBeInTheDocument();
  });

  it("moves several people at once from the bar, and takes them back out to 미배정", async () => {
    seedGroup(EVENT, "1조");
    seedGroup(EVENT, "2조");
    await openAs(0);
    await findCard("2조");

    pick("94 김하늘");
    pick("96 박서준");
    // "이름을 눌러 배정": pressing the name on the 미배정 card picks the person.
    fireEvent.click(within(pool()).getByText("정민호"));
    const bar = screen.getByRole("region", { name: "고른 사람 옮기기" });
    expect(within(bar).getByText("3명 골랐어요")).toBeInTheDocument();
    chooseOptionByLabel(within(bar).getByLabelText("보낼 조"), "2조");
    fireEvent.click(within(bar).getByRole("button", { name: "보내기" }));

    expect(await screen.findByText("3명을 2조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("2조")).getByText(/^3명/)).toBeInTheDocument(), WAIT);
    expect(summary()).toContain("배정 3 · 미배정 7");
    expect(screen.queryByRole("region", { name: "고른 사람 옮기기" })).not.toBeInTheDocument();

    fireEvent.click(within(card("2조")).getByRole("checkbox", { name: "96 박서준 고르기" }));
    fireEvent.click(within(screen.getByRole("region", { name: "고른 사람 옮기기" })).getByRole("button", { name: "미배정으로 빼기" }));
    expect(await screen.findByText("1명을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(pool()).getByText("96 박서준")).toBeInTheDocument();
  });

  it("편성 초기화 takes people out in one go, keeps leaders when asked, and can delete the groups too", async () => {
    const one = seedGroup(EVENT, "1조");
    const two = seedGroup(EVENT, "2조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    moveAsOtherOperator(EVENT, person("97 윤가은").participantId, two, true);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, two);
    await openAs(0);
    await findCard("2조");

    // A quiet red-text entry next to the board tools, apart from the filter's 초기화.
    const entry = screen.getByRole("button", { name: "편성 초기화" });
    expect(entry).toHaveClass("scene-button--danger-text");
    fireEvent.click(entry);
    let dialog = screen.getByRole("dialog", { name: "편성을 초기화할까요?" });
    expect(within(dialog).getByRole("radio", { name: "사람만 빼기" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "조장·부조장은 남기기" })).toBeChecked();
    expect(dialog).toHaveTextContent("2명이 미배정이 돼요.");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "조장·부조장은 남기기" }));
    expect(dialog).toHaveTextContent("4명이 미배정이 돼요.");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "조장·부조장은 남기기" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "초기화" }));

    expect(await screen.findByText("2명을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).getByText("94 김하늘")).toBeInTheDocument(), WAIT);
    expect(within(card("1조")).queryByText("96 박서준")).not.toBeInTheDocument();
    expect(within(card("2조")).getByText("97 윤가은")).toBeInTheDocument();
    expect(within(pool()).getByText("96 박서준")).toBeInTheDocument();
    expect(groupAssignmentLogs(EVENT).map((log) => log.cause)).toEqual(["MOVE", "MOVE"]);
    await idle();

    fireEvent.click(screen.getByRole("button", { name: "편성 초기화" }));
    dialog = screen.getByRole("dialog", { name: "편성을 초기화할까요?" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "조까지 삭제" }));
    // Deleting the groups takes the leaders out too, so the leader choice goes away.
    expect(within(dialog).queryByRole("checkbox", { name: "조장·부조장은 남기기" })).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("2명이 미배정이 되고 조 2개가 지워져요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "초기화" }));
    expect(await screen.findByText("2명을 미배정으로 뺐어요. 조 2개를 지웠어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("article", { name: "1조" })).not.toBeInTheDocument(), WAIT);
    expect(screen.getByText("조장 정하기로 조장을 임명하면 조가 생겨요.")).toBeInTheDocument();
  });

  it("편성 초기화 saves nothing when another operator changed the board after it loaded", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    await openAs(0);
    await findCard("1조");
    fireEvent.click(screen.getByRole("button", { name: "편성 초기화" }));
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    fireEvent.click(within(screen.getByRole("dialog", { name: "편성을 초기화할까요?" })).getByRole("button", { name: "초기화" }));
    expect(await screen.findByText("다른 운영자가 먼저 바꿔서 초기화하지 않았어요. 최신 상태로 다시 눌러 주세요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "편성을 초기화할까요?" })).not.toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).getByText("96 박서준")).toBeInTheDocument(), WAIT);
    expect(within(card("1조")).getByText("94 김하늘")).toBeInTheDocument();
  });

  it("saves nothing on a conflict, reloads the board, lists what changed and can resend on the latest state", async () => {
    const one = seedGroup(EVENT, "1조");
    const two = seedGroup(EVENT, "2조");
    await openAs(0);
    await findCard("2조");

    pick("94 김하늘");
    pick("96 박서준");
    // Another operator puts 박서준 in 1조 after this screen loaded.
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    fireEvent.click(within(card("2조")).getByRole("button", { name: "고른 2명 이 조로 보내기" }));

    const panel = await screen.findByRole("alert", {}, WAIT);
    expect(panel).toHaveTextContent("아무것도 저장하지 않았어요");
    expect(within(panel).getByRole("list", { name: "먼저 바뀐 사람" })).toHaveTextContent("96 박서준 — 내가 본 조 미배정 → 지금 1조");
    // Nothing saved: 김하늘 is still unassigned, and the reloaded board shows 박서준 in 1조.
    await waitFor(() => expect(within(card("1조")).getByText("96 박서준")).toBeInTheDocument(), WAIT);
    expect(within(card("2조")).queryByText("94 김하늘")).not.toBeInTheDocument();
    expect(groupAssignmentLogs(EVENT)).toHaveLength(0);

    fireEvent.click(within(panel).getByRole("button", { name: "최신 상태로 다시 보내기" }));
    expect(await screen.findByText("2명을 2조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("2조")).getByText(/^2명/)).toBeInTheDocument(), WAIT);
    expect(groupAssignmentLogs(EVENT).map((log) => log.to)).toEqual([two, two]);
  });

  it("조장 정하기 appoints several people at once, one new numbered group each, and sets or clears seats per group (DEC-112)", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "95 김하람"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    await openAs(0);
    await findCard("1조");

    fireEvent.click(screen.getByRole("button", { name: "조장 정하기" }));
    const sheet = screen.getByRole("dialog", { name: "조장 정하기" });
    expect(within(sheet).getByRole("button", { name: "임명" })).toBeDisabled();
    fireEvent.change(within(sheet).getByRole("searchbox"), { target: { value: "박서" } });
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "96 박서준 고르기" }));
    fireEvent.change(within(sheet).getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "정민호 고르기" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "2명 임명" }));

    // One request, one group each, numbered after 1조; each leader is the first member with a badge.
    expect(await within(sheet).findByText("2조–3조를 만들었어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(card("2조")).getByText("96 박서준")).toBeInTheDocument();
    expect(within(card("2조")).getByText("조장")).toBeInTheDocument();
    expect(within(card("3조")).getByText("정민호")).toBeInTheDocument();
    expect(groupAssignmentLogs(EVENT).filter((log) => log.cause === "LEADER")).toHaveLength(2);
    // Leaders are no longer candidates.
    expect(within(sheet).queryByRole("checkbox", { name: "96 박서준 고르기" })).not.toBeInTheDocument();

    // 1조 has no leader yet: pick one of its members, then a deputy.
    chooseOptionByLabel(within(sheet).getByRole("combobox", { name: "1조 조장" }), "94 김하늘");
    expect(await within(sheet).findByText("1조 조장을 정했어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).getByText("조장")).toBeInTheDocument(), WAIT);
    chooseOptionByLabel(within(sheet).getByRole("combobox", { name: "1조 부조장" }), "95 김하람");
    expect(await within(sheet).findByText("1조 부조장을 정했어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).getByText("부조장")).toBeInTheDocument(), WAIT);

    // 해제 empties the seat and keeps the group and its members; the deputy stays.
    fireEvent.click(within(sheet).getByRole("button", { name: "1조 조장 94 김하늘 해제" }));
    expect(await within(sheet).findByText("1조 조장을 비웠어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).queryByText("조장")).not.toBeInTheDocument(), WAIT);
    expect(within(card("1조")).getByText("94 김하늘")).toBeInTheDocument();
    expect(within(card("1조")).getByText("부조장")).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "조장 정하기" })).not.toBeInTheDocument();
  });

  it("shows the leader and deputy first in the group card, like 간단히 보기, even when they were set from the group's own members", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "95 김하람", "96 박서준"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    await openAs(0);
    await findCard("1조");

    fireEvent.click(screen.getByRole("button", { name: "조장 정하기" }));
    const sheet = screen.getByRole("dialog", { name: "조장 정하기" });
    chooseOptionByLabel(within(sheet).getByRole("combobox", { name: "1조 조장" }), "96 박서준");
    expect(await within(sheet).findByText("1조 조장을 정했어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card("1조")).getByText("조장")).toBeInTheDocument(), WAIT);

    const rows = within(card("1조")).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("96 박서준");
    expect(rows[0]).toHaveTextContent("조장");
  });

  it("keeps the version 이름 바꾸기 opened with after the board is read again (#732)", async () => {
    const one = seedGroup(EVENT, "1조");
    await openAs(0);
    await findCard("1조");
    menu("1조");
    fireEvent.click(screen.getByRole("menuitem", { name: "이름 바꾸기" }));
    fireEvent.change(screen.getByLabelText("1조 새 이름"), { target: { value: "새벽조" } });

    renameAsOtherOperator(EVENT, one, "아침조");
    await refocus("/group-board");
    await findCard("아침조");
    expect(screen.getByLabelText("아침조 새 이름")).toHaveValue("새벽조");
    fireEvent.click(within(card("아침조")).getByRole("button", { name: "저장" }));

    expect(await screen.findByText(/다른 운영자가 이 조를 먼저 바꿔서 저장하지 않았어요/, {}, WAIT)).toBeInTheDocument();
    expect(card("아침조")).toBeInTheDocument();
    expect(screen.getByLabelText("아침조 새 이름")).toHaveValue("새벽조");

    // Having seen 아침조, the second save is on purpose.
    fireEvent.click(within(card("아침조")).getByRole("button", { name: "저장" }));
    await findCard("새벽조");
  });

  it("refuses a leader change when the group changed in between", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    await openAs(0);
    await findCard("1조");
    fireEvent.click(screen.getByRole("button", { name: "조장 정하기" }));
    const sheet = screen.getByRole("dialog", { name: "조장 정하기" });
    renameAsOtherOperator(EVENT, one, "1조");
    chooseOptionByLabel(within(sheet).getByRole("combobox", { name: "1조 조장" }), "94 김하늘");
    expect(await within(sheet).findByText("다른 운영자가 이 조를 먼저 바꿨어요. 다시 골라 주세요.", {}, WAIT)).toBeInTheDocument();
  });

  it("appoints nobody when the board changed meanwhile (DEC-112)", async () => {
    seedGroup(EVENT, "1조");
    await openAs(0);
    await findCard("1조");
    fireEvent.click(screen.getByRole("button", { name: "조장 정하기" }));
    const sheet = screen.getByRole("dialog", { name: "조장 정하기" });
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "96 박서준 고르기" }));
    seedGroup(EVENT, "새조");
    fireEvent.click(within(sheet).getByRole("button", { name: "1명 임명" }));
    expect(await within(sheet).findByText("다른 운영자가 편성판을 바꿨어요. 다시 눌러 주세요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "3조" })).not.toBeInTheDocument();
  });

  it("refuses to move someone whose application was withdrawn and lists them under 철회됨", async () => {
    const one = seedGroup(EVENT, "1조");
    seedGroup(EVENT, "2조");
    moveAsOtherOperator(EVENT, person("98 최예린").participantId, one);
    await openAs(0);
    await findCard("2조");

    pick("94 김하늘");
    pick("98 최예린");
    withdrawGroupParticipant(EVENT, person("98 최예린").participantId);
    fireEvent.click(within(card("2조")).getByRole("button", { name: "고른 2명 이 조로 보내기" }));

    expect(await screen.findByText(/신청을 취소한 사람이 있어 아무것도 저장하지 않았어요\. \(98 최예린\)/, {}, WAIT)).toBeInTheDocument();
    expect(groupAssignmentLogs(EVENT)).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("heading", { name: "신청 취소 · 이전 조 1명" })).toBeInTheDocument(), WAIT);
    const withdrawn = screen.getByRole("list", { name: "신청 취소" });
    expect(withdrawn).toHaveTextContent("최예린 · 이전 조 1조");
    expect(summary()).toContain("배정 0 · 미배정 9");
    expect(within(card("1조")).queryByText("98 최예린")).not.toBeInTheDocument();

    // 김하늘 stays chosen, so sending again works. The withdrawn row only records the previous group (#672):
    // there is nothing left to take out, so it has no button.
    fireEvent.click(within(card("2조")).getByRole("button", { name: "고른 1명 이 조로 보내기" }));
    expect(await screen.findByText("1명을 2조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(withdrawn).queryByRole("button")).not.toBeInTheDocument();
    expect(withdrawn).toHaveTextContent("최예린 · 이전 조 1조");
  });

  it("is read only without GROUP_WRITE and closed to operators who cannot read the board", async () => {
    seedGroup(EVENT, "1조");
    // Local manager: event MANAGER with GROUP_WRITE revoked (DEC-079 Follow-up 2026-11-20 gives it by
    // default) and space ADMIN (may read the board).
    revokePermissions(EVENT, localUsers[1].userId, ["GROUP_WRITE"]);
    await openAs(1);
    expect(await screen.findByText(/조 편성 권한이 없어 편성판만 볼 수 있어요/, {}, WAIT)).toBeInTheDocument();
    expect(await findCard("1조")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "조 추가" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "1조 조 메뉴" })).not.toBeInTheDocument();
  });

  it("tells STAFF without GROUP_WRITE or a space role that they cannot see the board", async () => {
    setLifecycle(EVENT, "ACTIVE", 2);
    await login({ userId: localUsers[2].userId });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/groups`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/조 편성을 볼 권한이 없어요/, {}, WAIT)).toBeInTheDocument();
  });

  it("blocks editing an ended or archived event and says why", async () => {
    seedGroup(EVENT, "1조");
    await openAs(0, "ENDED");
    expect(await screen.findByText("종료된 행사라 조 편성을 바꿀 수 없어요. 편성판은 볼 수 있어요.", {}, WAIT)).toBeInTheDocument();
    // 공개 is off on an ended event, so the head does not ask for it.
    expect(screen.queryByText("참가자에게 아직 공개하지 않은 변경이 있어요.")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "조 추가" })).not.toBeInTheDocument();
  });

  it("reports the server's EVENT_ENDED when the event ended after the board loaded", async () => {
    seedGroup(EVENT, "1조");
    await openAs(0);
    await findCard("1조");
    pick("94 김하늘");
    setLifecycle(EVENT, "ENDED", 3);
    fireEvent.click(within(card("1조")).getByRole("button", { name: "고른 1명 이 조로 보내기" }));
    expect(await screen.findByText("종료된 행사라 저장하지 않았어요.", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText(/종료된 행사라 조 편성을 바꿀 수 없어요/, {}, WAIT)).toBeInTheDocument();
  });

  // 150 people render many cards: about 3.5 s locally and over 5 s once on a busy CI runner. A wider
  // limit keeps it from flaking without checking less (#427).
  it("handles a retreat-sized board: 150 people in 15 groups, choosing everyone visible at once", async () => {
    seedLargeGroupBoard(EVENT, 150, 15);
    await openAs(0);
    await findCard("4조");
    expect(screen.getByRole("heading", { name: "전체 15개 조 중 1–4번째 · 나머지 11개 조에 0명 배정" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "5조" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이전 조" })).toBeDisabled();
    for (let index = 0; index < 3; index += 1) fireEvent.click(screen.getByRole("button", { name: "다음 조" }));
    expect(await findCard("15조")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "전체 15개 조 중 13–15번째 · 나머지 12개 조에 0명 배정" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음 조" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("region", { name: /^전체 15개 조/ }), { key: "ArrowLeft" });
    expect(await findCard("9조")).toBeInTheDocument();
    for (let index = 0; index < 2; index += 1) fireEvent.click(screen.getByRole("button", { name: "이전 조" }));
    expect(summary()).toContain("배정 0 · 미배정 150");

    chooseOption(screen.getByLabelText("또래"), "94");
    const heading = screen.getByRole("heading", { name: /^미배정 참가자 \d+명$/ });
    const count = Number(heading.textContent!.match(/(\d+)명/)![1]);
    expect(count).toBeGreaterThan(5);
    fireEvent.click(screen.getByRole("checkbox", { name: "전체 선택" }));
    fireEvent.click(within(card("3조")).getByRole("button", { name: `고른 ${count}명 이 조로 보내기` }));
    expect(await screen.findByText(`${count}명을 3조로 보냈어요.`, {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(summary()).toContain(`배정 ${count}`), WAIT);
  }, 15_000);
});

describe("group publish (#302)", () => {
  function publishButton() {
    return screen.getByRole("button", { name: "참가자에게 공개" });
  }

  function dialog() {
    return screen.getByRole("dialog");
  }

  /** The dialog button by name once it is no longer busy; a busy button ignores clicks. */
  async function settledDialogButton(name: string) {
    let button: HTMLElement | undefined;
    await waitFor(() => {
      button = within(dialog()).getByRole("button", { name });
      expect(button).not.toHaveAttribute("aria-busy");
    }, WAIT);
    return button!;
  }

  it("publishes after confirming the unassigned, then the participant sees the group; a resend is ALREADY_PUBLISHED", async () => {
    const one = seedGroup(EVENT, "1조");
    const leader = person("94 김하늘").participantId;
    moveAsOtherOperator(EVENT, leader, one, true);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one);
    await openAs(0);
    // 공개 전 안내는 한 문장(#496): 공개 안 한 변경이 있다는 것만.
    expect(screen.getByText("참가자에게 아직 공개하지 않은 변경이 있어요.")).toBeInTheDocument();
    expect(screen.queryByText("아직 공개하지 않았어요.")).not.toBeInTheDocument();
    expect(readParticipantGroup(EVENT, leader)).toMatchObject({ status: "NOT_PUBLISHED" });

    fireEvent.click(publishButton());
    expect(within(dialog()).getByText("참가자에게 조 편성을 공개할까요?")).toBeInTheDocument();
    expect(within(dialog()).getByText("처음 공개")).toBeInTheDocument();
    const items = within(within(dialog()).getByRole("list", { name: "공개되는 내용" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["조가 바뀌는 사람 2명", "바뀐 조 1개", "미배정 8명"]);
    expect(within(dialog()).getByText(/조 이름과 조장 이름을 볼 수 있어요. .조원 명단 공개.를 켜면/)).toBeInTheDocument();

    fireEvent.click(within(dialog()).getByRole("button", { name: "공개" }));
    expect(await screen.findByText("미배정 8명을 두고 공개할까요?", {}, WAIT)).toBeInTheDocument();
    expect(readParticipantGroup(EVENT, leader)).toMatchObject({ status: "NOT_PUBLISHED" });
    fireEvent.click(await settledDialogButton("미배정 두고 공개"));

    expect(await screen.findByText("참가자에게 공개했어요. 조가 바뀐 사람 2명 · 미배정 8명", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/^마지막 공개 .+ · Local owner\.$/)).toBeInTheDocument();
    expect(screen.queryByText(/참가자에게 아직 공개하지 않은 변경이 있어요/)).not.toBeInTheDocument();
    const seen = readParticipantGroup(EVENT, leader);
    expect(seen).toMatchObject({ status: "ASSIGNED", leader: true, group: { name: "1조", leaders: [{ name: "김하늘" }] } });
    expect(seen.members?.map((member) => member.name)).toEqual(["김하늘", "김하람"]);
    expect(readParticipantGroup(EVENT, person("96 박서준").participantId)).toMatchObject({ status: "UNASSIGNED" });

    await idle();
    fireEvent.click(publishButton());
    expect(within(dialog()).getByText("바뀐 내용 없음")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "공개" }));
    expect((await screen.findByText("참가자에게 보이는 조 편성과 같아서 새로 공개하지 않았어요.", {}, WAIT)).closest("p")).toHaveAttribute("role", "status");
  });

  it("publishes at once when everyone is assigned", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const item of groupPeople(EVENT)) moveAsOtherOperator(EVENT, item.participantId, one);
    await openAs(0);
    fireEvent.click(publishButton());
    fireEvent.click(within(dialog()).getByRole("button", { name: "공개" }));
    expect(await screen.findByText("참가자에게 공개했어요. 조가 바뀐 사람 10명", {}, WAIT)).toBeInTheDocument();
    expect(readParticipantGroup(EVENT, person("정민호").participantId)).toMatchObject({ status: "ASSIGNED", group: { name: "1조" } });
  });

  it("on a version conflict reads the board again and asks again with the latest numbers", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const item of groupPeople(EVENT)) moveAsOtherOperator(EVENT, item.participantId, one);
    await openAs(0);
    fireEvent.click(publishButton());
    moveAsOtherOperator(EVENT, person("정민호").participantId, null);
    fireEvent.click(within(dialog()).getByRole("button", { name: "공개" }));
    expect(await within(dialog()).findByText(/그사이 편성판이 바뀌어 공개하지 않았어요/, {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog()).getByText("미배정 1명")).toBeInTheDocument(), WAIT);
    expect(readParticipantGroup(EVENT, person("정민호").participantId)).toMatchObject({ status: "NOT_PUBLISHED" });

    // The dialog's button relabels as soon as the server answers but stays busy until the board is read
    // again, and a busy button ignores clicks. Wait for it to settle before each click, or a slow run drops one.
    fireEvent.click(await settledDialogButton("공개"));
    fireEvent.click(await settledDialogButton("미배정 두고 공개"));
    expect(await screen.findByText("참가자에게 공개했어요. 조가 바뀐 사람 9명 · 미배정 1명", {}, WAIT)).toBeInTheDocument();
    expect(readParticipantGroup(EVENT, person("정민호").participantId)).toMatchObject({ status: "UNASSIGNED" });
  });

  it("keeps the button closed without GROUP_WRITE and says why", async () => {
    revokePermissions(EVENT, localUsers[1].userId, ["GROUP_WRITE"]);
    await openAs(1);
    await screen.findByText(/조 편성 권한이 없어 편성판만 볼 수 있어요/, {}, WAIT);
    expect(publishButton()).toBeDisabled();
    expect(publishButton()).toHaveAccessibleDescription(/조 편성 권한이 없어/);
  });

  it("closes publishing for an ended event and reports EVENT_ENDED if it ended while the dialog was open", async () => {
    seedGroup(EVENT, "1조");
    await openAs(0);
    fireEvent.click(publishButton());
    setLifecycle(EVENT, "ENDED", 3);
    fireEvent.click(within(dialog()).getByRole("button", { name: "공개" }));
    expect(await screen.findByText("종료된 행사라 저장하지 않았어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(publishButton()).toBeDisabled(), WAIT);
    expect(publishButton()).toHaveAccessibleDescription("종료된 행사라 조 편성을 바꿀 수 없어요. 편성판은 볼 수 있어요.");
  });
});

describe("attendance bars (#318)", () => {
  it("draws each member's attended runs, says 모름 for no answer, and counts people per slot", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    moveAsOtherOperator(EVENT, person("97 이수아").participantId, one);
    moveAsOtherOperator(EVENT, person("95 한지우").participantId, one);
    setChosenSlots(EVENT, person("97 이수아").participantId, []);
    await openAs(0);
    const group = await findCard("1조");

    expect(screen.getByText("칸: 아침·점심·저녁·집회")).toBeInTheDocument();
    expect(within(group).getByRole("img", { name: "모든 칸 참석" })).toBeInTheDocument();
    expect(within(group).getByRole("img", { name: "참석 1월 23일 (토) 저녁–1월 24일 (일) 점심, 1월 24일 (일) 집회" })).toBeInTheDocument();
    expect(within(group).getByRole("img", { name: "참석 칸 없음" })).toBeInTheDocument();
    expect(within(group).getByText("참석 칸 모름")).toBeInTheDocument();

    expect(within(group).getByText(/시간대별 인원/)).toHaveTextContent("시간대별 인원 · 모름 1");
    // A table across the card (#343): dates, slot names, counts; slots someone misses are marked in words too.
    const table = within(group).getByRole("table", { name: "시간대별 인원" });
    const heads = within(table).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(heads.slice(0, 3)).toEqual(["1/22", "1/23", "1/24"]);
    expect(heads.slice(3)).toHaveLength(10);
    const cells = within(table).getAllByRole("cell");
    expect(cells.map((cell) => cell.firstChild?.textContent)).toEqual(["1", "1", "1", "1", "2", "2", "2", "2", "1", "2"]);
    expect(cells[0]).toHaveTextContent("1 (2명 빠짐)");
    expect(cells[0]).toHaveClass("event-groups__headcount-short");
    // One member attends no slot at all here, so every slot misses someone.
    expect(cells[4]).toHaveAttribute("title", "1월 23일 (토) 저녁 2명 · 1명 빠짐");

    // 미배정 cards carry the same bar; everyone else here attends all slots.
    expect(within(pool()).getAllByRole("img", { name: "모든 칸 참석" }).length).toBeGreaterThan(0);
    // 미배정 카드는 참석을 막대 색으로 보이고 "전체 참석"·"부분 참석" 글씨는 화면 읽기용으로만 둔다.
    const tags = Array.from(pool().querySelectorAll(".event-groups__tag"));
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toHaveClass("event-groups__visually-hidden");
    expect(tags.map((tag) => tag.textContent)).toContain("전체 참석");
  });

  it("shows only the attendance tag when the board has no slots", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    clearBoardSlots(EVENT);
    await openAs(0);
    const group = await findCard("1조");
    expect(within(group).getByText("부분 참석")).toBeInTheDocument();
    expect(within(group).queryByRole("img")).not.toBeInTheDocument();
    expect(within(group).queryByText(/시간대별 인원/)).not.toBeInTheDocument();
    expect(screen.queryByText("칸: 아침·점심·저녁·집회")).not.toBeInTheDocument();
    // 막대가 없으면 글씨가 유일한 표시라 미배정 카드에서도 눈에 보이게 둔다.
    for (const tag of Array.from(pool().querySelectorAll(".event-groups__tag"))) {
      expect(tag).not.toHaveClass("event-groups__visually-hidden");
    }
  });
  it("moves a member up and down within the group with the arrow keys on the grip (#343)", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "95 김하람", "96 박서준"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    await openAs(0);
    await findCard("1조");
    const names = () =>
      within(within(card("1조")).getByRole("list", { name: "1조 조원" }))
        .getAllByRole("listitem")
        .map((item) => item.querySelector(".event-groups__name")?.textContent);

    fireEvent.keyDown(within(card("1조")).getByRole("button", { name: "96 박서준 순서 옮기기" }), { key: "ArrowUp" });
    await waitFor(() => expect(names()).toEqual(["94 김하늘", "96 박서준", "95 김하람"]), WAIT);
    expect(await screen.findByText("96 박서준을 1조 2번째로 옮겼어요.", {}, WAIT)).toBeInTheDocument();
    await idle();
    fireEvent.keyDown(within(card("1조")).getByRole("button", { name: "94 김하늘 순서 옮기기" }), { key: "ArrowDown" });
    await waitFor(() => expect(names()).toEqual(["96 박서준", "94 김하늘", "95 김하람"]), WAIT);
    await idle();
    // The order comes back from the server on the next read.
    expect(names()).toEqual(["96 박서준", "94 김하늘", "95 김하람"]);
  });

  it("drags with the pointer (touch on the grip): onto a member row places them there, onto the pool unassigns (#343)", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "95 김하람"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    await openAs(0);
    await findCard("1조");
    const rows = () => within(within(card("1조")).getByRole("list", { name: "1조 조원" })).getAllByRole("listitem");
    const original = document.elementFromPoint;
    let under: Element | null = null;
    document.elementFromPoint = () => under;
    try {
      // Upper half of 95 김하람's row: in front of 김하람.
      const target = rows()[1];
      target.getBoundingClientRect = () => ({ top: 100, height: 40, left: 0, width: 200, bottom: 140, right: 200, x: 0, y: 100, toJSON: () => ({}) });
      under = target;
      fireEvent.pointerDown(within(pool()).getByRole("button", { name: "96 박서준 끌어서 옮기기" }), {
        pointerId: 7,
        button: 0,
        pointerType: "touch",
        clientX: 10,
        clientY: 10,
      });
      fireEvent.pointerMove(window, { pointerId: 7, clientX: 40, clientY: 105 });
      expect(target).toHaveClass("event-groups__member--drop-before");
      expect(screen.getByText(/96 박서준을 옮기는 중. 1조 95 김하람 앞에 놓여요./)).toBeInTheDocument();
      fireEvent.pointerUp(window, { pointerId: 7, clientX: 40, clientY: 105 });
      await waitFor(
        () => expect(rows().map((item) => item.querySelector(".event-groups__name")?.textContent)).toEqual(["94 김하늘", "96 박서준", "95 김하람"]),
        WAIT,
      );
      expect(await screen.findByText("1명을 1조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
      await idle();

      // Mouse from the row itself onto the pool: unassigned.
      under = screen.getByRole("region", { name: /미배정 참가자/ });
      fireEvent.pointerDown(rows()[0], { pointerId: 8, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 8, clientX: 60, clientY: 60 });
      fireEvent.pointerUp(window, { pointerId: 8, clientX: 60, clientY: 60 });
      expect(await screen.findByText("1명을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
      expect(rows()).toHaveLength(2);

      // Escape cancels a drag: nothing is sent.
      const logs = groupAssignmentLogs(EVENT).length;
      fireEvent.pointerDown(rows()[0], { pointerId: 9, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 9, clientX: 60, clientY: 60 });
      fireEvent.keyDown(window, { key: "Escape" });
      fireEvent.pointerUp(window, { pointerId: 9, clientX: 60, clientY: 60 });
      await idle();
      expect(groupAssignmentLogs(EVENT)).toHaveLength(logs);
    } finally {
      document.elementFromPoint = original;
    }
  });
});

describe("간단히 보기 (#942, #956)", () => {
  it("shows every group on one screen under the name 간단히 보기 and remembers the choice in the same stored value", async () => {
    seedLargeGroupBoard(EVENT, 150, 15);
    try {
      await openAs(0);
      await findCard("4조");
      expect(screen.queryByRole("button", { name: "한눈에 보기" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "간단히 보기" }));
      expect(screen.getByRole("button", { name: "간단히 보기" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("heading", { name: "전체 15개 조" })).toBeInTheDocument();
      for (let index = 1; index <= 15; index += 1) expect(card(`${index}조`)).toBeInTheDocument();
      // No pages, bars, slot tables, 또래 line or 크게 보기 here; the pool is a list of names.
      expect(screen.queryByRole("button", { name: "다음 조" })).not.toBeInTheDocument();
      expect(screen.queryByRole("img", { name: /참석/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("table", { name: "시간대별 인원" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^또래 /)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /크게 보기$/ })).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "미배정 참가자 150명" })).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "미배정 참가자" })).getAllByRole("listitem")).toHaveLength(150);
      expect(localStorage.getItem("scene.groups.view")).toBe("overview");

      // The choice survives a new visit; 조별 카드 brings the pages back.
      cleanup();
      render(
        <MemoryRouter initialEntries={[`/events/${EVENT}/groups`]}>
          <App />
        </MemoryRouter>,
      );
      expect(await screen.findByRole("heading", { name: "전체 15개 조" }, WAIT)).toBeInTheDocument();
      expect(await findCard("15조")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "조별 카드" }));
      expect(screen.getByRole("heading", { name: /^전체 15개 조 중 1–/ })).toBeInTheDocument();
      expect(localStorage.getItem("scene.groups.view")).toBeNull();
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  }, 15_000);

  it("lists the leader and deputy first with badges and marks only people not attending the whole time", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    moveAsOtherOperator(EVENT, person("95 김하람").participantId, one, true);
    moveAsOtherOperator(EVENT, person("95 한지우").participantId, one);
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(0);
      const group = await findCard("1조");
      expect(within(group).getByText("3명 · 남 1 · 여 1 · 응답 없음 1")).toBeInTheDocument();
      const members = within(within(group).getByRole("list", { name: "1조 조원" })).getAllByRole("listitem");
      // 조장 95 김하람 is second in the saved order but shown first.
      expect(members.map((item) => item.querySelector(".event-groups__name")?.textContent)).toEqual(["95 김하람", "94 김하늘", "95 한지우"]);
      expect(within(members[0]).getByText("조장")).toBeInTheDocument();
      // Same counts as the card's pills: one person is not 전체 참석 and gets a small pill.
      expect(group.querySelectorAll(".event-groups__simple-attendance")).toHaveLength(1);
      expect(screen.getByRole("heading", { name: "미배정 참가자 7명" })).toBeInTheDocument();
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("lists the unassigned people below the board and hides the list when everyone has a group", async () => {
    const one = seedGroup(EVENT, "1조");
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(0);
      await findCard("1조");
      const pool = screen.getByRole("list", { name: "미배정 참가자" });
      expect(within(pool).getAllByRole("listitem")).toHaveLength(10);
      expect(within(pool).getByText("94 김하늘")).toBeInTheDocument();
      for (const participant of groupPeople(EVENT)) moveAsOtherOperator(EVENT, participant.participantId, one);
      cleanup();
      await openAs(0);
      await findCard("1조");
      expect(screen.queryByRole("list", { name: "미배정 참가자" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /^미배정 참가자/ })).not.toBeInTheDocument();
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("opens a person's details on click or Enter and closes them with Escape, a click outside or 닫기", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one, true);
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(0);
      const group = await findCard("1조");
      const trigger = within(group).getByRole("button", { name: /94 김하늘/ });
      fireEvent.click(trigger);
      const dialog = screen.getByRole("dialog", { name: "김하늘" });
      expect(within(dialog).getByText("1조 · 조장")).toBeInTheDocument();
      expect(within(dialog).getByText("조 배정")).toBeInTheDocument();
      // 신청 보기 appears only with an application id; these seeded people have none (same as the cards).
      expect(within(dialog).queryByRole("link", { name: "신청 보기" })).not.toBeInTheDocument();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();

      // Enter opens it from the keyboard; a press outside closes it.
      fireEvent.keyDown(trigger, { key: "Enter" });
      expect(screen.getByRole("dialog", { name: "김하늘" })).toBeInTheDocument();
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // An unassigned person opens the same details with 미배정; 닫기 closes them.
      fireEvent.click(within(screen.getByRole("list", { name: "미배정 참가자" })).getByRole("button", { name: /95 김하람/ }));
      const other = screen.getByRole("dialog", { name: "김하람" });
      expect(within(other).getByText("미배정")).toBeInTheDocument();
      fireEvent.click(within(other).getByRole("button", { name: "닫기" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("asks for one person's phone only when the details open and shows it as a call link (#956)", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(0);
      const group = await findCard("1조");
      // The board alone reads no phone.
      const before = groupContactReads(EVENT).length;
      const trigger = within(group).getByRole("button", { name: /94 김하늘/ });
      fireEvent.click(trigger);
      const dialog = screen.getByRole("dialog", { name: "김하늘" });
      const call = await within(dialog).findByRole("link", { name: /^010-/ }, WAIT);
      expect(within(dialog).getByText("연락처")).toBeInTheDocument();
      expect(call.getAttribute("href")).toMatch(/^tel:010\d{7,8}$/);
      expect(groupContactReads(EVENT)).toHaveLength(before + 1);
      expect(groupContactReads(EVENT).at(-1)?.participantId).toBe(person("94 김하늘").participantId);

      // Opening the same person again uses what was read; another person is read once.
      fireEvent.keyDown(document, { key: "Escape" });
      fireEvent.click(trigger);
      expect(await within(screen.getByRole("dialog", { name: "김하늘" })).findByRole("link", { name: /^010-/ }, WAIT)).toBeInTheDocument();
      expect(groupContactReads(EVENT)).toHaveLength(before + 1);
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("leaves the phone row out and reads nothing without contact permission", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    revokePermissions(EVENT, localUsers[1].userId, ["PARTICIPANT_CONTACT_READ"]);
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(1);
      const group = await findCard("1조");
      const before = groupContactReads(EVENT).length;
      fireEvent.click(within(group).getByRole("button", { name: /94 김하늘/ }));
      const dialog = screen.getByRole("dialog", { name: "김하늘" });
      expect(within(dialog).getByText("조 배정")).toBeInTheDocument();
      await idle();
      expect(within(dialog).queryByText("연락처")).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("link", { name: /^010-/ })).not.toBeInTheDocument();
      expect(groupContactReads(EVENT)).toHaveLength(before);
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("moves people between groups and within a group by dragging names with the mouse (same drop rule as the cards)", async () => {
    const one = seedGroup(EVENT, "1조");
    const two = seedGroup(EVENT, "2조");
    for (const label of ["94 김하늘", "95 김하람"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, two);
    localStorage.setItem("scene.groups.view", "overview");
    const original = document.elementFromPoint;
    let under: Element | null = null;
    document.elementFromPoint = () => under;
    try {
      await openAs(0);
      await findCard("2조");
      const rows = (name: string) => within(within(card(name)).getByRole("list", { name: `${name} 조원` })).getAllByRole("listitem");
      const names = (name: string) => rows(name).map((item) => item.querySelector(".event-groups__name")?.textContent);

      // 96 박서준 onto the upper half of 95 김하람: lands in 1조 in front of 김하람.
      const target = rows("1조")[1];
      target.getBoundingClientRect = () => ({ top: 100, height: 20, left: 0, width: 160, bottom: 120, right: 160, x: 0, y: 100, toJSON: () => ({}) });
      under = target;
      fireEvent.pointerDown(rows("2조")[0], { pointerId: 11, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 11, clientX: 40, clientY: 104 });
      expect(target).toHaveClass("event-groups__member--drop-before");
      fireEvent.pointerUp(window, { pointerId: 11, clientX: 40, clientY: 104 });
      expect(await screen.findByText("1명을 1조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(names("1조")).toEqual(["94 김하늘", "96 박서준", "95 김하람"]), WAIT);
      expect(within(card("2조")).getByText("조원 없음")).toBeInTheDocument();
      await idle();

      // Onto the empty 2조 card: moves there.
      under = card("2조");
      fireEvent.pointerDown(rows("1조")[0], { pointerId: 12, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 12, clientX: 60, clientY: 60 });
      fireEvent.pointerUp(window, { pointerId: 12, clientX: 60, clientY: 60 });
      expect(await screen.findByText("1명을 2조로 보냈어요.", {}, WAIT)).toBeInTheDocument();
      await waitFor(() => expect(names("2조")).toEqual(["94 김하늘"]), WAIT);
    } finally {
      document.elementFromPoint = original;
      localStorage.removeItem("scene.groups.view");
    }
  });

  it("is read only for an ended event: dragging a name does nothing", async () => {
    const one = seedGroup(EVENT, "1조");
    moveAsOtherOperator(EVENT, person("94 김하늘").participantId, one);
    localStorage.setItem("scene.groups.view", "overview");
    try {
      await openAs(0, "ENDED");
      const group = await findCard("1조");
      const row = within(within(group).getByRole("list", { name: "1조 조원" })).getAllByRole("listitem")[0];
      fireEvent.pointerDown(row, { pointerId: 13, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { pointerId: 13, clientX: 60, clientY: 60 });
      expect(document.querySelector(".event-groups__ghost")).toBeNull();
      fireEvent.pointerUp(window, { pointerId: 13, clientX: 60, clientY: 60 });
    } finally {
      localStorage.removeItem("scene.groups.view");
    }
  });
});

describe("조원 명단 공개 switch (F3 #453, DEC-083 §2)", () => {
  function roster() {
    return screen.getByRole("region", { name: "조원 명단 공개" });
  }

  it("turns the members' roster off and on from the 조 편성 screen and raises updates.group", async () => {
    const before = readParticipantSettings(EVENT, localUsers[0].userId);
    await openAs(0);
    expect(await within(roster()).findByText(/조원은 같은 조 사람의 이름·또래·성별을 봐요/, {}, WAIT)).toBeInTheDocument();
    fireEvent.click(within(roster()).getByRole("switch", { name: "조원 명단 공개" }));
    expect(await within(roster()).findByText(/조원은 조 이름과 조장 이름만 봐요/, {}, WAIT)).toBeInTheDocument();
    expect(readParticipantSettings(EVENT, localUsers[0].userId)).toMatchObject({ groupRosterVisibleToMembers: false, version: 1 });
    expect(participantSettingsVersion(EVENT)).toBeGreaterThan("version" in before ? before.version : -1);
    fireEvent.click(within(roster()).getByRole("switch", { name: "조원 명단 공개" }));
    expect(await within(roster()).findByText(/조원은 같은 조 사람의 이름·또래·성별을 봐요/, {}, WAIT)).toBeInTheDocument();
  });

  it("reads the setting again on 409 without saving", async () => {
    await openAs(0);
    await within(roster()).findByText(/조원은 같은 조 사람의 이름·또래·성별을 봐요/, {}, WAIT);
    // Another operator turns it off after this screen read version 0.
    setGroupRosterVisible(EVENT, false);
    fireEvent.click(within(roster()).getByRole("switch", { name: "조원 명단 공개" }));
    expect(await within(roster()).findByText(/그사이 다른 운영자가 바꿔서 저장하지 않았어요/, {}, WAIT)).toBeInTheDocument();
    expect(await within(roster()).findByText(/조원은 조 이름과 조장 이름만 봐요/, {}, WAIT)).toBeInTheDocument();
    expect(readParticipantSettings(EVENT, localUsers[0].userId)).toMatchObject({ groupRosterVisibleToMembers: false, version: 1 });
  });

  it("shows the state without the button to someone without EVENT_UPDATE", async () => {
    revokePermissions(EVENT, localUsers[1].userId, ["EVENT_UPDATE"]);
    await openAs(1);
    expect(await within(roster()).findByText(/조원은 같은 조 사람의 이름·또래·성별을 봐요/, {}, WAIT)).toBeInTheDocument();
    expect(within(roster()).queryByRole("switch")).not.toBeInTheDocument();
  });

  it("is read-only on an ended event, as on an archived one (#906)", async () => {
    await openAs(0, "ENDED");
    expect(await within(roster()).findByText("종료된 행사라 바꿀 수 없어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(roster()).queryByRole("switch")).not.toBeInTheDocument();
  });

  it("is read-only on an archived event", async () => {
    await openAs(0, "ARCHIVED");
    expect(await within(roster()).findByText("보관된 행사라 바꿀 수 없어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(roster()).queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("memo로 다시 그리기를 줄인 카드 (#1169)", () => {
  it("still shows a pick, a filter and another operator's rename and move on the card and its rows", async () => {
    const one = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "95 김하람"]) moveAsOtherOperator(EVENT, person(label).participantId, one);
    await openAs(0);
    await findCard("1조");
    const row = (group: string, label: string) =>
      within(card(group)).getByRole("checkbox", { name: `${label} 고르기` }).closest("li")!;

    pick("94 김하늘");
    expect(row("1조", "94 김하늘")).toHaveClass("event-groups__member--checked");
    expect(row("1조", "95 김하람")).not.toHaveClass("event-groups__member--checked");

    // An answer filter dims the rows that do not match, and clearing it brings them back.
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "하람" } });
    expect(row("1조", "94 김하늘")).toHaveClass("event-groups__member--dim");
    expect(row("1조", "95 김하람")).not.toHaveClass("event-groups__member--dim");
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "" } });
    expect(row("1조", "94 김하늘")).not.toHaveClass("event-groups__member--dim");

    // Another operator renames the group and adds someone; the board is read again.
    renameAsOtherOperator(EVENT, one, "아침조");
    moveAsOtherOperator(EVENT, person("96 박서준").participantId, one);
    await refocus("/group-board");
    const renamed = await findCard("아침조");
    await waitFor(() => expect(within(renamed).getByRole("checkbox", { name: "96 박서준 고르기" })).toBeInTheDocument(), WAIT);
    expect(renamed.querySelector(".event-groups__card-gender")?.textContent).toMatch(/^3명/);
    expect(row("아침조", "94 김하늘")).toHaveClass("event-groups__member--checked");
  });
});
