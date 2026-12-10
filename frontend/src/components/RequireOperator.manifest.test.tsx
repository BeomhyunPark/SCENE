import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/errors";
import { createQueryClient } from "../api/queryClient";
import { getMe } from "../api/session";
import { RequireOperator } from "./RequireOperator";

vi.mock("../api/session", () => ({ getMe: vi.fn() }));

const manifest = () => document.head.querySelector('link[rel="manifest"]');

function renderOperator() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={["/events"]}>
        <Routes>
          <Route element={<RequireOperator />}>
            <Route path="/events" element={<p>운영 화면</p>} />
          </Route>
          <Route path="/login" element={<p>로그인</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

// #986: the PC install manifest rides on the signed-in operator screens only.
describe("operator manifest link", () => {
  it("is added once the operator is signed in, and removed when the screen goes away", async () => {
    vi.mocked(getMe).mockResolvedValue({} as Awaited<ReturnType<typeof getMe>>);
    const view = renderOperator();
    await screen.findByText("운영 화면");
    expect(manifest()?.getAttribute("href")).toBe("/operator.webmanifest");
    view.unmount();
    expect(manifest()).toBeNull();
  });

  it("is not added when the operator is sent to log in", async () => {
    vi.mocked(getMe).mockRejectedValue(new ApiError({ status: 401, code: "AUTHENTICATION_REQUIRED" }));
    renderOperator();
    await screen.findByText("로그인");
    await waitFor(() => expect(manifest()).toBeNull());
  });
});
