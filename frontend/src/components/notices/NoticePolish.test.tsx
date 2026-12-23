import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { problem } from "../../mocks/problem";
import { server } from "../../mocks/server";
import type { ScheduleNoticeDraftState } from "../scheduleNoticeDraft";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };

async function open(state?: ScheduleNoticeDraftState) {
  await login({ userId: localUsers[0].userId });
  return render(
    <MemoryRouter initialEntries={[{ pathname: `/events/${EVENT}/notices/new`, state }]}>
      <App />
    </MemoryRouter>,
  );
}

function fields() {
  return { title: screen.getByLabelText("제목") as HTMLInputElement, body: screen.getByLabelText("내용") as HTMLTextAreaElement };
}

describe("notice 다듬기 (DEC-099)", () => {
  beforeEach(() => window.localStorage.clear());

  it("puts the draft in the fields, shows the group chat text with the address, and undoes", async () => {
    const sent: unknown[] = [];
    server.use(
      http.post("/api/v1/operator/events/:eventId/notice-polish", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({
          title: "저녁 식사 시간이 바뀌었어요",
          body: "오늘 저녁은 6시 30분에 식당에서 먹어요.",
          shareText: "[수련회] 저녁 식사 시간 변경\n자세한 내용은 공지에서 확인해 주세요.",
        });
      }),
    );
    await open();
    fireEvent.change(await screen.findByLabelText("제목", {}, WAIT), { target: { value: "저녁" } });
    fireEvent.change(fields().body, { target: { value: "저녁 6시반 식당" } });
    fireEvent.click(await screen.findByRole("button", { name: "AI로 다듬기" }, WAIT));

    expect(await screen.findByText("다듬은 글로 바꿨어요.", { exact: false }, WAIT)).toBeInTheDocument();
    expect(sent).toEqual([{ title: "저녁", body: "저녁 6시반 식당", audience: "EVERYONE", tone: "DEFAULT" }]);
    expect(fields().title.value).toBe("저녁 식사 시간이 바뀌었어요");
    expect(fields().body.value).toBe("오늘 저녁은 6시 30분에 식당에서 먹어요.");
    expect(screen.getByText("단체 대화방 공유 문구")).toBeInTheDocument();
    expect(await screen.findByText(/자세한 내용은 공지에서 확인해 주세요\.\s+\S*\/e\//, {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "문구 복사" })).toBeInTheDocument();
    // Nothing is saved yet: 발행 and 초안으로 저장 are still the operator's.
    expect(screen.getByRole("button", { name: "발행" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(fields().title.value).toBe("저녁");
    expect(fields().body.value).toBe("저녁 6시반 식당");
    expect(screen.queryByText("단체 대화방 공유 문구")).not.toBeInTheDocument();
  });

  it("polishes the change draft that 공지도 올리기 opened (C7)", async () => {
    await open({
      scheduleDraft: { title: "일정 변경 안내", body: "[변경] 12/27(토) 저녁 식사: 18:00 → 18:30", lead: "일정표를 공개했어요." },
    });
    expect(await screen.findByDisplayValue("일정 변경 안내", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "AI로 다듬기" }, WAIT));
    expect(await screen.findByDisplayValue("일정이 바뀌었어요", {}, WAIT)).toBeInTheDocument();
    expect(fields().body.value).toContain("[변경] 12/27(토) 저녁 식사: 18:00 → 18:30");
  });

  it("keeps what was written and says so in one line when it fails or the day's limit is used", async () => {
    server.use(http.post("/api/v1/operator/events/:eventId/notice-polish", () => problem(502, "AI_FAILED")));
    await open();
    fireEvent.change(await screen.findByLabelText("내용", {}, WAIT), { target: { value: "원문 그대로" } });
    fireEvent.click(await screen.findByRole("button", { name: "AI로 다듬기" }, WAIT));
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("다듬지 못했어요. 적은 내용은 그대로예요.");
    expect(fields().body.value).toBe("원문 그대로");

    server.use(http.post("/api/v1/operator/events/:eventId/notice-polish", () => problem(429, "AI_DAILY_LIMIT")));
    fireEvent.click(screen.getByRole("button", { name: "AI로 다듬기" }));
    expect(await screen.findByText("오늘은 더 다듬을 수 없어요. 적은 내용은 그대로예요.", {}, WAIT)).toBeInTheDocument();
    expect(fields().body.value).toBe("원문 그대로");
  });

  it("shows no button when the server has no key, and waits for a body", async () => {
    server.use(http.get("/api/v1/operator/notice-polish", () => HttpResponse.json({ available: false })));
    await open();
    expect(await screen.findByRole("button", { name: "발행" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI로 다듬기" })).not.toBeInTheDocument();
  });

  it("needs something in the body before it can polish", async () => {
    await open();
    expect(await screen.findByRole("button", { name: "AI로 다듬기" }, WAIT)).toBeDisabled();
    fireEvent.change(fields().body, { target: { value: "내용" } });
    expect(screen.getByRole("button", { name: "AI로 다듬기" })).toBeEnabled();
  });

  it("shows the four tones with 기본 chosen, and sends the one picked", async () => {
    const sent: { tone?: string }[] = [];
    server.use(
      http.post("/api/v1/operator/events/:eventId/notice-polish", async ({ request }) => {
        sent.push((await request.json()) as { tone?: string });
        return HttpResponse.json({ title: "제목", body: "본문이에요.", shareText: "공유" });
      }),
    );
    await open();
    const group = await screen.findByRole("group", { name: "말투" }, WAIT);
    const labels = Array.from(group.querySelectorAll("button")).map((button) => button.textContent);
    expect(labels).toEqual(["기본", "격식 있게", "친근하게", "짧고 굵게", "내 말투 + 이모지"]);
    expect(screen.getByRole("button", { name: "기본" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "짧고 굵게" }));
    expect(screen.getByRole("button", { name: "짧고 굵게" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "기본" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.change(fields().body, { target: { value: "저녁 6시반 식당" } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 다듬기" }));
    await screen.findByText("다듬은 글로 바꿨어요.", { exact: false }, WAIT);
    expect(sent.map((request) => request.tone)).toEqual(["BRIEF"]);
  });

  it("remembers the last tone in this browser and starts with it next time", async () => {
    const view = await open();
    fireEvent.click(await screen.findByRole("button", { name: "친근하게" }, WAIT));
    expect(window.localStorage.getItem("scene.noticePolish.tone")).toBe("FRIENDLY");
    view.unmount();

    await open();
    expect(await screen.findByRole("button", { name: "친근하게" }, WAIT)).toHaveAttribute("aria-pressed", "true");
  });

  it("falls back to 기본 when the stored value is unknown or the storage throws", async () => {
    window.localStorage.setItem("scene.noticePolish.tone", "POLITE");
    const view = await open();
    expect(await screen.findByRole("button", { name: "기본" }, WAIT)).toHaveAttribute("aria-pressed", "true");
    view.unmount();

    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      await open();
      expect(await screen.findByRole("button", { name: "기본" }, WAIT)).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "격식 있게" }));
      expect(screen.getByRole("button", { name: "격식 있게" })).toHaveAttribute("aria-pressed", "true");
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });
  it("shows what is left this month under the button, and a used-up month refuses with when it refills (#857)", async () => {
    let remaining = 2340;
    server.use(
      http.get("/api/v1/operator/events/:eventId/ai-credits", () =>
        HttpResponse.json({ limit: 3000, used: 3000 - remaining, remaining, resetsOn: "2027-01-01" }),
      ),
      http.post("/api/v1/operator/events/:eventId/notice-polish", () => {
        remaining = 0;
        return problem(429, "AI_CREDITS_EXHAUSTED");
      }),
    );
    await open();
    expect(await screen.findByText("이번 달 AI 크레딧 2,340 남음", {}, WAIT)).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText("내용", {}, WAIT), { target: { value: "원문 그대로" } });
    fireEvent.click(screen.getByRole("button", { name: "AI로 다듬기" }));
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("이번 달 AI 크레딧을 다 썼어요. 적은 내용은 그대로예요.");
    expect(await screen.findByText("이번 달 AI 크레딧을 다 썼어요. 1월 1일에 다시 채워져요.", {}, WAIT)).toBeInTheDocument();
    expect(fields().body.value).toBe("원문 그대로");
  });
});
