import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createOperatorNotice, editAsOtherOperator } from "../../mocks/noticeStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { revokePermissions } from "../../mocks/taskStore";
import { server } from "../../mocks/server";
import { splitLinks } from "./noticeLinks";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

/** Resolves when a GET to `path` has been answered. */
function waitForRequest(path: string): Promise<void> {
  return new Promise((resolve) => {
    const onResponse = ({ request }: { request: Request }) => {
      if (request.method === "GET" && new URL(request.url).pathname === path) {
        server.events.removeListener("response:mocked", onResponse);
        resolve();
      }
    };
    server.events.on("response:mocked", onResponse);
  });
}

/** 고정·보관·지우기 sit in the notice's ⋯ menu next to 고치기. */
async function choose(item: string) {
  fireEvent.click(await screen.findByRole("button", { name: "공지 더보기" }, WAIT));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

async function open(path: string, userIndex = 0, status: "DRAFT" | "ACTIVE" | "ENDED" | "ARCHIVED" = "ACTIVE") {
  setLifecycle(EVENT, status, 4);
  await login({ userId: localUsers[userIndex].userId });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function seed(input: Partial<{ title: string; body: string; audience: string; pinned: boolean; important: boolean; publish: boolean }>) {
  const result = createOperatorNotice(EVENT, OWNER, {
    title: input.title ?? "공지",
    body: input.body ?? "본문",
    audience: input.audience === "EVERYONE" ? [{ type: "ALL" }, { type: "STAFF" }] : [{ type: input.audience ?? "ALL" }],
    pinned: input.pinned ?? false,
    important: input.important ?? false,
    publish: input.publish ?? true,
  });
  if (!("notice" in result)) throw new Error("seed failed");
  return result.notice as { noticeId: string };
}

describe("operator notices", () => {
  it("writes and publishes in two taps after typing, then lists it", async () => {
    await open(`/events/${EVENT}/notices`);
    let taps = 0;
    const tap = (element: HTMLElement) => {
      taps += 1;
      fireEvent.click(element);
    };
    // Only the pinned count above the list; no line explaining who sees notices (#495).
    expect(await screen.findByText("고정 0/3", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/보이는 공지예요/)).not.toBeInTheDocument();
    tap(await screen.findByRole("link", { name: "공지 쓰기" }, WAIT));
    fireEvent.change(await screen.findByLabelText("제목", {}, WAIT), { target: { value: "집회 장소 변경" } });
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: "대강당으로 와 주세요.\n7시 50분까지" } });
    // Plain boxes, 전체 first and chosen; no line explaining who reads it (#1216, #1218).
    expect(screen.getAllByRole("checkbox").slice(0, 4).map((box) => box.closest("label")?.textContent)).toEqual(["전체", "참가자", "조장", "운영진"]);
    expect(screen.getByLabelText("전체")).toBeChecked();
    // 참가자 already holds the leaders.
    expect(screen.getByLabelText("조장")).toBeChecked();
    expect(screen.getByLabelText("조장")).toBeDisabled();
    expect(screen.queryByText(/봐요/)).not.toBeInTheDocument();
    tap(screen.getByRole("button", { name: "발행" }));

    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("발행했어요.");
    expect(taps).toBeLessThanOrEqual(3);
    expect(screen.getByRole("heading", { name: "집회 장소 변경" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "공지 목록" }));
    expect(await screen.findByText("집회 장소 변경", {}, WAIT)).toBeInTheDocument();
  });

  it("does not publish when Enter is pressed in the title field (#675)", async () => {
    await open(`/events/${EVENT}/notices/new`);
    const title = await screen.findByLabelText("제목", {}, WAIT);
    fireEvent.change(title, { target: { value: "Enter 확인" } });
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: "본문" } });
    // fireEvent returns false when the default action (implicit form submission) was cancelled.
    expect(fireEvent.keyDown(title, { key: "Enter" })).toBe(false);
    // Enter inside the body textarea still makes a new line.
    expect(fireEvent.keyDown(screen.getByLabelText("내용"), { key: "Enter" })).toBe(true);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "발행" })).toBeEnabled();
  });

  it("picks several groups and saves the notice as a draft (#1218)", async () => {
    await open(`/events/${EVENT}/notices/new`);
    fireEvent.change(await screen.findByLabelText("제목", {}, WAIT), { target: { value: "조장 모임" } });
    fireEvent.change(screen.getByLabelText("내용"), { target: { value: "9시 소강당" } });
    // 전체 off clears every box and nothing can be sent; then 조장 + 운영진 (#1218, 공지-34).
    fireEvent.click(screen.getByLabelText("전체"));
    for (const name of ["전체", "참가자", "조장", "운영진"]) {
      expect(screen.getByLabelText(name)).not.toBeChecked();
      expect(screen.getByLabelText(name)).toBeEnabled();
    }
    expect(screen.getByRole("button", { name: "발행" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "초안으로 저장" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("참가자"));
    expect(screen.getByLabelText("조장")).toBeChecked();
    expect(screen.getByLabelText("조장")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("참가자"));
    expect(screen.getByLabelText("조장")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("운영진"));
    fireEvent.click(screen.getByLabelText("조장"));
    expect(screen.getByLabelText("조장")).toBeChecked();
    expect(screen.getByLabelText("운영진")).toBeChecked();
    expect(screen.getByLabelText("전체")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "초안으로 저장" }));

    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("초안으로 저장했어요.");
    expect(screen.getByText("받는 사람 · 조장·운영진")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "발행" }));
    expect(await screen.findByText(/발행했어요/, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "지우기" })).not.toBeInTheDocument();
  });

  it("marks every audience on the list but the default 전체 (#483, #1216)", async () => {
    seed({ title: "모두에게", audience: "EVERYONE" });
    seed({ title: "조장에게", audience: "LEADERS" });
    seed({ title: "참가자에게", audience: "ALL" });
    await open(`/events/${EVENT}/notices`);
    const everyone = await screen.findByRole("link", { name: /^모두에게/ }, WAIT);
    const leaders = screen.getByRole("link", { name: /조장에게/ });
    expect(within(everyone).queryByText("전체")).not.toBeInTheDocument();
    expect(within(leaders).getByText("조장")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /참가자에게/ })).getByText("참가자")).toBeInTheDocument();
  });

  it("deletes a draft after confirming", async () => {
    const draft = seed({ title: "지울 초안", publish: false });
    await open(`/events/${EVENT}/notices/${draft.noticeId}`);
    await choose("지우기");
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("저장한 초안이 없어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("offers 다시 알림 only when a published notice's content changes, and lists it as 수정됨", async () => {
    const notice = seed({ title: "처음 제목" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}/edit`);
    await screen.findByDisplayValue("처음 제목", {}, WAIT);
    expect(screen.getByText(/"수정됨"으로 보여요/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/다시 알림/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "고친 제목" } });
    const renotify = screen.getByRole("checkbox", { name: /다시 알림/ });
    expect(renotify).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("저장했어요.");
    expect(screen.getByText(/수정됨/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "공지 목록" }));
    expect(await screen.findByText("고친 제목", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/수정됨/)).toBeInTheDocument();
  });

  it("reloads the current notice on a concurrent edit and keeps my text to look at", async () => {
    const notice = seed({ title: "원래 제목" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}/edit`);
    await screen.findByDisplayValue("원래 제목", {}, WAIT);
    editAsOtherOperator(EVENT, notice.noticeId, { title: "다른 사람이 고친 제목" });
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "내가 고친 제목" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("Local manager님이 먼저 고쳤어요.");
    expect(await screen.findByDisplayValue("다른 사람이 고친 제목", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("내가 고친 제목")).toBeInTheDocument();
  });

  it("keeps the version it opened with after a background refresh, so a late save still tells of the other edit (#674)", async () => {
    const notice = seed({ title: "원래 제목", body: "원래 내용" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}/edit`);
    await screen.findByDisplayValue("원래 제목", {}, WAIT);
    editAsOtherOperator(EVENT, notice.noticeId, { body: "다른 사람이 고친 내용" });
    // The operator screen's refresh check sees the notice write and reads the notice again behind the form.
    const refreshed = waitForRequest(`/api/v1/operator/events/${EVENT}/notices/${notice.noticeId}`);
    document.dispatchEvent(new Event("visibilitychange"));
    await refreshed;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("내용")).toHaveValue("원래 내용");
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "내가 고친 제목" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("Local manager님이 먼저 고쳤어요.");
    expect(await screen.findByDisplayValue("다른 사람이 고친 내용", {}, WAIT)).toBeInTheDocument();

    // After the reload the form saves on the version it showed.
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "내가 고친 제목" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("저장했어요.");
    expect(screen.getByText("다른 사람이 고친 내용")).toBeInTheDocument();
  });

  it("refuses a fourth pin with the server's limit and names the pinned notices", async () => {
    seed({ title: "고정 하나", pinned: true });
    seed({ title: "고정 둘", pinned: true });
    seed({ title: "고정 셋", pinned: true });
    const fourth = seed({ title: "네 번째" });
    await open(`/events/${EVENT}/notices/${fourth.noticeId}`);
    await choose("고정");
    const alert = await screen.findByRole("alert", {}, WAIT);
    expect(alert).toHaveTextContent("고정은 3개까지예요. 다른 고정을 풀어 주세요.");
    expect(await within(alert).findByRole("link", { name: "고정 하나" }, WAIT)).toBeInTheDocument();
  });

  it("publishes on the retry after a pin limit stopped the first publish, without a false conflict (#1029)", async () => {
    seed({ title: "고정 하나", pinned: true });
    seed({ title: "고정 둘", pinned: true });
    seed({ title: "고정 셋", pinned: true });
    const draft = seed({ title: "초안", publish: false, pinned: true });
    await open(`/events/${EVENT}/notices/${draft.noticeId}/edit`);
    await screen.findByDisplayValue("초안", {}, WAIT);
    // The title is saved (version +1) and then the publish is refused at the pin limit.
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "고친 초안" } });
    fireEvent.click(screen.getByRole("button", { name: "발행" }));
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("고정은 3개까지예요.");
    // Unpin and try again: this must publish, not tell me someone else edited first.
    fireEvent.click(screen.getByRole("checkbox", { name: /고정/ }));
    fireEvent.click(screen.getByRole("button", { name: "발행" }));
    expect(await screen.findByRole("status", {}, WAIT)).toHaveTextContent("발행했어요.");
    expect(screen.queryByText(/먼저 고쳤어요/)).not.toBeInTheDocument();
  });

  it("pins and unpins right from the list, and stops at three", async () => {
    seed({ title: "고정 하나", pinned: true });
    seed({ title: "고정 둘", pinned: true });
    seed({ title: "목록에서 고정" });
    await open(`/events/${EVENT}/notices`);
    fireEvent.click(await screen.findByRole("button", { name: "목록에서 고정 고정" }, WAIT));
    expect(await screen.findByText("고정했어요.", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("고정 3/3", {}, WAIT)).toBeInTheDocument();
    // The pin says it: no 고정 badge next to it.
    expect(screen.queryByText("고정")).not.toBeInTheDocument();
    seed({ title: "넷째" });
    fireEvent.click(await screen.findByRole("button", { name: "목록에서 고정 고정 풀기" }, WAIT));
    expect(await screen.findByText("고정을 풀었어요.", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("고정 2/3", {}, WAIT)).toBeInTheDocument();
  });

  it("disables 고정 on the list when three are pinned, and hides it from a reader", async () => {
    seed({ title: "고정 하나", pinned: true });
    seed({ title: "고정 둘", pinned: true });
    seed({ title: "고정 셋", pinned: true });
    seed({ title: "넷째" });
    const view = await open(`/events/${EVENT}/notices`);
    expect(await screen.findByRole("button", { name: "넷째 고정" }, WAIT)).toBeDisabled();
    expect(screen.getByRole("button", { name: "고정 하나 고정 풀기" })).toBeEnabled();
    view.unmount();
    await open(`/events/${EVENT}/notices`, 2);
    expect(await screen.findByText("넷째", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "넷째 고정" })).not.toBeInTheDocument();
    // No pin button for a reader, so the badge still tells what is pinned.
    expect(screen.getAllByText("고정")).toHaveLength(3);
  });

  it("archives, hides from the published list, and unarchives", async () => {
    const notice = seed({ title: "보관할 공지" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}`);
    await choose("보관");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "보관" }));
    expect(await screen.findByText(/보관했어요/, {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "보관 해제" }));
    expect(await screen.findByText("보관을 해제했어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "보관 해제" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "공지 더보기" }));
    expect(screen.getByRole("menuitem", { name: "고정" })).toBeInTheDocument();
  });

  it("lets STAFF read without write buttons", async () => {
    const notice = seed({ title: "읽기만" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}`, 2);
    expect(await screen.findByRole("heading", { name: "읽기만" }, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("공지를 쓸 권한이 없어 읽기만 할 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "고치기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "공지 더보기" })).not.toBeInTheDocument();
  });

  it("copies the share text (title, body, participant address) of a published notice (D5)", async () => {
    if (!navigator.clipboard) {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn() } });
    }
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const notice = seed({ title: "  집회 장소 변경 ", body: "대강당으로 와 주세요.\n7시 50분까지" });
    await open(`/events/${EVENT}/notices/${notice.noticeId}`);
    const button = await screen.findByRole("button", { name: "공유 문구 복사" }, WAIT);
    fireEvent.click(button);
    // The button itself turns into 복사됨; no separate message box (button copy, #557).
    expect(await within(button).findByText("복사됨", { selector: ":not(.scene-copy__spacer)" }, WAIT)).toBeInTheDocument();
    // The event's one short address (#555), the same one 주소·QR shows.
    expect(write).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`^집회 장소 변경\n\n대강당으로 와 주세요.\n7시 50분까지\n\n${window.location.origin}/e/[2-9A-HJKMNP-Z]{6}$`),
      ),
    );
    write.mockRestore();
  });

  it("offers 공유 문구 복사 to a reader, but not on a draft or a staff notice (D5)", async () => {
    const leaders = seed({ title: "조장 공지", audience: "LEADERS" });
    const view = await open(`/events/${EVENT}/notices/${leaders.noticeId}`, 2);
    expect(await screen.findByRole("button", { name: "공유 문구 복사" }, WAIT)).toBeInTheDocument();
    view.unmount();

    const draft = seed({ title: "초안", publish: false });
    const second = await open(`/events/${EVENT}/notices/${draft.noticeId}`);
    expect(await screen.findByRole("button", { name: "발행" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "공유 문구 복사" })).not.toBeInTheDocument();
    second.unmount();

    const staff = seed({ title: "운영진 공지", audience: "STAFF" });
    await open(`/events/${EVENT}/notices/${staff.noticeId}`);
    expect(await screen.findByRole("link", { name: "고치기" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "공유 문구 복사" })).not.toBeInTheDocument();
  });

  it("hides 공지 쓰기 from a MANAGER whose NOTICE_WRITE is revoked", async () => {
    revokePermissions(EVENT, localUsers[1].userId, ["NOTICE_WRITE"]);
    await open(`/events/${EVENT}/notices`, 1);
    expect(await screen.findByText("공지를 쓸 권한이 없어 읽기만 할 수 있어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "공지 쓰기" })).not.toBeInTheDocument();
  });

  it("reads only on an archived event and still writes on an ended one", async () => {
    seed({ title: "보관 행사 공지" });
    const view = await open(`/events/${EVENT}/notices`, 0, "ARCHIVED");
    expect(await screen.findByText("보관 행사 공지", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("보관한 행사라 공지를 읽기만 할 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "공지 쓰기" })).not.toBeInTheDocument();
    view.unmount();

    await open(`/events/${EVENT}/notices`, 0, "ENDED");
    expect(await screen.findByRole("link", { name: "공지 쓰기" }, WAIT)).toBeInTheDocument();
  });

  it("shows staff notices on the event home and opens one", async () => {
    seed({ title: "전체 공지" });
    seed({ title: "운영진 회의 10시", audience: "STAFF" });
    await open(`/events/${EVENT}`);
    const card = await screen.findByRole("region", { name: "운영진 공지" }, WAIT);
    expect(await within(card).findByText("운영진 회의 10시", {}, WAIT)).toBeInTheDocument();
    expect(within(card).queryByText("전체 공지")).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("link", { name: /운영진 회의 10시/ }));
    expect(await screen.findByRole("heading", { name: "운영진 회의 10시" }, WAIT)).toBeInTheDocument();
  });

  it("opens 공지 from the event menu", async () => {
    await open(`/events/${EVENT}`);
    const links = await screen.findAllByRole("link", { name: "공지" }, WAIT);
    expect(links[0]).toHaveAttribute("href", `/events/${EVENT}/notices`);
  });

  it("draws the body as text and links only http(s) addresses", async () => {
    const notice = seed({ body: "<script>alert(1)</script> <b>굵게</b>\njavascript:alert(1) 안내 https://example.com/a?b=1." });
    const view = await open(`/events/${EVENT}/notices/${notice.noticeId}`);
    expect(await screen.findByText(/<script>alert\(1\)<\/script>/, {}, WAIT)).toBeInTheDocument();
    expect(view.container.querySelector("script")).toBeNull();
    expect(view.container.querySelector(".notice-detail__body b")).toBeNull();
    const links = within(view.container.querySelector(".notice-detail__body") as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://example.com/a?b=1");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[0]).toHaveAttribute("target", "_blank");
  });
});

describe("splitLinks", () => {
  it("keeps other schemes and trailing punctuation as text", () => {
    expect(splitLinks("javascript:alert(1) data:text/html,x")).toEqual([{ kind: "text", value: "javascript:alert(1) data:text/html,x" }]);
    expect(splitLinks("보세요 (http://a.kr/x).")).toEqual([
      { kind: "text", value: "보세요 (" },
      { kind: "link", value: "http://a.kr/x" },
      { kind: "text", value: ")." },
    ]);
  });
});

