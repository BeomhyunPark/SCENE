import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { PLAN_SCHEDULE, PLAN_TASKS } from "../../mocks/fixtures/eventPlan";
import { eventPlanState } from "../../mocks/handlers/eventPlan";
import { problem } from "../../mocks/problem";
import { server } from "../../mocks/server";
import type { MaskBox } from "../schedulePastePhotos";
import type { PdfPage } from "./planPdf";
import { linesOf } from "./planMask";

// jsdom draws nothing: a page is its boxes, and what would be sent is written out.
vi.mock("./planPages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./planPages")>()),
  makePage: async (key: string, _canvas: unknown, boxes: MaskBox[], lines: unknown) => ({ key, lines, boxes, width: 100, height: 140, sourceUrl: `blob:${key}`, maskedUrl: `blob:${key}-m` }),
  sentImages: async (pages: { boxes: MaskBox[] }[]) => pages.map((page) => ({ mediaType: "image/jpeg", data: btoa(encodeURIComponent(page.boxes.map((box) => box.label ?? "손").join())) })),
}));
vi.mock("./planPdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./planPdf")>()),
  openPdf: async (file: File, room: number) => {
    if (file.name === "bad.pdf") throw new Error("unreadable");
    const page = (text: string): PdfPage => ({
      lines: linesOf([{ text, x0: 0, x1: 500, y0: 0, y1: 20 }]),
      draw: async () => Object.assign(document.createElement("canvas"), { width: 1000, height: 1400 }),
    });
    const all = [page("총괄 한지훈 목사, 문의 010-1234-5678 총무실로 해 주세요"), page("저녁집회 설교는 한지훈 목사와 서강민 목사가 맡아요")];
    return { pages: all.slice(0, room), total: file.name === "long.pdf" ? 24 : all.length, close: () => undefined };
  },
}));

const TEXT = "2026 전교인 여름캠프\n총괄 한지훈 목사 010-1234-5678\n강사 서강민 목사";

beforeEach(() => void vi.spyOn(globalThis, "fetch"));
afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(eventPlanState, { mode: "ok", form: true, gapMs: 0, sent: null });
});

async function openPlan() {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <App />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
  fireEvent.click(await screen.findByRole("link", { name: "새 행사" }));
  fireEvent.click(await screen.findByRole("button", { name: /기획서로 만들기/ }));
}

async function readText(text = TEXT) {
  await openPlan();
  fireEvent.click(screen.getByRole("button", { name: "글로 붙여넣기" }));
  fireEvent.change(screen.getByRole("textbox", { name: "기획서 글" }), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "AI로 기획서 읽기" }));
}

const choose = (...names: string[]) => fireEvent.change(screen.getByLabelText("기획서 파일"), { target: { files: names.map((name) => new File(["x"], name, { type: "application/pdf" })) } });
const tab = (name: RegExp) => screen.getByRole("button", { name });
/** The bodies POSTed to addresses with this end. */
const made = (end: RegExp): unknown[] =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url, init]) => init?.method === "POST" && end.test(String(url)))
    .map(([, init]) => (typeof init?.body === "string" ? JSON.parse(init.body) : null));
const createButton = () => screen.getByRole("button", { name: "행사 만들기" });

describe("기획서로 행사 만들기 (DEC-191)", () => {
  it("sends pasted text without its names and contacts, and shows them again", async () => {
    await readText();
    fireEvent.click(await screen.findByRole("button", { name: /^일정 24$/ }));
    expect(eventPlanState.sent).toEqual({ text: "2026 전교인 여름캠프\n총괄 [이름1] 목사 [연락처1]\n강사 [이름2] 목사", images: [] });
    expect(screen.getAllByText("한지훈 목사").length).toBeGreaterThan(0);
  });

  it("makes the event, its timetable, tasks and form from what was kept", async () => {
    await readText();
    await waitFor(() => expect(createButton()).toBeEnabled());

    // A plan already held: the days are chosen, and the name's year goes along.
    fireEvent.click(createButton());
    expect(await screen.findByText("기간을 넣어 주세요.")).toBeInTheDocument();
    const guess = document.querySelector<HTMLElement>(".event-plan__guess")!;
    const year = guess.textContent!.slice(0, 4);
    fireEvent.click(guess);
    expect(screen.getByRole("textbox", { name: "행사명" })).toHaveValue(`${year} 전교인 여름캠프`);
    expect(screen.queryByText("기간을 넣어 주세요.")).toBeNull();

    fireEvent.click(tab(/^일정/));
    fireEvent.click(screen.getByRole("checkbox", { name: /교회 출발/ }));
    // A row without a time goes in once it has one.
    expect(screen.getByRole("checkbox", { name: /가족 운동회/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("가족 운동회 시작 시각"), { target: { value: "16:00" } });
    expect(screen.getByRole("checkbox", { name: /가족 운동회/ })).toBeChecked();
    fireEvent.click(tab(/^할 일/));
    fireEvent.click(screen.getByRole("checkbox", { name: /강사 섭외/ }));
    fireEvent.click(tab(/^신청서/));
    expect(screen.getByRole("checkbox", { name: /이름/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /티셔츠 크기/ }));
    fireEvent.click(createButton());

    expect(await screen.findByRole("heading", { level: 1, name: "홈" }, { timeout: 5000 })).toBeInTheDocument();
    expect(made(/\/spaces\/[^/]+\/events$/)[0]).toMatchObject({ name: `${year} 전교인 여름캠프`, eventType: "CAMP", place: "푸른솔수양관" });
    const items = (made(/\/items\/batch$/)[0] as { items: { title: string; startTime: string; description?: string }[] }).items;
    expect(items).toHaveLength(PLAN_SCHEDULE.length - 1);
    expect(items.find((item) => item.title === "가족 운동회")).toMatchObject({ startTime: "16:00" });
    expect(items.find((item) => item.title === "여는 예배")).toMatchObject({ description: "한지훈 목사" });
    const tasks = made(/\/tasks$/).map((body) => (body as { title: string }).title);
    expect(tasks).toEqual(PLAN_TASKS.map((task) => task.title).filter((title) => title !== "강사 섭외"));
    const asked = made(/\/fields$/).map((body) => (body as { label: string }).label);
    expect(asked).toEqual(["못 먹는 음식", "선택 활동"]);
  });

  it("goes on from where it stopped, so nothing is made twice", async () => {
    await readText();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.click(document.querySelector<HTMLElement>(".event-plan__guess")!);
    let calls = 0;
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks", () => {
        calls += 1;
        return calls === 4 ? problem(503, "UNAVAILABLE") : undefined;
      }),
    );
    fireEvent.click(createButton());
    expect(await screen.findByText("행사는 만들었는데 할 일을 다 넣지 못했어요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "행사로 가기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다시 넣기" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("heading", { level: 1, name: "홈" }, { timeout: 5000 })).toBeInTheDocument();
    expect(made(/\/spaces\/[^/]+\/events$/)).toHaveLength(1);
    expect(made(/\/items\/batch$/)).toHaveLength(1);
    expect(calls).toBe(PLAN_TASKS.length + 1);
  });

  it("leaves the form out when the plan has none", async () => {
    eventPlanState.form = false;
    await readText();
    await waitFor(() => expect(createButton()).toBeEnabled());
    expect(screen.queryByRole("button", { name: /^신청서/ })).toBeNull();
    fireEvent.click(document.querySelector<HTMLElement>(".event-plan__guess")!);
    fireEvent.click(createButton());
    expect(await screen.findByRole("heading", { level: 1, name: "홈" }, { timeout: 5000 })).toBeInTheDocument();
    expect(made(/\/forms$/)).toHaveLength(0);
  });

  it("turns off the rows after a shorter period's last day", async () => {
    await readText();
    await waitFor(() => expect(createButton()).toBeEnabled());
    fireEvent.click(document.querySelector<HTMLElement>(".event-plan__guess")!);
    const start = document.querySelector<HTMLInputElement>("#plan-start-picker")!.value;
    fireEvent.change(document.getElementById("plan-end-picker")!, { target: { value: start } });
    fireEvent.click(tab(/^일정 8$/));
    expect(screen.getByRole("checkbox", { name: /닫는 예배/ })).toBeDisabled();
  });

  it("covers the people of a PDF page by page, also those first met on a later one", async () => {
    await openPlan();
    choose("plan.pdf");
    expect(await screen.findByText("이름 2개와 연락처 1개를 가렸어요.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "기획서 쪽" })).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "AI로 기획서 읽기" }));
    await screen.findByRole("img", { name: "기획서 1쪽" });
    await waitFor(() => expect(eventPlanState.sent).not.toBeNull());
    const sent = eventPlanState.sent!.images as { data: string }[];
    expect(sent.map((image) => decodeURIComponent(atob(image.data)))).toEqual(["이름1,연락처1", "이름1,이름2"]);
  });

  it("says why a file is not taken", async () => {
    await openPlan();
    choose("bad.pdf");
    expect(await screen.findByText("읽을 수 없는 파일이에요.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("기획서 파일"), { target: { files: [new File(["x"], "기획서.hwp")] } });
    expect(await screen.findByText("PDF나 사진만 넣을 수 있어요.")).toBeInTheDocument();
    choose("long.pdf");
    expect(await screen.findByText("20쪽까지 넣을 수 있어요.")).toBeInTheDocument();
  });

  it("keeps what came when the reading stops halfway, and starts over from the same plan", async () => {
    eventPlanState.mode = "cut";
    await readText();
    expect(await screen.findByText("기획서를 다 읽지 못했어요.")).toBeInTheDocument();
    expect(tab(/^일정 5$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 넣기" }));
    expect(screen.getByRole("textbox", { name: "기획서 글" })).toHaveValue(TEXT);
  });

  it.each([
    ["failed", "기획서를 읽지 못했어요."],
    ["limit", "오늘은 더 읽을 수 없어요."],
    ["empty", "행사 내용을 찾지 못했어요."],
  ] as const)("tells a reading that gave nothing (%s) on the same screen", async (mode, words) => {
    eventPlanState.mode = mode;
    await readText();
    expect(await screen.findByText(new RegExp(words))).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "기획서 글" })).toHaveValue(TEXT);
  });

  it("opens the plan's limit before anything is read", async () => {
    eventPlanState.mode = "plan";
    await readText();
    expect(await screen.findByRole("dialog", { name: /진행 중인 행사를 1개까지/ })).toBeInTheDocument();
  });

  it("is not offered without an AI key", async () => {
    server.use(http.get("/api/v1/operator/task-suggest", () => Response.json({ available: false })));
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "들어가기" }));
    fireEvent.click(await screen.findByRole("link", { name: "새 행사" }));
    expect(await screen.findByRole("button", { name: "수련회" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /기획서로 만들기/ })).toBeNull();
  });
});

