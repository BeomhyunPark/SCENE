import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginDone } from "./LoginDone";

vi.mock("../api/session", () => ({
  getMe: () => Promise.resolve({ userId: "u1", displayName: "하늘", email: null }),
}));

function open() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LoginDone />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("login done", () => {
  afterEach(() => localStorage.clear());

  it("greets a first visit and shows the three steps", async () => {
    open();
    expect(await screen.findByText("환영해요, 하늘님")).toBeInTheDocument();
    for (const step of ["계정 만들기", "운영 화면 준비", "행사 화면 열기"]) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
  });

  it("shows the same three steps when the operator comes back", async () => {
    localStorage.setItem("scene.welcomed.u1", "1");
    open();
    expect(await screen.findByText("다시 오셨네요, 하늘님")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "계정 만들기",
      "운영 화면 준비",
      "행사 화면 열기",
    ]);
  });
});
