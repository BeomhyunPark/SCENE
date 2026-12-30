import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { groupPeople, moveAsOtherOperator, publish as publishGroups, seedGroup, seedRoomRoster } from "../mocks/groupStore";
import { setLifecycle } from "../mocks/operatorStore";
import {
  editApplication,
  placeAsOtherOperator,
  roomOf,
  roomPublications,
  seedRooms,
  updateRoom as updateRoomAsOther,
} from "../mocks/roomBoardStore";
import { server } from "../mocks/server";
import { revokePermissions } from "../mocks/taskStore";
import { delay, http, HttpResponse } from "msw";
import { chooseOption, chooseOptionByLabel } from "../test/select";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const OWNER = localUsers[0].userId;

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

async function open(userIndex = 0, status: "ACTIVE" | "ENDED" = "ACTIVE") {
  setLifecycle(EVENT, status, 2);
  await login({ userId: localUsers[userIndex].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/rooms`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText(/^배정 \d/, {}, WAIT);
}

function card(name: string): HTMLElement {
  return screen.getByRole("article", { name });
}

function pool(): HTMLElement {
  return screen.getByRole("list", { name: /참가자$/ });
}

function menu(room: string) {
  const button = screen.getByRole("button", { name: `${room} 방 메뉴` });
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
}

function pick(label: string) {
  fireEvent.click(screen.getByRole("checkbox", { name: `${label} 고르기` }));
}

async function idle() {
  await waitFor(
    () => {
      expect(document.querySelector(".event-groups__fetching")).toBeNull();
      for (const button of screen.queryAllByRole("button", { name: "참가자에게 공개" })) expect(button).toBeEnabled();
    },
    { timeout: 10000 },
  );
}

/**
 * Waits for a write's outcome in the notice dock only. With 200 people on the board, a screen-wide findByText
 * walks the whole DOM every 50 ms while the screen is still sending, which starved a 40-room batch to 6+ s.
 */
async function findNotice(text: string | RegExp, timeout = 10000): Promise<HTMLElement> {
  const slot = document.querySelector<HTMLElement>(".event-groups__toast-dock");
  if (!slot) throw new Error("no notice dock");
  return within(slot).findByText(text, {}, { timeout });
}

function chip(): string {
  return within(screen.getByRole("region", { name: "숙소 현황" })).getByText(/^배정 \d/).textContent ?? "";
}

describe("room board (G3 #458)", () => {
  it("opens from the event menu, makes a room and sends picked people to it", async () => {
    await open();
    const nav = screen.getByRole("navigation", { name: "운영 메뉴" });
    expect(within(nav).getByRole("link", { name: "숙소" })).toHaveAttribute("aria-current", "page");
    expect(chip()).toBe("배정 0 · 미배정 9 · 숙박 안 함 1");
    // 아래 목록 제목의 숫자는 위의 미배정과 같다. 숙박 안 함은 들지 않는다(#676).
    expect(screen.getByRole("heading", { name: "미배정 참가자 9명" })).toBeInTheDocument();
    expect(screen.getByText(/숙박하지 않는 1명\(집회만·통근·당일\)은 방에 넣지 않아요/)).toBeInTheDocument();
    // No rooms yet: the title says so once and one line says what to do, without an empty dashed box (#483).
    expect(screen.getByRole("heading", { name: "아직 방이 없어요" })).toBeInTheDocument();
    expect(screen.getByText("+ 방 추가로 방을 만들어 주세요.")).toBeInTheDocument();
    expect(screen.queryByText(/아직 방이 없어요\. 위의/)).toBeNull();
    expect(screen.getAllByText(/아직 방이 없어요/)).toHaveLength(1);
    // "행사 홈" 버튼, 같은 뜻을 되풀이하던 저장·경고 안내는 걷었다(#496). 1단 메뉴라 머리의 ←도 없다(#873).
    expect(screen.queryByRole("link", { name: "행사 홈" })).toBeNull();
    expect(screen.queryByText(/바로 저장되지만|경고만 보여요/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "방 추가" }));
    const form = screen.getByRole("form", { name: "방 만들기" });
    fireEvent.change(within(form).getByLabelText("방 이름"), { target: { value: "301호" } });
    fireEvent.change(within(form).getByLabelText("정원"), { target: { value: "2" } });
    chooseOption(within(form).getByLabelText("성별 구분"), "opt_female");
    fireEvent.change(within(form).getByLabelText(/위치 메모/), { target: { value: "본관 3층" } });
    fireEvent.click(within(form).getByRole("button", { name: "방 만들기" }));
    expect(await screen.findByText("301호를 만들었어요.", {}, WAIT)).toBeInTheDocument();
    const room = card("301호");
    expect(within(room).getByText("0/2명")).toBeInTheDocument();
    expect(within(room).getByText("여 방")).toBeInTheDocument();
    expect(within(room).getByText("본관 3층")).toBeInTheDocument();

    pick("94 김하늘");
    pick("98 최예린");
    pick("95 김하람");
    expect(screen.getByText("3명 골랐어요")).toBeInTheDocument();
    // Two places for three people (DEC-167).
    expect(within(card("301호")).getByRole("button", { name: "2자리만 남았어요" })).toBeDisabled();
    pick("98 최예린");
    fireEvent.click(within(card("301호")).getByRole("button", { name: "고른 2명 이 방으로 보내기" }));
    // Gender warns, never blocks.
    expect(await screen.findByText(/2명을 301호에 넣었어요\. 확인할 방: 301호 성별 다름 1명/, {}, WAIT)).toBeInTheDocument();
    await idle();
    expect(chip()).toBe("배정 2 · 미배정 7 · 숙박 안 함 1");
    expect(roomOf(EVENT, person("95 김하람").participantId)).not.toBeNull();
    // Full now: no button, no choice in the list, and nobody goes in (DEC-167).
    pick("98 최예린");
    expect(within(card("301호")).getByRole("button", { name: "정원이 찼어요" })).toBeDisabled();
    fireEvent.click(screen.getByRole("combobox", { name: "보낼 방" }));
    expect(await screen.findByRole("option", { name: "301호 (2/2명)" })).toHaveAttribute("aria-disabled", "true");
  });

  it("puts the person back when another operator took the last place first (DEC-167)", async () => {
    const [r1] = seedRooms(EVENT, 1, null);
    await open();
    pick("94 김하늘");
    updateRoomAsOther(EVENT, r1, OWNER, { capacity: 1, expectedVersion: 0 });
    placeAsOtherOperator(EVENT, person("96 오세훈").participantId, r1);
    fireEvent.click(within(card("301호")).getByRole("button", { name: "고른 1명 이 방으로 보내기" }));
    expect(await screen.findByText(/그사이 301호에 자리가 부족해져 저장하지 않았어요/, {}, WAIT)).toBeInTheDocument();
    await idle();
    expect(within(pool()).getByText("94 김하늘")).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBeNull();
  });

  it("never offers someone who does not sleep over, and explains a NOT_LODGING refusal", async () => {
    const [r1] = seedRooms(EVENT, 1, null);
    await open();
    chooseOption(screen.getByLabelText("숙박"), "NOT_LODGING");
    const card97 = within(pool()).getByText("97 이수아").closest(".event-groups__pool-card") as HTMLElement;
    expect(within(card97).queryByRole("checkbox")).toBeNull();
    expect(within(card97).getByText("방에 넣을 수 없어요")).toBeInTheDocument();

    // The answer changes after this screen loaded: the server refuses the whole request.
    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    pick("94 김하늘");
    pick("96 오세훈");
    editApplication(EVENT, person("96 오세훈").participantId, { lodgingNights: [] });
    fireEvent.click(within(card("301호")).getByRole("button", { name: "고른 2명 이 방으로 보내기" }));
    expect(
      await screen.findByText(/숙박하지 않는 사람이 있어 아무것도 저장하지 않았어요 \(96 오세훈\)/, {}, WAIT),
    ).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBeNull();
    // The refused person is dropped from the pick; sending again works for the rest.
    await idle();
    expect(screen.getByText("1명 골랐어요")).toBeInTheDocument();
    fireEvent.click(within(card("301호")).getByRole("button", { name: "고른 1명 이 방으로 보내기" }));
    await screen.findByText(/^1명을 301호에 넣었어요\./, {}, WAIT);
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBe(r1);
  });

  it("puts a whole published group in one room and leaves out who does not sleep over", async () => {
    const group = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "97 이수아", "98 최예린"]) moveAsOtherOperator(EVENT, person(label).participantId, group);
    publishGroups(EVENT, OWNER, { expectedBoardVersion: 4, confirmUnassigned: true });
    const [r1] = seedRooms(EVENT, 1, 6);
    await open();
    const batch = screen.getByRole("region", { name: "조 단위로 넣기" });
    chooseOption(within(batch).getByLabelText("조"), group);
    chooseOption(within(batch).getByLabelText("방"), r1);
    expect(within(batch).getByText("숙박하지 않는 1명은 빼고 넣어요.")).toBeInTheDocument();
    fireEvent.click(within(batch).getByRole("button", { name: "1조 2명 넣기" }));
    expect(await screen.findByText(/1조 2명을 301호에 넣었어요/, {}, WAIT)).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBe(r1);
    expect(roomOf(EVENT, person("97 이수아").participantId)).toBeNull();
    // The 조 filter reads the same published group.
    const filters = screen.getByRole("group", { name: "참가자 거르기" });
    chooseOption(within(filters).getByLabelText("배정 상태"), "all");
    chooseOption(within(filters).getByLabelText("조"), group);
    expect(screen.getByRole("heading", { name: "참가자 3명" })).toBeInTheDocument();
  });

  it("자동 배정 keeps a published group together within capacity and gender and leaves who has no gender to the operator (DEC-105)", async () => {
    const group = seedGroup(EVENT, "1조");
    for (const label of ["94 김하늘", "97 윤가은"]) moveAsOtherOperator(EVENT, person(label).participantId, group);
    publishGroups(EVENT, OWNER, { expectedBoardVersion: 3, confirmUnassigned: true });
    // 301호·303호 남 2명, 302호·304호 여 2명.
    const [r301, r302, r303, r304] = seedRooms(EVENT, 4, 2);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "자동 배정" }));
    expect(await findNotice("8명을 방에 넣었어요. 1명은 성별 정보가 없어요. 직접 배정해 주세요.")).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBe(r302);
    expect(roomOf(EVENT, person("97 윤가은").participantId)).toBe(r302);
    expect(roomOf(EVENT, person("94 이수아").participantId)).toBe(r304);
    for (const label of ["95 김하람", "96 박서준", "정민호", "96 오세훈"]) expect([r301, r303]).toContain(roomOf(EVENT, person(label).participantId));
    // 집회만 참석은 넣지 않고, 성별 답이 없는 사람은 자동 배정하지 않는다(방은 무조건 동성).
    expect(roomOf(EVENT, person("97 이수아").participantId)).toBeNull();
    expect(roomOf(EVENT, person("95 한지우").participantId)).toBeNull();
    // Nothing was published: the participant view still waits for 공개.
    expect(roomPublications(EVENT)).toHaveLength(0);
    await idle();
    fireEvent.click(screen.getByRole("button", { name: "자동 배정" }));
    expect(await findNotice("더 넣을 수 있는 사람이 없어요. 1명은 성별 정보가 없어요. 직접 배정해 주세요.")).toBeInTheDocument();
  });

  it("배정 초기화 empties the rooms or deletes them in one request and leaves the publication until 공개", async () => {
    const [r301, r302] = seedRooms(EVENT, 2, 4);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, r301);
    placeAsOtherOperator(EVENT, person("97 윤가은").participantId, r302);
    await open();
    await idle();

    const entry = screen.getByRole("button", { name: "배정 초기화" });
    expect(entry).toHaveClass("scene-button--danger-text");
    fireEvent.click(entry);
    let dialog = screen.getByRole("dialog", { name: "배정을 초기화할까요?" });
    expect(within(dialog).getByRole("radio", { name: "사람만 빼기" })).toBeChecked();
    // Rooms have no leaders: no leader choice here.
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("2명을 미배정으로 돌려요. 공개한 숙소는 다시 공개하기 전까지 그대로 보여요.");
    fireEvent.click(within(dialog).getByRole("button", { name: "초기화" }));
    expect(await findNotice("2명을 미배정으로 뺐어요.")).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBeNull();
    expect(roomOf(EVENT, person("97 윤가은").participantId)).toBeNull();
    expect(roomPublications(EVENT)).toHaveLength(0);
    await idle();
    expect(card("301호")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "배정 초기화" }));
    dialog = screen.getByRole("dialog", { name: "배정을 초기화할까요?" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "방까지 삭제" }));
    expect(dialog).toHaveTextContent("방 2개를 지워요.");
    expect(dialog).not.toHaveTextContent("0명");
    fireEvent.click(within(dialog).getByRole("button", { name: "초기화" }));
    expect(await findNotice("방 2개를 지웠어요.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "아직 방이 없어요" })).toBeInTheDocument(), WAIT);
  });

  it("배정 초기화 saves nothing when another operator changed the board after it loaded", async () => {
    const [r301] = seedRooms(EVENT, 1, 4);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, r301);
    await open();
    await idle();
    fireEvent.click(screen.getByRole("button", { name: "배정 초기화" }));
    placeAsOtherOperator(EVENT, person("96 박서준").participantId, r301);
    fireEvent.click(within(screen.getByRole("dialog", { name: "배정을 초기화할까요?" })).getByRole("button", { name: "초기화" }));
    expect(await findNotice("다른 운영자가 먼저 바꿔서 초기화하지 않았어요. 최신 상태를 확인하고 다시 눌러 주세요.")).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBe(r301);
    expect(roomOf(EVENT, person("96 박서준").participantId)).toBe(r301);
  });

  it("marks 다시 볼 것 after an application edit and clears it on 확인 without moving anyone (A11)", async () => {
    const [r1] = seedRooms(EVENT, 1, 6);
    const 하늘 = person("94 김하늘").participantId;
    const 서준 = person("96 박서준").participantId;
    placeAsOtherOperator(EVENT, 하늘, r1);
    placeAsOtherOperator(EVENT, 서준, r1);
    editApplication(EVENT, 하늘, { lodgingNights: [1] });
    editApplication(EVENT, 서준, { lodgingNights: [] });
    await open();

    const panel = screen.getByRole("region", { name: "⚑ 다시 볼 것 2명" });
    expect(within(panel).getByText("자는 밤이 바뀌었어요")).toBeInTheDocument();
    expect(within(panel).getByText("숙박을 뺐어요")).toBeInTheDocument();
    expect(within(card("301호")).getByRole("list", { name: "301호 경고" })).toHaveTextContent("숙박 안 함 1명");

    fireEvent.click(within(panel).getByRole("button", { name: "94 김하늘 확인" }));
    expect(await screen.findByText("94 김하늘 확인했어요. 방은 그대로예요.", {}, WAIT)).toBeInTheDocument();
    await idle();
    expect(screen.getByRole("region", { name: "⚑ 다시 볼 것 1명" })).toBeInTheDocument();
    expect(roomOf(EVENT, 하늘)).toBe(r1);

    // Someone who dropped lodging can be taken out from the panel.
    fireEvent.click(screen.getByRole("button", { name: "96 박서준 미배정으로 빼기" }));
    expect(await screen.findByText("96 박서준을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
    await idle();
    expect(screen.queryByRole("region", { name: /다시 볼 것/ })).toBeNull();
    expect(roomOf(EVENT, 서준)).toBeNull();
  });

  it("publishes after confirming 미배정 and people left in a room who no longer sleep over", async () => {
    const [r1] = seedRooms(EVENT, 1, 6);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, r1);
    placeAsOtherOperator(EVENT, person("96 박서준").participantId, r1);
    editApplication(EVENT, person("96 박서준").participantId, { lodgingNights: [] });
    await open();

    fireEvent.click(screen.getByRole("button", { name: "참가자에게 공개" }));
    let dialog = await screen.findByRole("dialog", { name: "참가자에게 숙소를 공개할까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "공개" }));
    expect(await screen.findByText("미배정 7명, 방에 남은 숙박 안 함 1명을 두고 공개할까요?", {}, WAIT)).toBeInTheDocument();
    dialog = screen.getByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "확인하고 공개" })).toBeEnabled());
    expect(within(dialog).getByText(/방에 넣은 뒤 숙박을 뺀 1명\(96 박서준\)이 방에 남아 있어요/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "방이 정해진 참가자에게 알림 보내기" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "확인하고 공개" }));
    expect(await screen.findByText(/참가자에게 숙소를 공개했어요\. 방이 바뀐 사람 2명 · 미배정 7명 · 경고가 있는 방 1개 · 알림 보내지 않음/, {}, WAIT)).toBeInTheDocument();
    expect(roomPublications(EVENT)).toHaveLength(1);
    expect(roomPublications(EVENT)[0].rooms[0].memberIds).toHaveLength(2);
    await idle();
    expect(screen.getByText(/마지막 공개/)).toBeInTheDocument();

    // Same board again: nothing new is published.
    fireEvent.click(screen.getByRole("button", { name: "참가자에게 공개" }));
    dialog = await screen.findByRole("dialog", { name: "참가자에게 숙소를 공개할까요?" });
    expect(within(dialog).getByText("바뀐 내용 없음")).toBeInTheDocument();
  });

  it("shows 참가자가 보는 범위 read-only on an ended event (#906)", async () => {
    seedRooms(EVENT, 2, 4);
    await open(0, "ENDED");
    const scope = await screen.findByRole("radiogroup", { name: "방 배정표 공개 범위" }, WAIT);
    for (const radio of within(scope).getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.getByText("종료한 행사라 바꿀 수 없어요.")).toBeInTheDocument();
  });

  it("sets 참가자가 보는 범위 and edits, reorders and deletes rooms", async () => {
    seedRooms(EVENT, 2, 4);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, null);
    await open();
    const scope = await screen.findByRole("radiogroup", { name: "방 배정표 공개 범위" }, WAIT);
    expect(within(scope).getByRole("radio", { name: "전체 방 배정표까지 (기본)" })).toBeChecked();
    fireEvent.click(within(scope).getByRole("radio", { name: "같은 방 사람까지" }));
    expect(await screen.findByText("참가자가 같은 방 사람까지 보도록 바꿨어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(scope).getByRole("radio", { name: "같은 방 사람까지" })).toBeChecked());

    menu("302호");
    fireEvent.click(screen.getByRole("button", { name: "302호 앞으로" }));
    await idle();
    await waitFor(() => {
      const titles = screen.getAllByRole("article").map((item) => item.getAttribute("aria-labelledby"));
      expect(screen.getAllByRole("article")[0]).toHaveAccessibleName("302호");
      expect(titles).toHaveLength(2);
    });

    menu("302호");
    // The menu's destructive item is red text, not the plain "수정하기" look (#577, #715).
    expect(screen.getByRole("button", { name: "302호 지우기" })).toHaveClass("scene-button--danger-text");
    expect(screen.getByRole("button", { name: "302호 수정하기" })).toHaveClass("scene-button--tertiary");
    fireEvent.click(screen.getByRole("button", { name: "302호 수정하기" }));
    const edit = screen.getByRole("form", { name: "302호 수정하기" });
    fireEvent.change(within(edit).getByLabelText("방 이름"), { target: { value: "302호 (가족방)" } });
    fireEvent.change(within(edit).getByLabelText("정원"), { target: { value: "" } });
    fireEvent.click(within(edit).getByRole("button", { name: "저장" }));
    expect(await screen.findByText("302호 (가족방)을 고쳤어요.", {}, WAIT)).toBeInTheDocument();
    await idle();
    expect(within(card("302호 (가족방)")).getByText(/정원 없음/)).toBeInTheDocument();

    menu("301호");
    fireEvent.click(screen.getByRole("button", { name: "301호 지우기" }));
    const dialog = screen.getByRole("dialog", { name: "301호를 지울까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("301호를 지웠어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("keeps the version 수정하기 opened with after the board is read again, so a late save does not undo another edit (#732)", async () => {
    seedRoomRoster(EVENT, 4);
    const [first] = seedRooms(EVENT, 2);
    await open();
    menu("301호");
    fireEvent.click(screen.getByRole("button", { name: "301호 수정하기" }));
    expect(within(screen.getByRole("form", { name: "301호 수정하기" })).getByLabelText("정원")).toHaveValue("6");

    // Another operator changes the capacity; this screen reads the board again behind the open form.
    updateRoomAsOther(EVENT, first, OWNER, { capacity: 4, expectedVersion: 0 });
    await refocus("/room-board");
    const edit = screen.getByRole("form", { name: "301호 수정하기" });
    expect(within(edit).getByLabelText("정원")).toHaveValue("6");
    fireEvent.change(within(edit).getByLabelText("방 이름"), { target: { value: "301호 (큰방)" } });
    fireEvent.click(within(edit).getByRole("button", { name: "저장" }));

    expect(await screen.findByText(/다른 운영자가 이 방을 먼저 고쳐서 저장하지 않았어요/, {}, WAIT)).toBeInTheDocument();
    // The form now shows the room as it is.
    const latest = screen.getByRole("form", { name: "301호 수정하기" });
    expect(within(latest).getByLabelText("정원")).toHaveValue("4");
    expect(within(latest).getByLabelText("방 이름")).toHaveValue("301호");

    fireEvent.change(within(latest).getByLabelText("방 이름"), { target: { value: "301호 (큰방)" } });
    fireEvent.click(within(latest).getByRole("button", { name: "저장" }));
    expect(await screen.findByText("301호 (큰방)을 고쳤어요.", {}, WAIT)).toBeInTheDocument();
    await idle();
    menu("301호 (큰방)");
    fireEvent.click(screen.getByRole("button", { name: "301호 (큰방) 수정하기" }));
    expect(within(screen.getByRole("form", { name: "301호 (큰방) 수정하기" })).getByLabelText("정원")).toHaveValue("4");
  });

  it("makes numbered rooms in one go and fills them with 200 people", async () => {
    seedRoomRoster(EVENT, 200);
    await open();
    const eligible = Number(/미배정 (\d+)/.exec(chip())![1]);
    expect(eligible).toBeGreaterThan(150);
    fireEvent.click(screen.getByRole("button", { name: "방 추가" }));
    fireEvent.click(screen.getByRole("radio", { name: "번호로 여러 개" }));
    const form = screen.getByRole("form", { name: "번호로 여러 방 만들기" });
    fireEvent.change(within(form).getByLabelText("끝 번호"), { target: { value: "340" } });
    // No capacity: a room of six takes no more than six (DEC-167).
    fireEvent.change(within(form).getByLabelText("정원"), { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "301호~340호 40개 만들기" }));
    expect(await findNotice("방 40개를 만들었어요.")).toBeInTheDocument();
    await idle();

    // Everyone visible at once: one request of up to 200.
    fireEvent.click(screen.getByRole("checkbox", { name: "전체 선택" }));
    chooseOptionByLabel(screen.getByLabelText("보낼 방"), /^301호/);
    fireEvent.click(screen.getByRole("button", { name: "보내기" }));
    expect(await findNotice(new RegExp(`${eligible}명을 301호에 넣었어요`))).toBeInTheDocument();
    await idle();
    expect(chip()).toMatch(new RegExp(`^배정 ${eligible} · 미배정 0`));
    // 숙박 안 함만 남아도 숙박하는 사람을 모두 넣은 것으로 본다(#676).
    expect(screen.getByText("숙박하는 사람을 모두 방에 넣었어요.")).toBeInTheDocument();
  }, 30000);

  it("reads the board once after a numbered batch, also when it stops halfway", async () => {
    seedRooms(EVENT, 1, 6);
    await open();
    let boardReads = 0;
    let creates = 0;
    const count = ({ request }: { request: Request }) => {
      const path = new URL(request.url).pathname;
      if (request.method === "GET" && path.endsWith("/room-board")) boardReads += 1;
    };
    server.events.on("request:start", count);
    // The third new room fails on the server (after 301호 exists, 302·303 are made, 304 fails).
    server.use(
      http.post("/api/v1/operator/events/:eventId/rooms", () => {
        creates += 1;
        return creates === 3 ? HttpResponse.json({ code: "INTERNAL_ERROR", status: 500 }, { status: 500 }) : undefined;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "방 추가" }));
    fireEvent.click(screen.getByRole("radio", { name: "번호로 여러 개" }));
    const form = screen.getByRole("form", { name: "번호로 여러 방 만들기" });
    fireEvent.change(within(form).getByLabelText("끝 번호"), { target: { value: "306" } });
    fireEvent.click(within(form).getByRole("button", { name: "301호~306호 6개 만들기" }));
    expect(await findNotice(/^방 2개를 만든 뒤 멈췄어요\. 결과를 확인하지 못했어요/)).toBeInTheDocument();
    await idle();
    server.events.removeListener("request:start", count);
    // 301호 was there already (skipped by name), 302·303 were made; the board was read once, after the batch.
    expect(boardReads).toBe(1);
    expect(screen.getAllByRole("article").map((item) => item.querySelector("h3")?.textContent)).toEqual(["301호", "302호", "303호"]);
  });

  it("is read-only without ROOM_WRITE and when the event ended", async () => {
    revokePermissions(EVENT, localUsers[0].userId, ["ROOM_WRITE"]);
    await open();
    expect(screen.getByText("숙소 권한이 없어 배정판만 볼 수 있어요. 행사 Owner에게 권한을 요청해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "참가자에게 공개" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "방 추가" })).toBeNull();
  });
});

describe("옮긴 결과를 먼저 보여 준다 (#1467)", () => {
  const send = () => fireEvent.click(within(card("302호")).getByRole("button", { name: "고른 1명 이 방으로 보내기" }));
  const inRoom = (room: string, label: string) => within(card(room)).queryByRole("checkbox", { name: `${label} 고르기` }) !== null;

  async function openWithOne() {
    const [r301, r302] = seedRooms(EVENT, 2, 4);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, r301);
    await open();
    await idle();
    pick("94 김하늘");
    return { r301, r302 };
  }

  it("shows the person in the new room while the save is still on its way, and does not wait for the read after it", async () => {
    const { r302 } = await openWithOne();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let releaseRead = () => {};
    const heldRead = new Promise<void>((resolve) => (releaseRead = resolve));
    server.use(
      http.post("/api/v1/operator/events/:eventId/room-assignments", async () => void (await held)),
      http.get("/api/v1/operator/events/:eventId/room-board", async () => void (await heldRead)),
    );
    send();
    await waitFor(() => expect(inRoom("302호", "94 김하늘")).toBe(true));
    expect(inRoom("301호", "94 김하늘")).toBe(false);
    expect(within(card("302호")).getByText("1/4명")).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).not.toBe(r302);

    release();
    expect(await findNotice(/^1명을 302호에 넣었어요\./)).toBeInTheDocument();
    expect(roomOf(EVENT, person("94 김하늘").participantId)).toBe(r302);
    // The board is still being read, and the next move is already possible.
    expect(screen.getByRole("button", { name: "참가자에게 공개" })).toBeEnabled();
    releaseRead();
    await idle();
    expect(inRoom("302호", "94 김하늘")).toBe(true);
  });

  it("puts the person back when the save fails, even when the board cannot be read again", async () => {
    await openWithOne();
    server.use(
      http.post("/api/v1/operator/events/:eventId/room-assignments", async () => {
        await delay(50);
        return HttpResponse.json({ code: "INTERNAL_ERROR", status: 500 }, { status: 500 });
      }),
      http.get("/api/v1/operator/events/:eventId/room-board", () => HttpResponse.json({ code: "INTERNAL_ERROR", status: 500 }, { status: 500 })),
    );
    send();
    await waitFor(() => expect(inRoom("302호", "94 김하늘")).toBe(true));
    expect(await findNotice(/결과를 확인하지 못했어요/)).toBeInTheDocument();
    expect(inRoom("301호", "94 김하늘")).toBe(true);
    expect(inRoom("302호", "94 김하늘")).toBe(false);
  });
});

describe("memo로 다시 그리기를 줄인 방 카드 (#1169)", () => {
  it("still shows a pick, a filter and another operator's placement on the card and its rows", async () => {
    const [r301] = seedRooms(EVENT, 1, 6);
    placeAsOtherOperator(EVENT, person("94 김하늘").participantId, r301);
    placeAsOtherOperator(EVENT, person("95 김하람").participantId, r301);
    await open();
    await idle();
    const row = (label: string) => within(card("301호")).getByRole("checkbox", { name: `${label} 고르기` }).closest("li")!;

    pick("94 김하늘");
    expect(row("94 김하늘")).toHaveClass("event-groups__member--checked");
    expect(row("95 김하람")).not.toHaveClass("event-groups__member--checked");
    expect(within(card("301호")).queryByRole("button", { name: /이 방으로 보내기/ })).toBeNull();

    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "하람" } });
    expect(row("94 김하늘")).toHaveClass("event-groups__member--dim");
    expect(row("95 김하람")).not.toHaveClass("event-groups__member--dim");
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "" } });
    expect(row("94 김하늘")).not.toHaveClass("event-groups__member--dim");

    // Another operator puts someone in the room; the board is read again.
    placeAsOtherOperator(EVENT, person("96 박서준").participantId, r301);
    await refocus("/room-board");
    await waitFor(() => expect(within(card("301호")).getByRole("checkbox", { name: "96 박서준 고르기" })).toBeInTheDocument(), WAIT);
    expect(card("301호").querySelector(".event-groups__card-size")?.textContent).toBe("3/6명");
    expect(row("94 김하늘")).toHaveClass("event-groups__member--checked");
  });
});
