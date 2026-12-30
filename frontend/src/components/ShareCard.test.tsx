import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { eventById, setLifecycle } from "../mocks/operatorStore";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { savePoster, posterIdOf } from "../mocks/shareCardStore";
import { posterImages } from "./posterImages";
import { ShareCardRow } from "./ShareCardRow";

vi.mock("./posterImages", () => ({ posterImages: vi.fn() }));

const EVENT = localEvent.eventId;
const [OWNER, , STAFF] = localUsers.map((user) => user.userId);
const images = { poster: btoa("poster"), card: btoa("card") };

function openRow() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <dl>
        <ShareCardRow eventId={EVENT} />
      </dl>
    </QueryClientProvider>,
  );
}

function choose() {
  fireEvent.change(screen.getByLabelText("포스터 파일"), { target: { files: [new File(["x"], "poster.png", { type: "image/png" })] } });
}

describe("링크 미리보기 (DEC-174)", () => {
  beforeEach(() => {
    vi.mocked(posterImages).mockReset().mockResolvedValue(images);
    Object.assign(eventById(EVENT)!, { name: "겨울 수련회", startDate: "2027-02-25", endDate: "2027-02-27", place: "원주" });
  });

  it("shows the event's own card, takes a poster, and takes it away", async () => {
    await login({ userId: OWNER });
    openRow();
    const card = await screen.findByTestId("share-card");
    expect(card).toHaveTextContent("겨울 수련회");
    expect(card).toHaveTextContent("2월 25일 (목) – 27일 (토) · 원주");
    expect(card.querySelector("img")).toHaveAttribute("src", "/icons/share-1.jpg");

    choose();
    expect(await screen.findByRole("button", { name: "포스터 바꾸기" })).toBeInTheDocument();
    expect(card.querySelector("img")).toHaveAttribute("src", `/api/v1/public/posters/${posterIdOf(EVENT)}/card.jpg`);

    fireEvent.click(screen.getByRole("button", { name: "빼기" }));
    expect(await screen.findByRole("button", { name: "포스터 넣기" })).toBeInTheDocument();
    expect(posterIdOf(EVENT)).toBeNull();
  });

  it("tells a file it cannot open from a save that failed", async () => {
    await login({ userId: OWNER });
    openRow();
    await screen.findByTestId("share-card");
    vi.mocked(posterImages).mockRejectedValueOnce(new Error("no"));
    choose();
    expect(await screen.findByRole("alert")).toHaveTextContent("이 파일은 열 수 없어요.");
    server.use(http.put("*/share-card/poster", () => problem(500, "INTERNAL_ERROR")));
    choose();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("저장하지 못했어요."));
  });

  it("shows STAFF the card without the poster buttons", async () => {
    await login({ userId: STAFF });
    openRow();
    await screen.findByTestId("share-card");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("puts the poster on the first apply screen only, and opens it large", async () => {
    const form = createForm(EVENT, OWNER, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    savePoster(EVENT, images);
    render(
      <MemoryRouter initialEntries={[`/apply/${EVENT}/${form.formId}`]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "겨울 수련회 포스터 크게 보기" }));
    const dialog = screen.getByRole("dialog", { name: "포스터" });
    expect(within(dialog).getByRole("img", { name: "겨울 수련회 포스터" })).toHaveAttribute(
      "src",
      `/api/v1/public/posters/${posterIdOf(EVENT)}/poster.jpg`,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "카카오 없이 신청하기" }));
    expect(await screen.findByLabelText("이름")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /포스터/ })).not.toBeInTheDocument();
  });

  it("writes days apart on the apply page (#1324)", async () => {
    const form = createForm(EVENT, OWNER, {});
    if ("code" in form) throw new Error(form.code);
    Object.assign(eventById(EVENT)!, { startDate: "2027-01-09", endDate: "2027-01-17", dates: ["2027-01-09", "2027-01-10", "2027-01-17"] });
    setLifecycle(EVENT, "ACTIVE", 1);
    setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    render(
      <MemoryRouter initialEntries={[`/apply/${EVENT}/${form.formId}`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("1월 9일 (토) – 10일 (일), 17일 (일)")).toBeInTheDocument();
  });
});
