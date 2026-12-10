import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { login } from "./api/session";
import { localUsers } from "./mocks/fixtures/seed";
import { server } from "./mocks/server";

// A production build: the join-request prototypes are replaced by the invitation notice (#356).
vi.mock("./prototypeScreens", () => ({ prototypeScreensEnabled: () => false }));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("invitation notice in a production build", () => {
  it.each(["/find-organization", "/join-pending"])("shows the notice instead of the prototype on %s", async (path) => {
    renderAt(path);

    expect(screen.getByRole("heading", { name: "초대 링크로 들어와 주세요" })).toBeInTheDocument();
    expect(screen.getByText(/조직 검색과 가입 요청은 아직 준비 중이에요/)).toBeInTheDocument();
    expect(screen.getByText(/행사 참가자라면 운영진이 보낸 행사 주소로 들어와 주세요\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /가입 요청/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.body.textContent).not.toContain("드림공동체");
    expect(document.querySelector('a[href="/signup"]')).toBeNull();
    // Someone without an organization may register one instead (DEC-097, #584).
    expect(await screen.findByRole("link", { name: "새 교회·단체 등록" })).toBeInTheDocument();
  });

  it("lets an account with an organization go back to the event screen from the notice", async () => {
    await login({ userId: localUsers[0].userId });
    renderAt("/find-organization");
    expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
    expect(await screen.findByRole("link", { name: "행사 화면으로" })).toHaveAttribute("href", "/events");
    expect(screen.queryByRole("link", { name: "새 교회·단체 등록" })).toBeNull();
  });

  it("offers 로그아웃 instead of the event screen to an account without an organization", async () => {
    server.use(
      http.get("/api/v1/operator/spaces", () =>
        HttpResponse.json({ items: [], page: { number: 0, size: 50, totalItems: 0, totalPages: 0 } }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderAt("/find-organization");

    expect(await screen.findByRole("link", { name: "새 교회·단체 등록" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "행사 화면으로" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
  });

  it("tells an operator without an organization to use an invitation link", async () => {
    server.use(
      http.get("/api/v1/operator/spaces", () =>
        HttpResponse.json({
          items: [],
          page: { number: 0, size: 50, totalItems: 0, totalPages: 0 },
        }),
      ),
      // No organization and no event either (#387): a collaborator would see 협력 중인 행사 instead.
      http.get("/api/v1/operator/events", () =>
        HttpResponse.json({
          items: [],
          page: { number: 0, size: 100, totalItems: 0, totalPages: 0 },
        }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderAt("/events");

    expect(await screen.findByText("아직 들어간 조직이 없어요")).toBeInTheDocument();
    // Same lines and buttons as the notice on /find-organization (checklist 12-10 로그인-20).
    expect(screen.getByText(/조직 검색과 가입 요청은 아직 준비 중이에요/)).toBeInTheDocument();
    expect(screen.getByText(/운영진에게 초대 링크를 받아 그 링크에서 Google로 로그인해 주세요\./)).toBeInTheDocument();
    expect(screen.getByText(/행사 참가자라면 운영진이 보낸 행사 주소로 들어와 주세요\./)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "조직 찾기" })).toBeNull();
    expect(screen.getByRole("link", { name: "새 교회·단체 등록" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    expect(screen.getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
    expect(await screen.findByRole("heading", { name: "SCENE 시작하기" })).toBeInTheDocument();
  });
});
