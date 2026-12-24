import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import type { DeletionAccount, DeletionParticipant, WatchView } from "../api/watch";
import { server } from "../mocks/server";

const view: WatchView = {
  spaces: [{ spaceId: "s1", name: "사랑교회", ownerNames: ["김*표"], memberCount: 1, lastActiveAt: null, aiCalls: 0, aiCostUsd: 0, events: [] }],
  newcomers: [],
  ai: [],
  features: [],
  errors: [],
};

function account(more: Partial<DeletionAccount> = {}): DeletionAccount {
  return {
    userId: "u1",
    name: "김*늘",
    signedUpAt: "2026-12-01T01:00:00Z",
    lastActiveAt: null,
    spaces: [{ spaceId: "s2", name: "하늘교회", role: "OWNER", deleted: true, events: 1 }],
    blocks: [],
    ...more,
  };
}

const person: DeletionParticipant = {
  participantId: "p1",
  name: "김*이",
  spaceName: "소망교회",
  eventName: "여름 성경학교",
  startDate: "2026-07-20",
  endDate: "2026-07-22",
  appliedAt: null,
};

function open(found: { accounts: DeletionAccount[]; participants: DeletionParticipant[] }, deleted: string[] = []) {
  server.use(
    http.get("/api/v1/operator/watch", () => HttpResponse.json(view)),
    http.post("/api/v1/operator/watch/deletions/find", () => HttpResponse.json(found)),
    http.post("/api/v1/operator/watch/accounts/:id/delete", ({ params }) => {
      deleted.push(`account ${String(params.id)}`);
      return HttpResponse.json({ deletedSpaces: 1 });
    }),
    http.post("/api/v1/operator/watch/participants/:id/delete", ({ params }) => {
      deleted.push(`participant ${String(params.id)}`);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("/api/v1/operator/watch/spaces/:id/delete", async ({ params, request }) => {
      deleted.push(`space ${String(params.id)} ${((await request.json()) as { name: string }).name}`);
      return HttpResponse.json({ deletedEvents: 0 });
    }),
  );
  render(
    <MemoryRouter initialEntries={["/x/secret"]}>
      <App />
    </MemoryRouter>,
  );
}

async function search(text: string) {
  fireEvent.change(await screen.findByRole("textbox", { name: "이메일 또는 전화번호" }), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "찾기" }));
}

describe("삭제 요청 (#1394)", () => {
  it("deletes an account found by email after asking once more", async () => {
    const deleted: string[] = [];
    open({ accounts: [account()], participants: [] }, deleted);
    await search("haneul@example.com");
    expect(await screen.findByText("김*늘")).toBeInTheDocument();
    expect(screen.getByText("같이 지워짐")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "계정 지우기" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("하늘교회도 같이 지워져요. 되돌릴 수 없어요.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("지웠어요.")).toBeInTheDocument();
    expect(deleted).toEqual(["account u1"]);
  });

  it("names what stops an account and keeps the button off", async () => {
    open({ accounts: [account({ blocks: [{ kind: "SPACE_OWNER", spaceName: "믿음교회", eventName: null }] })], participants: [] });
    await search("lee@example.com");
    expect(await screen.findByText("믿음교회 대표를 먼저 넘겨야 해요")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "계정 지우기" })).toBeDisabled();
  });

  it("deletes one person found by phone", async () => {
    const deleted: string[] = [];
    open({ accounts: [], participants: [person] }, deleted);
    await search("010-1234-5678");
    expect(await screen.findByText("소망교회 · 여름 성경학교 · 2026. 7. 20–22")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "지우기" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "지우기" }));
    expect(await screen.findByText("지웠어요.")).toBeInTheDocument();
    expect(deleted).toEqual(["participant p1"]);
  });

  it("deletes an organization once its name is typed back", async () => {
    const deleted: string[] = [];
    open({ accounts: [], participants: [] }, deleted);
    fireEvent.click(await screen.findByRole("button", { name: "사랑교회" }));
    fireEvent.click(screen.getByRole("button", { name: "조직 지우기" }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "지우기" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "조직 이름" }), { target: { value: "사랑교회" } });
    fireEvent.click(confirm);
    await screen.findByRole("heading", { name: "조직 현황" });
    await expect.poll(() => deleted).toEqual(["space s1 사랑교회"]);
  });
});
