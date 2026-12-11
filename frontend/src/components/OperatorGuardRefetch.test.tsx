import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/errors";
import { getEvent, type EventDetail } from "../api/events";
import { createQueryClient } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { EventScreen } from "./EventScreen";
import { RequireOperator } from "./RequireOperator";

vi.mock("../api/session", () => ({ getMe: vi.fn() }));
vi.mock("../api/events", () => ({ getEvent: vi.fn() }));
vi.mock("../api/useCurrentSpace", () => ({ useCurrentSpace: () => ({ space: undefined }) }));
vi.mock("./OperatorShell", () => ({ OperatorShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const WAIT = { timeout: 4000 };
const serverError = () => new ApiError({ status: 500, code: "UNEXPECTED" });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function Kept() {
  // Stands in for a screen holding unsaved state (e.g. the check-in queue).
  return <input aria-label="입력 중" defaultValue="" />;
}

function mount(client: QueryClient, ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/x"]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

// #1024: a failed background refetch must not unmount a screen that already has its data.
describe("operator guards keep data across a failed refetch", () => {
  it("RequireOperator keeps the outlet mounted when /me refetch fails with 5xx", async () => {
    vi.mocked(getMe).mockResolvedValueOnce({} as Awaited<ReturnType<typeof getMe>>);
    const client = createQueryClient();
    mount(
      client,
      <Routes>
        <Route element={<RequireOperator />}>
          <Route path="/x" element={<Kept />} />
        </Route>
      </Routes>,
    );
    const input = (await screen.findByLabelText("입력 중")) as HTMLInputElement;
    input.value = "대기 중";

    vi.mocked(getMe).mockRejectedValue(serverError());
    await act(() => client.invalidateQueries({ queryKey: queryKeys.me }));
    await waitFor(() => expect(client.getQueryState(queryKeys.me)?.status).toBe("error"), WAIT);

    expect(screen.queryByText("불러오지 못했어요.")).toBeNull();
    expect((screen.getByLabelText("입력 중") as HTMLInputElement).value).toBe("대기 중");
  });

  it("RequireOperator still sends to login on 401 even with earlier data", async () => {
    vi.mocked(getMe).mockResolvedValueOnce({} as Awaited<ReturnType<typeof getMe>>);
    const client = createQueryClient();
    mount(
      client,
      <Routes>
        <Route element={<RequireOperator />}>
          <Route path="/x" element={<Kept />} />
        </Route>
        <Route path="/login" element={<p>로그인</p>} />
      </Routes>,
    );
    await screen.findByLabelText("입력 중");
    vi.mocked(getMe).mockRejectedValue(new ApiError({ status: 401, code: "AUTHENTICATION_REQUIRED" }));
    await act(() => client.invalidateQueries({ queryKey: queryKeys.me }));
    await screen.findByText("로그인", undefined, WAIT);
  });

  it("EventScreen keeps children mounted when the event refetch fails with 5xx", async () => {
    vi.mocked(getEvent).mockResolvedValueOnce({ eventId: "e1" } as EventDetail);
    const client = createQueryClient();
    mount(
      client,
      <Routes>
        <Route path="/x" element={<EventScreen eventId="e1">{() => <Kept />}</EventScreen>} />
      </Routes>,
    );
    const input = (await screen.findByLabelText("입력 중")) as HTMLInputElement;
    input.value = "대기 중";

    vi.mocked(getEvent).mockRejectedValue(serverError());
    await act(() => client.invalidateQueries({ queryKey: queryKeys.event("e1") }));
    await waitFor(() => expect(client.getQueryState(queryKeys.event("e1"))?.status).toBe("error"), WAIT);

    expect(screen.queryByText("불러오지 못했어요.")).toBeNull();
    expect((screen.getByLabelText("입력 중") as HTMLInputElement).value).toBe("대기 중");
  });

  it("EventScreen still shows 'not found' on 404 even with earlier data", async () => {
    vi.mocked(getEvent).mockResolvedValueOnce({ eventId: "e1" } as EventDetail);
    const client = createQueryClient();
    mount(
      client,
      <Routes>
        <Route path="/x" element={<EventScreen eventId="e1">{() => <Kept />}</EventScreen>} />
      </Routes>,
    );
    await screen.findByLabelText("입력 중");
    vi.mocked(getEvent).mockRejectedValue(new ApiError({ status: 404, code: "RESOURCE_NOT_FOUND" }));
    await act(() => client.invalidateQueries({ queryKey: queryKeys.event("e1") }));
    await screen.findByText("행사를 찾을 수 없어요", undefined, WAIT);
  });
});
