import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { nameTagOf } from "../design/pieceTemplates";
import { readEventDesign, writeEventDesign } from "../mocks/eventDesignStore";
import { localUsers } from "../mocks/fixtures/seed";
import { writeNameTagTemplate } from "../mocks/nameTagTemplateStore";
import { publishParticipantRooms } from "../mocks/participantRoomStore";
import { publishAsOtherOperator, seedScheduleItem } from "../mocks/scheduleStore";
import { posterIdOf, savePoster } from "../mocks/shareCardStore";
import { RETREAT, seedRetreat } from "../test/summarySeed";
import { defaultSettings, type SignSettings } from "./signSettings";

const OWNER = localUsers[0].userId;
const print = vi.fn();
const saved = () => readEventDesign(RETREAT, "signs", OWNER) as { document: SignSettings | null; version: number };
const member = (name: string) => ({ participantId: crypto.randomUUID(), name, cohort: "94", gender: "여" });

beforeEach(async () => {
  vi.stubGlobal("print", print);
  seedRetreat();
  publishParticipantRooms(RETREAT, [
    { roomId: "r1", name: "301호", locationNote: "본관 3층", members: [member("가나다")] },
    { roomId: "r2", name: "302호", locationNote: null, members: [] },
  ]);
  seedScheduleItem(RETREAT, { day: 1, startTime: "12:00", title: "점심", place: "식당" });
  seedScheduleItem(RETREAT, { day: 1, startTime: "22:00", title: "점검", place: "운영실", audience: "STAFF" });
  publishAsOtherOperator(RETREAT);
  await login({ userId: OWNER });
});

afterEach(() => {
  print.mockClear();
  vi.unstubAllGlobals();
});

async function openSigns() {
  render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/print`]}>
      <App />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "안내 표지" }));
  await screen.findByRole("group", { name: "표지 종류" });
}
const kind = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "표지 종류" })).getByRole("button", { name }));

describe("안내 표지", () => {
  it("공개한 방마다 한 장씩, 고른 방만 인쇄한다", async () => {
    await openSigns();
    expect(await screen.findByRole("img", { name: "301호 표지" })).toBeInTheDocument();
    expect(screen.getByText("A4 2장")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "302호" }));
    expect(screen.getByText("A4 1장")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it("고른 디자인과 색을 저절로 저장하고 다시 열면 그대로다", async () => {
    await openSigns();
    fireEvent.click(await screen.findByRole("button", { name: /밤하늘$/ }));
    fireEvent.click(screen.getByRole("button", { name: "하나씩 다르게" }));
    await waitFor(() => expect(saved().document).toMatchObject({ design: "night", each: true }), { timeout: 3000 });
    kind("차량");
    // 공개한 차량이 없어도 디자인은 보고 고른다. 찍을 것은 없다.
    expect(screen.getByRole("img", { name: "1호차 표지" })).toBeInTheDocument();
    expect(screen.getByText("예시")).toBeInTheDocument();
    expect(screen.getByText("A4 0장")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "인쇄" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /밤하늘$/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("장소는 공개 일정에서 가져오고, 화살표를 바꾸고 직접 더하고 뺀다", async () => {
    await openSigns();
    kind("장소");
    expect(await screen.findByRole("img", { name: "식당 표지" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "운영실 표지" })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "식당 화살표" })).getByRole("button", { name: "왼쪽" }));
    fireEvent.change(screen.getByLabelText("장소 이름"), { target: { value: "화장실" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    expect(screen.getByRole("img", { name: "화장실 표지" })).toBeInTheDocument();
    await waitFor(
      () =>
        expect(saved().document?.places).toEqual([
          { name: "식당", way: "left", added: false },
          { name: "화장실", way: "right", added: true },
        ]),
      { timeout: 3000 },
    );
    fireEvent.click(screen.getByRole("button", { name: "화장실 빼기" }));
    expect(screen.queryByRole("img", { name: "화장실 표지" })).not.toBeInTheDocument();
  });

  it("직접 꾸민 것은 그 종류에만 저장된다", async () => {
    await openSigns();
    fireEvent.click(await screen.findByRole("button", { name: /잎사귀$/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "직접 꾸미기" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "직접 꾸미기" }));
    fireEvent.click(await screen.findByRole("button", { name: "텍스트" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("button", { name: /직접 꾸민 것$/ })).toHaveAttribute("aria-pressed", "true");
    expect(readEventDesign(RETREAT, "sign-room", OWNER)).toMatchObject({ version: 1 });
    kind("장소");
    expect(screen.queryByRole("button", { name: /직접 꾸민 것$/ })).not.toBeInTheDocument();
  });

  it("AI가 그린 테두리는 그 포스터를 쓰는 동안 쓰고, 다른 포스터를 올리면 쓰지 않는다", async () => {
    const images = { poster: "data:image/jpeg;base64,/9j/", card: "data:image/jpeg;base64,/9j/" };
    const art = "data:image/jpeg;base64,/9j/4A==";
    const pictures = async () => [...(await screen.findByRole("img", { name: "301호 표지" })).querySelectorAll("img")].map((one) => one.getAttribute("src"));
    savePoster(RETREAT, images);
    writeEventDesign(RETREAT, "sign-frame", OWNER, { poster: posterIdOf(RETREAT), art, name: "#1c51ad", text: "#5a2c0c", panel: null }, 0);
    writeNameTagTemplate(RETREAT, OWNER, nameTagOf(art, { paper: "#ffe566", ink: "#5a2c0c", color: "#1c51ad", onArt: "#1c51ad" }), 0);
    await openSigns();
    expect(await pictures()).toEqual([art]);
    // 주제가 그림에 박힌 명찰은 바탕으로 깔지 않는다. 표지 글자와 겹친다.
    expect(screen.queryByRole("button", { name: /명찰과 같게$/ })).not.toBeInTheDocument();
    // 글자색은 그림에 맞춰 정해져 있어 고르지 않는다.
    expect(screen.queryByRole("button", { name: "하나씩 다르게" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /밤하늘$/ }));
    expect(screen.getByRole("button", { name: "하나씩 다르게" })).toBeInTheDocument();
    cleanup();

    savePoster(RETREAT, images);
    await openSigns();
    fireEvent.click(await screen.findByRole("button", { name: /포스터$/ }));
    expect(await pictures()).toEqual([expect.stringContaining(posterIdOf(RETREAT)!)]);
  });

  it("다른 운영자가 먼저 바꿨으면 그쪽 것을 보이고 알린다", async () => {
    await openSigns();
    await screen.findByRole("img", { name: "301호 표지" });
    writeEventDesign(RETREAT, "signs", OWNER, { ...defaultSettings(false), design: "rainbow" }, 0);
    fireEvent.click(screen.getByRole("button", { name: /밤하늘$/ }));
    expect(await screen.findByRole("alert", undefined, { timeout: 3000 })).toHaveTextContent("다른 운영자가 먼저 바꿔서 최신 내용을 불러왔어요.");
    expect(screen.getByRole("button", { name: /무지개$/ })).toHaveAttribute("aria-pressed", "true");
  });
});
