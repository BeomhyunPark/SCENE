import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { chooseDesignDraft, findDesignDraft, fixDesignDraft, listDesignDrafts, startDesignDrafts, stepDesignDraft } from "../mocks/designDraftStore";
import { readEventDesign } from "../mocks/eventDesignStore";
import { localUsers } from "../mocks/fixtures/seed";
import { readNameTagTemplate, writeNameTagTemplate } from "../mocks/nameTagTemplateStore";
import { setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { posterIdOf, savePoster } from "../mocks/shareCardStore";
import { emptyTemplate, type Template } from "../nameTag/template";
import { RETREAT, seedRetreat } from "../test/summarySeed";
import * as compose from "./compose";
import { layOut } from "./layout";

const OWNER = localUsers[0].userId;
const JPEG = "data:image/jpeg;base64,/9j/";

// jsdom에는 캔버스와 그림 해독이 없다. 글자를 맞추는 셈은 layout.test.ts가, 그린 모습은 화면 캡처가 본다.
vi.mock("./compose", async (original) => ({
  ...(await original<typeof import("./compose")>()),
  loadPicture: vi.fn(() => Promise.resolve(new Image())),
  readyDesign: vi.fn(() => Promise.resolve()),
  laidOut: vi.fn(() => ({ placed: [], notes: [] })),
  draw: vi.fn(() => document.createElement("canvas")),
  drawArt: vi.fn(() => document.createElement("canvas")),
  drawLetters: vi.fn(),
  measure: (text: string) => [...text].length * 90,
  drawHall: vi.fn(() => document.createElement("canvas")),
  groundOf: vi.fn(() => () => ({ dark: 0, light: 0 })),
  jpegUrl: vi.fn(() => JPEG),
}));
vi.mock("./print/printSheet", () => ({ enlarged: vi.fn(() => new Promise(() => undefined)), printJpg: vi.fn(), printPdf: vi.fn() }));
vi.mock("./bookletBack", () => ({ bookletBack: () => JPEG }));
vi.mock("../booklet/coverArt", () => ({ coverArt: () => Promise.resolve({ front: JPEG, back: JPEG, darkBack: true }) }));

const open = () =>
  render(
    <MemoryRouter initialEntries={[`/events/${RETREAT}/design`]}>
      <App />
    </MemoryRouter>,
  );
const drafts = () => listDesignDrafts(RETREAT).drafts;
const tagOf = () => (readNameTagTemplate(RETREAT, OWNER) as { template: Template | null }).template;
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const enabled = async (name: string) => {
  const found = await button(name);
  await waitFor(() => expect(found).toBeEnabled());
  return found;
};

/** 포스터까지 된 시안 셋. `minutes` 전에 만들었다. */
function seedTrio(minutes = 0, { wish = "", theme = "" } = {}) {
  vi.setSystemTime(Date.now() - minutes * 60_000);
  startDesignDrafts(RETREAT, wish, theme, "");
  vi.useRealTimers();
  for (const { draftId } of drafts().slice(0, 3)) for (let i = 0; i < 2; i++) stepDesignDraft(findDesignDraft(RETREAT, draftId)!, false);
  return drafts().slice(0, 3).map((draft) => draft.draftId);
}

/** 포스터까지 된 시안 하나를 연 화면. */
async function openBoard() {
  seedTrio();
  open();
  fireEvent.click(await button("시안 1"));
  await button("명찰·표지·현수막까지 만들기");
}

afterEach(() => vi.unstubAllGlobals());
beforeEach(async () => {
  seedRetreat();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as unknown as null);
  vi.mocked(compose.laidOut).mockReturnValue({ placed: [], notes: [] });
  vi.mocked(compose.loadPicture).mockImplementation(() => Promise.resolve(new Image()));
  await login({ userId: OWNER });
});

describe("디자인 (DEC-190)", () => {
  it("한 줄에서 시안 셋, 고른 시안에서 명찰과 카드까지, 바꾸면 모두 이어진다", async () => {
    open();
    fireEvent.change(await screen.findByLabelText("원하는 느낌(선택)"), { target: { value: "시원하게" } });
    fireEvent.click(await button("AI로 디자인하기"));
    fireEvent.click(await button("시안 1"));
    expect(drafts()).toHaveLength(3);
    expect(drafts().every((draft) => draft.wish === "시원하게" && draft.letters)).toBe(true);
    // 고르지 않은 시안의 가로 그림은 만들지 않고, 아직 만들지 않은 것은 빈칸으로도 보이지 않는다.
    expect(await screen.findByRole("img", { name: "책자 표지" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "명찰" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "현수막" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /표지$/ })).not.toBeInTheDocument();
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    expect(await screen.findByRole("heading", { name: "현수막" })).toBeInTheDocument();
    fireEvent.click(await enabled("이 디자인으로 바꾸기"));
    expect(await screen.findByText("이 디자인으로 바꿨어요.")).toBeInTheDocument();
    expect(drafts().map((draft) => draft.landscape)).toEqual([true, false, false]);
    expect(drafts()[0].chosen).toBe(true);
    expect(posterIdOf(RETREAT)).not.toBeNull();
    expect(tagOf()!.front.elements.map((element) => element.id)).toContain("design-name");
    expect(readEventDesign(RETREAT, "hall-screen", OWNER)).toMatchObject({ version: 1 });
    expect(readEventDesign(RETREAT, "signs", OWNER)).toMatchObject({ version: 1, document: { design: "photo", color: "#0f4f57", kinds: { room: { roster: true, custom: false } } } });
    expect(readEventDesign(RETREAT, "sign-frame", OWNER)).toMatchObject({ version: 1, document: { poster: posterIdOf(RETREAT), art: JPEG } });
    expect(readEventDesign(RETREAT, "booklet-cover", OWNER)).toMatchObject({ version: 1, document: { poster: posterIdOf(RETREAT), back: JPEG } });
    expect(screen.getByRole("img", { name: "명찰 앞면" })).toBeInTheDocument();

    // 방금 넣은 것은 직접 꾸민 것이 아니니, 다른 시안으로 바꿀 때 묻지 않는다.
    fireEvent.click(screen.getByRole("button", { name: "시안 2" }));
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    fireEvent.click(await enabled("이 디자인으로 바꾸기"));
    expect(await screen.findByText("이 디자인으로 바꿨어요.")).toBeInTheDocument();
    expect(readEventDesign(RETREAT, "signs", OWNER)).toMatchObject({ version: 2, document: { color: "#1c51ad" } });
  });

  it("포스터와 현수막은 인쇄소에 보낼 크기와 파일을 골라 받는다", async () => {
    await openBoard();
    fireEvent.click(await enabled("포스터 다운로드"));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "포스터 다운로드" })).getByRole("button", { name: "취소" }));
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "다운로드" })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("button", { name: "다운로드" })[1]);
    expect(await screen.findByRole("dialog", { name: "현수막 다운로드" })).toBeInTheDocument();
  });

  it("가로 그림을 만드는 동안 보던 포스터와 책자는 그대로 있다", async () => {
    await openBoard();
    expect(await screen.findByRole("img", { name: "책자 표지" })).toBeInTheDocument();
    vi.mocked(compose.loadPicture).mockImplementation((src) => (src.includes("landscape") ? new Promise(() => undefined) : Promise.resolve(new Image())));
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    expect(await screen.findByText("1분 반쯤 걸려요")).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(compose.loadPicture).mock.calls.some(([src]) => src.includes("landscape"))).toBe(true));
    expect(screen.getByRole("img", { name: "책자 표지" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /포스터$/ })).toBeInTheDocument();
  });

  it("직접 꾸민 명찰은 묻고, 그대로 두기면 나머지만 바꾼다", async () => {
    const mine = emptyTemplate(90, 55);
    writeNameTagTemplate(RETREAT, OWNER, mine, 0);
    await openBoard();
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    fireEvent.click(await enabled("이 디자인으로 바꾸기"));
    const dialog = await screen.findByRole("dialog", { name: "직접 꾸민 명찰도 바꿀까요?" });
    expect(posterIdOf(RETREAT)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "그대로 두기" }));
    expect(await screen.findByText("이 디자인으로 바꿨어요.")).toBeInTheDocument();
    expect(tagOf()).toEqual(mine);
    expect(posterIdOf(RETREAT)).not.toBeNull();
  });

  it("열기는 보고 있는 디자인을 연다: 쓰기 전이면 바꾸고, 쓰는 중이면 바로 연다", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await openBoard();
    // 책자도 다 만들기 전에는 이 디자인으로 열 수 없다.
    expect(await screen.findByRole("img", { name: "책자 표지" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "열기" })).not.toBeInTheDocument();
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    await enabled("이 디자인으로 바꾸기");
    const back = () => fireEvent.click(screen.getAllByRole("link", { name: "디자인" }).find((link) => link.classList.contains("scene-back-link"))!);
    const piece = async (name: string) => within((await screen.findByRole("heading", { name })).closest("li")!).findByRole("button", { name: "열기" });
    fireEvent.click(await piece("명찰"));
    let dialog = await screen.findByRole("dialog", { name: "이 디자인으로 바꾸고 열까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(tagOf()).toBeNull();
    expect(posterIdOf(RETREAT)).toBeNull();

    fireEvent.click(await piece("명찰"));
    dialog = await screen.findByRole("dialog", { name: "이 디자인으로 바꾸고 열까요?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "바꾸고 열기" }));
    expect(await screen.findByRole("heading", { name: "명찰", level: 1 })).toBeInTheDocument();
    expect((await screen.findAllByText("홍길동")).length).toBeGreaterThan(0);
    back();

    // 공개한 방이 없어도 이 디자인의 표지가 보인다.
    fireEvent.click(await piece("방 표지"));
    expect(await screen.findByRole("img", { name: "201호 표지" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    back();

    // 집회 일정이 없어도 큰 화면을 꾸민다.
    fireEvent.click(await piece("큰 화면"));
    expect(await screen.findByRole("heading", { name: "큰 화면 디자인" })).toBeInTheDocument();
    expect((await screen.findAllByText("저녁 집회")).length).toBeGreaterThan(0);

    // 그사이 다른 포스터를 올렸으면 책자는 그 포스터라, 다시 묻는다.
    savePoster(RETREAT, { poster: JPEG, card: JPEG });
    back();
    await enabled("이 디자인으로 바꾸기");
    fireEvent.click(await piece("책자"));
    expect(await screen.findByRole("dialog", { name: "이 디자인으로 바꾸고 열까요?" })).toBeInTheDocument();
  });

  it("한 곳을 저장하지 못하면 그 이름을 알리고 나머지는 바꾼다", async () => {
    server.use(http.put("/api/v1/operator/events/:eventId/designs/hall-screen", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    await openBoard();
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    fireEvent.click(await enabled("이 디자인으로 바꾸기"));
    expect(await screen.findByText("큰 화면은 바꾸지 못했어요. 나머지는 바꿨어요.")).toBeInTheDocument();
    expect(tagOf()).not.toBeNull();
  });

  it("고칠 점을 쓰면 고친 시안이 열리고 전의 것도 남는다", async () => {
    await openBoard();
    fireEvent.change(screen.getByLabelText("고칠 점"), { target: { value: "날짜를 더 크게" } });
    fireEvent.click(await enabled("수정하기"));
    await waitFor(() => expect(drafts()).toHaveLength(4));
    await waitFor(() => expect(drafts()[0].letters).not.toBeNull());
    expect(drafts()[0].wish).toBe("날짜를 더 크게");
    expect(await button("시안 4")).toBeInTheDocument();
    expect(await button("시안 1")).toHaveAttribute("aria-pressed", "true");
  });

  it("글자를 직접 옮기고 바꿔 저장하면 AI를 부르지 않고 모든 곳에 이어진다", async () => {
    await openBoard();
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    await enabled("이 디자인으로 바꾸기");
    vi.mocked(compose.laidOut).mockImplementation(({ draft, facts }, shape) =>
      layOut(shape, shape === "poster" ? draft.letters!.poster : draft.wideLetters![shape], facts, draft.verse, draft.letters!.palette, compose.measure, () => ({ dark: 0, light: 0 }), true),
    );
    const at = (shape: "poster" | "banner", slot: string) => {
      const [first] = drafts();
      return (shape === "poster" ? first.letters!.poster : first.wideLetters!.banner).find((one) => one.slot === slot);
    };
    const calls = vi.fn();
    server.events.on("request:start", ({ request }) => void (request.method === "POST" && request.url.includes("design-ai") && calls()));

    fireEvent.click(await enabled("직접 수정하기"));
    expect(await button("저장")).toBeDisabled();
    const before = at("poster", "dates")!;
    const dates = await button("날짜 옮기기");
    fireEvent.focus(dates);
    fireEvent.keyDown(dates, { key: "ArrowDown" });
    fireEvent.click(await button("색 #ffffff"));
    fireEvent.click(await button("행사 이름 옮기기").then((name) => (fireEvent.focus(name), screen.getByRole("button", { name: "빼기" }))));
    expect(screen.queryByRole("button", { name: "행사 이름 옮기기" })).not.toBeInTheDocument();
    fireEvent.click(await button("저장"));

    await button("직접 수정하기");
    expect(at("poster", "dates")!.y).toBeCloseTo(before.y + 4, 0);
    expect(at("poster", "dates")!.color).toBe("#ffffff");
    expect(at("banner", "dates")!.color).toBe("#ffffff");
    expect(at("poster", "event")).toBeUndefined();
    expect(at("banner", "event")).toBeDefined();
    expect(drafts()).toHaveLength(3);
    expect(calls).not.toHaveBeenCalled();
  });

  it("직접 고친 것을 저장하지 못하면 고친 것이 남고, 되돌리면 처음으로 간다", async () => {
    vi.mocked(compose.laidOut).mockImplementation(({ draft, facts }, shape) => layOut(shape, draft.letters!.poster, facts, "", draft.letters!.palette, compose.measure, () => ({ dark: 0, light: 0 }), true));
    server.use(http.put("*/design-ai/drafts/:draftId/letters", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await openBoard();
    fireEvent.click(await enabled("직접 수정하기"));
    const title = await button("제목 옮기기");
    fireEvent.keyDown(title, { key: "ArrowRight" });
    fireEvent.click(await enabled("저장"));
    expect(await screen.findByRole("alert")).toHaveTextContent("저장하지 못했어요");
    expect(screen.getByRole("button", { name: "제목 옮기기" })).toBeInTheDocument();
    fireEvent.click(await button("취소"));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "수정한 글자를 버릴까요?" })).getByRole("button", { name: "계속 수정하기" }));
    fireEvent.click(await button("되돌리기"));
    expect(await button("저장")).toBeDisabled();
    fireEvent.click(await button("취소"));
    expect(await button("직접 수정하기")).toBeInTheDocument();
  });

  it("글자가 겹치면 그린 결과와 문제를 보내 다시 놓게 한다", async () => {
    vi.mocked(compose.laidOut).mockReturnValue({ placed: [], notes: ["dates가 겹친다."] });
    const asked: unknown[] = [];
    server.use(
      http.post("/api/v1/operator/events/:eventId/design-ai/drafts/:draftId/letters", async ({ request, params }) => {
        asked.push(await request.json());
        return HttpResponse.json(drafts().find((draft) => draft.draftId === params.draftId));
      }),
    );
    open();
    fireEvent.click(await button("AI로 디자인하기"));
    await button("시안 3");
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(asked[0]).toEqual({ wide: false, picture: "/9j/", notes: ["dates가 겹친다."] });
  });

  it("만들다 만 시안은 다시 열면 이어서 만든다", async () => {
    startDesignDrafts(RETREAT, "", "", "");
    open();
    expect(await button("시안 3")).toBeInTheDocument();
    expect(drafts().every((draft) => draft.letters)).toBe(true);
  });

  it("고른 시안에서 만들던 디자인은 나갔다 와도 그대로 열린다", async () => {
    await openBoard();
    fireEvent.click(await button("시안 2"));
    fireEvent.click(await enabled("명찰·표지·현수막까지 만들기"));
    await enabled("이 디자인으로 바꾸기");
    cleanup();
    open();
    expect(await button("이 디자인으로 바꾸기")).toBeInTheDocument();
    expect(await button("시안 2")).toHaveAttribute("aria-pressed", "true");
  });

  it("쓰는 디자인은 새 시안이 쌓여도 남고, 새로 만들기에서 돌아가면 보던 시안으로 간다", async () => {
    const [chosen] = seedTrio(20, { wish: "시원하게", theme: "풍덩" });
    chooseDesignDraft(RETREAT, chosen);
    seedTrio(10);
    seedTrio(5, { wish: "따뜻하게", theme: "다시, 봄" });
    fixDesignDraft(RETREAT, drafts()[0].draftId, "날짜를 더 크게");
    open();
    expect(await button("시안 7, 쓰는 중")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(await button("시안 3"));
    fireEvent.click(await button(/새로\s*만들기/));
    expect(screen.getByLabelText("원하는 느낌(선택)")).toHaveValue("따뜻하게");
    expect(screen.getByLabelText("주제(선택)")).toHaveValue("다시, 봄");
    fireEvent.click(await button("돌아가기"));
    expect(await button("시안 3")).toHaveAttribute("aria-pressed", "true");
  });

  it("셋 다 멈추면 처음으로 돌아갈 수 있다", async () => {
    server.use(http.post("*/design-ai/drafts/:draftId/next", () => HttpResponse.json({ code: "AI_DAILY_LIMIT" }, { status: 429 })));
    startDesignDrafts(RETREAT, "시원하게", "", "");
    open();
    await waitFor(() => expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(Array(3).fill("오늘은 더 만들 수 없어요.")));
    fireEvent.click(await button("돌아가기"));
    expect(screen.getByLabelText("원하는 느낌(선택)")).toHaveValue("시원하게");
  });

  it("장면을 짜는 동안 다른 메뉴에 다녀와도 이어서 보인다", async () => {
    let answer = () => {};
    server.use(
      http.post("*/design-ai/drafts", async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        startDesignDrafts(RETREAT, "", "", "");
        return HttpResponse.json(listDesignDrafts(RETREAT));
      }),
    );
    open();
    fireEvent.click(await button("AI로 디자인하기"));
    expect(await screen.findByText("장면 정하기")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "운영 멤버" }));
    await screen.findByRole("heading", { name: "운영 멤버", level: 1 });
    fireEvent.click(screen.getByRole("link", { name: "디자인" }));
    expect(await screen.findByText("장면 정하기")).toBeInTheDocument();
    answer();
    expect(await button("시안 3")).toBeInTheDocument();
  });

  it("연결이 끊겨 답을 받지 못하면 멈추지 않고 이어 간다", async () => {
    server.use(http.post("*/design-ai/drafts/:draftId/next", () => HttpResponse.error(), { once: true }));
    startDesignDrafts(RETREAT, "", "", "");
    open();
    await button("시안 2");
    expect(screen.queryByRole("button", { name: "이어서 만들기" })).not.toBeInTheDocument();
    await waitFor(() => expect(drafts().every((draft) => draft.letters)).toBe(true), { timeout: 6_000 });
  }, 10_000);

  it("실패하면 쓴 글이 남고, 한 시안만 멈추면 그것만 이어서 만든다", async () => {
    open();
    fireEvent.change(await screen.findByLabelText("원하는 느낌(선택)"), { target: { value: "실패" } });
    fireEvent.click(await button("AI로 디자인하기"));
    expect(await screen.findByRole("alert")).toHaveTextContent("만들지 못했어요. 다시 시도해 주세요.");
    expect(screen.getByLabelText("원하는 느낌(선택)")).toHaveValue("실패");

    server.use(http.post("/api/v1/operator/events/:eventId/design-ai/drafts/:draftId/next", () => HttpResponse.json({ code: "AI_FAILED" }, { status: 502 }), { once: true }));
    fireEvent.change(screen.getByLabelText("원하는 느낌(선택)"), { target: { value: "" } });
    fireEvent.click(await button("AI로 디자인하기"));
    fireEvent.click(await button("이어서 만들기"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^시안/ })).toHaveLength(3));
  });

  it("서버에 그림 키가 없으면 메뉴도 화면도 없다", async () => {
    server.use(http.get("/api/v1/operator/design-ai", () => HttpResponse.json({ available: false })));
    open();
    expect(await screen.findByRole("link", { name: "운영 멤버" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "디자인", level: 1 })).not.toBeInTheDocument());
    expect(screen.queryByRole("link", { name: "디자인" })).not.toBeInTheDocument();
  });

  it("권한이 없거나 보관한 행사면 만들 수 없다", async () => {
    setLifecycle(RETREAT, "ARCHIVED", 3);
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("보관한 행사라 디자인을 바꿀 수 없어요.");
    expect(screen.queryByRole("button", { name: "AI로 디자인하기" })).not.toBeInTheDocument();
  });
});
