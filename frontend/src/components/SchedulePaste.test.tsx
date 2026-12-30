import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import type { ScheduleItem } from "../api/schedule";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { readScheduleBoard, seedScheduleItem, setSchedulePeriod } from "../mocks/scheduleStore";
import { server } from "../mocks/server";
import { chooseOption } from "../test/select";
import { existingMatch, rowOf, rowProblems } from "./schedulePasteRows";
import { contactBoxes, fitLongSide, pieces, type OcrWord } from "./schedulePastePhotos";

// jsdom has no canvas and no text reader: a "painted" photo is its file name and box count as data.
vi.mock("./schedulePastePhotos", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./schedulePastePhotos")>();
  const painted = (name: string, boxes: unknown[]) => ({ data: btoa(`${name}:${boxes.length}`), url: `blob:${name}:${boxes.length}` });
  return {
    ...actual,
    warmTextReader: () => undefined,
    preparePhoto: async (file: File, key: string) => {
      if (file.name.endsWith(".bad")) throw new Error("unreadable");
      const source = Object.assign(document.createElement("canvas"), { id: file.name });
      const boxes = [{ x: 10, y: 10, w: 100, h: 20 }];
      return { key, source, boxes, mediaType: "image/jpeg", ...painted(file.name, boxes) };
    },
    repaint: async (photo: { source: HTMLCanvasElement }, boxes: unknown[]) => ({ ...photo, boxes, ...painted(photo.source.id, boxes) }),
  };
});

function photoFiles(...names: string[]) {
  return names.map((name) => new File(["x"], name, { type: "image/jpeg" }));
}

function choose(files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("no file input");
  fireEvent.change(input, { target: { files } });
}

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

const PASTED = ["1일차", "14:00~15:00 개회예배 (본당)", "18:00 저녁 (식당)", "2일차", "9:30~12:00 오전 강의 / 소강당", "22:00~21:00 조별 나눔", "4일차", "9:00 해산"].join("\n");

async function open(path = `/events/${EVENT}/schedule`) {
  setLifecycle(EVENT, "ACTIVE", 2);
  setSchedulePeriod(EVENT, "2027-01-22", "2027-01-24");
  await login({ userId: OWNER });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function board() {
  return readScheduleBoard(EVENT, OWNER) as { items: { title: string; slotId: string | null }[]; publication: { lastPublishedAt: string | null } };
}

describe("일정표 붙여넣기 (DEC-104)", () => {
  it("turns a pasted timetable into a table, keeps marked and repeated rows out, and adds the rest to the working copy", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "18:00", title: "저녁", category: "MEAL" });
    await open();
    fireEvent.click(await screen.findByRole("link", { name: "AI로 만들기" }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: "그대로 옮기기" }, WAIT));
    fireEvent.change(screen.getByLabelText("복사한 일정표나 사진"), { target: { value: PASTED } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 표 만들기" }));

    const rows = await screen.findByRole("list", { name: "붙여 넣은 일정" }, WAIT);
    const items = within(rows).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(within(items[1]).getByText("이미 있음 · 18:00 저녁")).toBeInTheDocument();
    expect(within(items[1]).getByRole("checkbox")).not.toBeChecked();
    expect(within(items[3]).getByText("끝 시각이 시작보다 늦어야 해요")).toBeInTheDocument();
    expect(within(items[3]).getByRole("checkbox")).toBeDisabled();
    expect(within(items[4]).getByText("행사 기간 밖이에요 (원문 4)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "작업본에 추가 2건" })).toBeEnabled();

    // Fixing a marked row puts it in.
    chooseOption(within(items[4]).getByRole("combobox", { name: "5번째 줄 일차" }), "3");
    expect(await screen.findByRole("button", { name: "작업본에 추가 3건" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "작업본에 추가 3건" }));
    expect(await screen.findByText("일정 3건을 작업본에 추가했어요. 공개해야 참가자에게 보여요.", {}, WAIT)).toBeInTheDocument();
    const after = board();
    expect(after.items.map((item) => item.title).sort()).toEqual(["개회예배", "오전 강의", "저녁", "해산"]);
    expect(after.publication.lastPublishedAt).toBeNull();
  });

  it("keeps the pasted text and says one line when the model fails", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    fireEvent.click(await screen.findByRole("button", { name: "그대로 옮기기" }, WAIT));
    const text = screen.getByLabelText("복사한 일정표나 사진");
    fireEvent.change(text, { target: { value: "실패할 일정표" } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 표 만들기" }));
    expect(await screen.findByText("표로 만들지 못했어요. 붙여 넣은 글은 그대로예요.", {}, WAIT)).toBeInTheDocument();
    expect(text).toHaveValue("실패할 일정표");
  });

  it("shows no button without a key on the server", async () => {
    server.use(http.get("/api/v1/operator/schedule-paste", () => HttpResponse.json({ available: false })));
    await open();
    expect(await screen.findByRole("button", { name: "일정 추가" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "AI로 만들기" })).not.toBeInTheDocument();
  });
});

describe("AI로 새로 짜기 (DEC-149)", () => {
  const LABEL = "더 알려 줄 것 (선택)";

  it("drafts from nothing, keeps rows that repeat the board out, and adds the rest without publishing", async () => {
    seedScheduleItem(EVENT, { day: 1, startTime: "12:00", title: "점심", category: "MEAL" });
    await open(`/events/${EVENT}/schedule/paste`);
    fireEvent.click(await screen.findByRole("button", { name: "AI로 일정표 짜기" }, WAIT));

    const add = await screen.findByRole("button", { name: /^작업본에 추가 \d+건$/ }, WAIT);
    await waitFor(() => expect(add).toBeEnabled(), WAIT);
    const items = within(screen.getByRole("list", { name: "짠 일정" })).getAllByRole("listitem");
    expect(screen.getByText("이미 있음 · 12:00 점심")).toBeInTheDocument();
    expect(add).toHaveTextContent(`작업본에 추가 ${items.length - 1}건`);

    fireEvent.click(add);
    expect(await screen.findByText(/^일정 \d+건을 작업본에 추가했어요/, {}, WAIT)).toBeInTheDocument();
    expect(board().items).toHaveLength(items.length);
    expect(board().publication.lastPublishedAt).toBeNull();
  });

  /** Runs the draft and gives back what was sent. */
  async function sentBody() {
    let sent: unknown = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.url.endsWith("/schedule-draft/stream")) sent = await request.clone().json();
    });
    fireEvent.click(screen.getByRole("button", { name: "AI로 일정표 짜기" }));
    const again = await screen.findByRole("button", { name: "다시 짜기" }, WAIT);
    await waitFor(() => expect(again).toBeEnabled(), WAIT);
    server.events.removeAllListeners();
    fireEvent.click(again);
    return sent;
  }

  it("sends an earlier timetable apart from the memo and brings both back with 다시 짜기", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    fireEvent.change(await screen.findByLabelText(LABEL, {}, WAIT), { target: { value: "첫날 저녁은 바비큐" } });
    fireEvent.click(screen.getByRole("button", { name: "예전 일정표 붙여넣기" }));
    fireEvent.change(screen.getByLabelText("예전 일정표"), { target: { value: "1일차\n14:00 도착" } });

    expect(await sentBody()).toEqual({ text: "이번 행사 메모\n첫날 저녁은 바비큐\n\n예전 일정표\n1일차\n14:00 도착" });
    expect(screen.getByLabelText(LABEL)).toHaveValue("첫날 저녁은 바비큐");
    expect(screen.getByLabelText("예전 일정표")).toHaveValue("1일차\n14:00 도착");
  });

  it("sends nothing when nothing was answered, and only what was tapped otherwise", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    await screen.findByLabelText("모이는 시간", {}, WAIT);
    expect(await sentBody()).toEqual({ text: "" });

    fireEvent.change(screen.getByLabelText("모이는 시간"), { target: { value: "09:30" } });
    fireEvent.click(screen.getByRole("button", { name: "특강" }));
    fireEvent.click(screen.getByRole("button", { name: "자유 시간" }));
    fireEvent.click(screen.getByRole("button", { name: "자유 시간" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 직접 추가" }));
    fireEvent.change(screen.getByLabelText("직접 추가할 일정"), { target: { value: " 바비큐 " } });
    fireEvent.keyDown(screen.getByLabelText("직접 추가할 일정"), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "여유 있게" }));

    expect(await sentBody()).toEqual({ text: "", answers: { startTime: "09:30", include: ["특강", "바비큐"], pace: "RELAXED" } });
    expect(screen.getByRole("button", { name: "바비큐" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the rows it got when the answer stops midway", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    fireEvent.change(await screen.findByLabelText(LABEL, {}, WAIT), { target: { value: "끊김" } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 일정표 짜기" }));
    expect(await screen.findByText("일정표를 끝까지 짜지 못했어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "작업본에 추가 2건" })).toBeEnabled();
  });

  it("says one line when nothing came", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    fireEvent.change(await screen.findByLabelText(LABEL, {}, WAIT), { target: { value: "실패" } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 일정표 짜기" }));
    expect(await screen.findByText("일정표를 짜지 못했어요. 적은 글은 그대로예요.", {}, WAIT)).toBeInTheDocument();
  });
});

describe("붙여넣기 줄 검사", () => {
  const days = [
    { day: 1, date: "2027-01-22", dayLabel: "1월 22일 (금)" },
    { day: 2, date: "2027-01-23", dayLabel: "1월 23일 (토)" },
  ];
  const base = rowOf(
    { day: 1, startTime: "12:30", endTime: null, title: "점심", place: null, category: "MEAL", problems: [], original: { day: "1", startTime: "12:30", endTime: "" }, koreaTime: false },
    "k",
  );
  const item = (patch: Partial<ScheduleItem>) => ({ itemId: "i", day: 1, startTime: "12:00", title: "점심", category: "MEAL", outOfPeriod: false, ...patch }) as ScheduleItem;

  it("checks again after edits with the server's rules", () => {
    expect(rowProblems(base, days)).toEqual([]);
    expect(rowProblems({ ...base, endTime: "12:30" }, days)).toEqual(["끝 시각이 시작보다 늦어야 해요"]);
    expect(rowProblems({ ...base, startTime: "" }, days)).toEqual(["시작 시각을 넣어 주세요 (원문 12:30)"]);
    expect(rowProblems({ ...base, day: 3 }, days)).toEqual(["일차를 알 수 없어요 (원문 1)"]);
    expect(rowProblems({ ...base, title: " " }, days)).toEqual(["제목을 넣어 주세요"]);
    expect(rowProblems({ ...base, endUnknown: true, original: { ...base.original, endTime: "끝까지" } }, days)).toEqual(["끝 시각을 확인해 주세요 (원문 끝까지)"]);
  });

  it("finds the 식사·집회 item already on the board within an hour, or the same start and title", () => {
    expect(existingMatch(base, [item({})])?.itemId).toBe("i");
    expect(existingMatch(base, [item({ startTime: "13:31" })])).toBeNull();
    expect(existingMatch(base, [item({ day: 2 })])).toBeNull();
    expect(existingMatch({ ...base, category: "PROGRAM", title: "특강", startTime: "10:00" }, [item({ category: "PROGRAM", title: "특강", startTime: "10:00" })])).not.toBeNull();
    expect(existingMatch({ ...base, category: "PROGRAM", title: "특강", startTime: "10:00" }, [item({ category: "PROGRAM", title: "찬양", startTime: "10:00" })])).toBeNull();
  });

  it("reads chosen photos into the same table; a photo can be taken out first", async () => {
    let sent: { text?: string; images?: { mediaType: string; data: string }[] } | null = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/schedule-paste")) sent = await request.clone().json();
    });
    await open(`/events/${EVENT}/schedule/paste`);
    const pick = await screen.findByRole("button", { name: "사진 고르기" }, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "그대로 옮기기" }));
    expect(screen.getByRole("button", { name: "AI로 표 만들기" })).toBeDisabled();

    choose(photoFiles("day1.jpg", "day2.jpg", "day3.jpg"));
    const thumbs = await screen.findByRole("list", { name: "고른 사진" }, WAIT);
    expect(within(thumbs).getAllByRole("img")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "사진 3 빼기" }));
    expect(within(thumbs).getAllByRole("img")).toHaveLength(2);
    expect(pick).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "AI로 표 만들기" }));
    const rows = await screen.findByRole("list", { name: "붙여 넣은 일정" }, WAIT);
    expect(within(rows).getAllByRole("listitem").length).toBeGreaterThan(1);
    // Only the painted copies go out.
    expect(sent).toEqual({ text: "", images: [{ mediaType: "image/jpeg", data: btoa("day1.jpg:1") }, { mediaType: "image/jpeg", data: btoa("day2.jpg:1") }] });
    server.events.removeAllListeners();
  });

  it("takes five photos at most and says one line for more or for a file it cannot read", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    await screen.findByRole("button", { name: "사진 고르기" }, WAIT);
    choose(photoFiles("1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg", "6.jpg"));
    expect(await screen.findByText("사진은 5장까지예요.", {}, WAIT)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "고른 사진" })).getAllByRole("img")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "사진 고르기" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "사진 1 빼기" }));
    choose(photoFiles("photo.bad"));
    expect(await screen.findByText("읽을 수 없는 사진이에요.", {}, WAIT)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "고른 사진" })).getAllByRole("img")).toHaveLength(4);
  });

  it("shrinks only photos longer than 1,568px on the long side", () => {
    expect(fitLongSide(4032, 3024)).toEqual({ width: 1568, height: 1176 });
    expect(fitLongSide(1170, 2532)).toEqual({ width: 725, height: 1568 });
    expect(fitLongSide(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("cuts one long scroll into readable pieces that overlap, within the room left (DEC-175)", () => {
    expect(pieces(1080, 2400, 5)).toEqual([{ top: 0, height: 2400 }]);
    const cut = pieces(1080, 6000, 5);
    expect(cut).toHaveLength(3);
    expect(cut[0]!.top).toBe(0);
    for (const [index, piece] of cut.slice(1).entries()) expect(piece.top).toBeLessThan(cut[index]!.top + cut[index]!.height);
    expect(cut[2]!.top + cut[2]!.height).toBeCloseTo(6000);
    expect(pieces(1080, 30000, 2)).toHaveLength(2);
    expect(pieces(1080, 30000, 1)).toHaveLength(1);
  });

  it("opens a photo large to check its boxes; 완료 repaints the copy that is sent, 취소 keeps it", async () => {
    await open(`/events/${EVENT}/schedule/paste`);
    await screen.findByRole("button", { name: "사진 고르기" }, WAIT);
    choose(photoFiles("day1.jpg"));
    fireEvent.click(await screen.findByRole("button", { name: "사진 1 크게 보기" }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "사진 1" }, WAIT);
    expect(within(dialog).getByRole("img", { name: "사진 1, 가린 곳 1군데" })).toBeInTheDocument();
    expect(within(dialog).getByText("끌어서 가리고, 상자를 누르면 지워요.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "사진 1" })).toHaveAttribute("src", "blob:day1.jpg:1");

    fireEvent.click(screen.getByRole("button", { name: "사진 1 크게 보기" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "사진 1" }, WAIT)).getByRole("button", { name: "완료" }));
    expect(await screen.findByRole("img", { name: "사진 1" }, WAIT)).toHaveAttribute("src", "blob:day1.jpg:1");
  });
});

describe("contact boxes on a photo (#884)", () => {
  const word = (text: string, x0: number, x1: number, y0 = 100): OcrWord => ({ text, bbox: { x0, y0, x1, y1: y0 + 20 } });

  it("covers phone numbers and emails, also split over words or misread, and nothing else", () => {
    const lines = [
      [word("문의:", 0, 40), word("총무", 50, 90), word("010-1234-5678", 100, 260)],
      [word("14:00~15:00", 0, 120, 200), word("개회예배", 130, 200, 200)],
      [word("010", 0, 40, 300), word("1234", 50, 100, 300), word("5678", 110, 160, 300)],
      [word("0l0—I234—5678", 0, 160, 400)],
      [word("mail:", 0, 50, 500), word("staff@church.org", 60, 220, 500)],
      [word("2027-02-26", 0, 120, 600), word("(금)", 130, 160, 600)],
    ];
    expect(contactBoxes(lines, 1000, 800)).toEqual([
      { x: 96, y: 96, w: 168, h: 28 },
      { x: 0, y: 296, w: 164, h: 28 },
      { x: 0, y: 396, w: 164, h: 28 },
      { x: 56, y: 496, w: 168, h: 28 },
    ]);
  });
});
