import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { confirmPasskey, deviceLabel, getPasskeys, registerPasskey, type PasskeyStatus } from "../api/passkeys";
import { PasskeyGate } from "./PasskeyGate";

vi.mock("../api/passkeys", async (original) => ({
  ...(await original<typeof import("../api/passkeys")>()),
  getPasskeys: vi.fn(),
  registerPasskey: vi.fn(),
  confirmPasskey: vi.fn(),
  passkeysWork: () => true,
}));

const status = (state: PasskeyStatus["state"]): PasskeyStatus => ({
  state,
  required: true,
  idleMinutes: 30,
  passkeys: [],
});

function mount() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <PasskeyGate>
          <input aria-label="입력 중" defaultValue="" />
        </PasskeyGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("운영자 패스키와 30분 잠금 (#1406)", () => {
  it("asks a new account to register a passkey before any screen", async () => {
    vi.mocked(getPasskeys).mockResolvedValue(status("SETUP"));
    vi.mocked(registerPasskey).mockResolvedValue(status("OK"));
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "패스키 등록하기" }));

    expect(await screen.findByLabelText("입력 중")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "패스키 등록하기" })).toBeNull();
  });

  it("covers the screen after 30 minutes without a touch and keeps what was typed", async () => {
    vi.mocked(getPasskeys).mockResolvedValue(status("OK"));
    vi.mocked(confirmPasskey).mockResolvedValue(status("OK"));
    mount();
    const input = (await screen.findByLabelText("입력 중")) as HTMLInputElement;
    input.value = "쓰던 중";

    await act(() => vi.advanceTimersByTimeAsync(31 * 60_000));
    const unlock = await screen.findByRole("button", { name: "패스키로 잠금 풀기" });
    fireEvent.click(unlock);

    await waitFor(() => expect(screen.queryByRole("button", { name: "패스키로 잠금 풀기" })).toBeNull());
    expect((screen.getByLabelText("입력 중") as HTMLInputElement).value).toBe("쓰던 중");
  });

  it("names the device without the browser's full description", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Safari/604.1")).toBe("iPhone");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131")).toBe("Windows");
    expect(deviceLabel("curl/8")).toBeNull();
  });
});
