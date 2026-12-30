import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createOperatorNotice, readOperatorNotice } from "../../mocks/noticeStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { shrink } from "../receiptQueue";

// jsdom draws no pictures: the device's shrinking stands in as "base64 of the file's name".
vi.mock("../receiptQueue", async (original) => ({
  ...(await original<typeof import("../receiptQueue")>()),
  shrink: vi.fn(),
}));

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const file = (name: string) => new File([name], name, { type: "image/jpeg" });

beforeEach(() => {
  vi.mocked(shrink).mockImplementation(async (one) => ((one as File).name.startsWith("broken") ? null : btoa((one as File).name)));
});

async function open(path: string) {
  setLifecycle(EVENT, "ACTIVE", 4);
  await login({ userId: OWNER });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function pick(...names: string[]) {
  const input = document.querySelector<HTMLInputElement>(".notice-photos__file");
  if (!input) throw new Error("no file input");
  fireEvent.change(input, { target: { files: names.map(file) } });
}

function seed(...names: string[]) {
  const result = createOperatorNotice(EVENT, OWNER, {
    title: "주차 안내",
    body: "정문 옆이에요",
    audience: [{ type: "ALL" }],
    publish: true,
    photos: names.map((name) => ({ mediaType: "image/jpeg", data: btoa(name) })),
  });
  if (!("notice" in result)) throw new Error("seed failed");
  return result.notice as { noticeId: string; photoIds: string[] };
}

const stored = (noticeId: string) => (readOperatorNotice(EVENT, noticeId, OWNER) as { photoIds: string[] }).photoIds;

describe("notice photos (DEC-185)", () => {
  it("publishes a notice with its photos, and a tap opens them large", async () => {
    await open(`/events/${EVENT}/notices/new`);
    fireEvent.change(await screen.findByLabelText("제목", {}, WAIT), { target: { value: "집합 장소" } });
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: "분수대 앞" } });
    pick("a.jpg", "b.jpg");
    expect(await screen.findByRole("button", { name: "사진 2 크게 보기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "발행" }));

    expect(await screen.findByText("발행했어요.", { exact: false }, WAIT)).toBeInTheDocument();
    const photos = screen.getAllByRole("button", { name: /크게 보기/ });
    expect(photos).toHaveLength(2);
    fireEvent.click(photos[0]);
    const viewer = screen.getByRole("dialog", { name: "사진" });
    expect(within(viewer).getAllByRole("img")).toHaveLength(2);
    expect(viewer).toHaveTextContent("1 / 2");
    fireEvent.click(within(viewer).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "사진" })).not.toBeInTheDocument();
  });

  it("takes five at most and says so, and skips a file it cannot read", async () => {
    await open(`/events/${EVENT}/notices/new`);
    await screen.findByLabelText("제목", {}, WAIT);
    pick("broken.jpg", "a.jpg");
    expect(await screen.findByText("읽을 수 없는 사진이에요.")).toBeInTheDocument();
    pick("b.jpg", "c.jpg", "d.jpg", "e.jpg", "f.jpg");
    expect(await screen.findByText("사진은 5장까지예요.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "사진 5 크게 보기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "사진 넣기" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "사진 1 빼기" }));
    expect(screen.getByRole("button", { name: "사진 넣기" })).toBeInTheDocument();
    expect(screen.queryByText("사진은 5장까지예요.")).not.toBeInTheDocument();
  });

  it("keeps the photos left in, in order, and adds the new one last", async () => {
    const notice = seed("a.jpg", "b.jpg");
    await open(`/events/${EVENT}/notices/${notice.noticeId}/edit`);
    fireEvent.click(await screen.findByRole("button", { name: "사진 1 빼기" }, WAIT));
    pick("c.jpg");
    await screen.findByRole("button", { name: "사진 2 크게 보기" });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => {
      const now = stored(notice.noticeId);
      expect(now).toHaveLength(2);
      expect(now[0]).toBe(notice.photoIds[1]);
      expect(notice.photoIds).not.toContain(now[1]);
    }, WAIT);
  });
});
