import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { problem } from "../mocks/problem";
import { saveRetrospectiveText } from "../mocks/retrospectiveStore";
import { server } from "../mocks/server";

const EVENT = localEvent.eventId;
const LABEL = "이 행사를 마치고 남길 내용을 적어 주세요.";
const WAIT = { timeout: 4000 };
const DRAFT = "잘된 점\n- 신청 40명 중 37명이 도착했어요.\n\n다음에는\n- 식사 시각을 미리 정해요.";

async function open(status: "ACTIVE" | "ENDED" = "ENDED") {
  setLifecycle(EVENT, status, 4);
  await login({ userId: localUsers[0].userId });
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/retrospective`]}>
      <App />
    </MemoryRouter>,
  );
}

function answer(response: () => Response) {
  let calls = 0;
  server.use(
    http.post("/api/v1/operator/events/:eventId/retrospective-draft", () => {
      calls += 1;
      return response();
    }),
  );
  return () => calls;
}

describe("retrospective AI로 초안 생성 (DEC-101)", () => {
  it("fills an empty editor without asking, saves nothing, and the operator saves as usual", async () => {
    const calls = answer(() => HttpResponse.json({ text: DRAFT }));
    await open();
    const box = await screen.findByLabelText(LABEL, {}, WAIT);
    fireEvent.click(await screen.findByRole("button", { name: "AI로 초안 생성" }, WAIT));

    expect(await screen.findByText("초안을 채웠어요. 고쳐서 저장해 주세요.", { exact: false }, WAIT)).toBeInTheDocument();
    expect(box).toHaveValue(DRAFT);
    expect(calls()).toBe(1);
    // Nothing to undo to, and nothing saved until 저장.
    expect(screen.queryByRole("button", { name: "되돌리기" })).not.toBeInTheDocument();
    expect(screen.queryByText("저장했어요.")).not.toBeInTheDocument();

    fireEvent.change(box, { target: { value: `${DRAFT}\n- 고친 줄` } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("저장했어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("초안을 채웠어요.", { exact: false })).not.toBeInTheDocument();
  });

  it("asks before replacing written text, and undo brings it back", async () => {
    saveRetrospectiveText(EVENT, "운영자가 먼저 쓴 회고");
    const calls = answer(() => HttpResponse.json({ text: DRAFT }));
    await open();
    const box = await screen.findByDisplayValue("운영자가 먼저 쓴 회고", {}, WAIT);

    fireEvent.click(await screen.findByRole("button", { name: "AI로 초안 생성" }, WAIT));
    expect(screen.getByRole("dialog")).toHaveTextContent("지금 글을 초안으로 바꿀까요?");
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(calls()).toBe(0);
    expect(box).toHaveValue("운영자가 먼저 쓴 회고");

    fireEvent.click(screen.getByRole("button", { name: "AI로 초안 생성" }));
    fireEvent.click(screen.getByRole("button", { name: "바꾸기" }));
    await waitFor(() => expect(box).toHaveValue(DRAFT), WAIT);
    expect(calls()).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(box).toHaveValue("운영자가 먼저 쓴 회고");
    expect(screen.queryByRole("button", { name: "되돌리기" })).not.toBeInTheDocument();
  });

  it("keeps the editor as it was on a failure or the daily limit", async () => {
    answer(() => problem(502, "AI_FAILED"));
    await open();
    const box = await screen.findByLabelText(LABEL, {}, WAIT);
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.click(await screen.findByRole("button", { name: "AI로 초안 생성" }, WAIT));
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("초안을 받지 못했어요. 적은 내용은 그대로예요.");
    expect(box).toHaveValue("");

    answer(() => problem(429, "AI_DAILY_LIMIT"));
    fireEvent.click(screen.getByRole("button", { name: "AI로 초안 생성" }));
    expect(await screen.findByText("오늘은 더 받을 수 없어요. 적은 내용은 그대로예요.", {}, WAIT)).toBeInTheDocument();
    expect(box).toHaveValue("");
  });

  it("shows no button without a server key or before the event ends", async () => {
    server.use(http.get("/api/v1/operator/retrospective-draft", () => HttpResponse.json({ available: false })));
    await open();
    await screen.findByLabelText(LABEL, {}, WAIT);
    expect(screen.queryByRole("button", { name: "AI로 초안 생성" })).not.toBeInTheDocument();
  });

  it("has no button while the event is still open", async () => {
    await open("ACTIVE");
    expect(await screen.findByText("행사를 종료한 뒤에 회고를 쓸 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI로 초안 생성" })).not.toBeInTheDocument();
  });
});
