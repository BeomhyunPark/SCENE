import { Component, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lazyScreen, page, type LazyScreen } from "./lazyScreen";
import { ScreenOutlet } from "./ScreenOutlet";

const reload = vi.fn();
type Module = Record<"Gone" | "Home", () => ReactNode>;
const chunkGone = (): Promise<Module> =>
  Promise.reject(new TypeError("Failed to fetch dynamically imported module"));

class Outer extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>바깥에서 받음</p> : this.props.children;
  }
}

function show(Screen: LazyScreen) {
  return render(
    <Outer>
      <MemoryRouter>
        <Routes>
          <Route element={<ScreenOutlet loading={<p>불러오는 중이에요.</p>} failed={<p>불러오지 못했어요.</p>} />}>
            <Route path="/" element={<Screen />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Outer>,
  );
}

describe("screens fetched on first use (#1170)", () => {
  beforeEach(() => {
    reload.mockReset();
    page.reload = reload;
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the group's loading screen until the code arrives", async () => {
    const Screen = lazyScreen(() => Promise.resolve({ Home: () => <h1>행사 홈</h1> }), "Home");
    show(Screen);
    expect(screen.getByText("불러오는 중이에요.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "행사 홈" })).toBeInTheDocument();
  });

  it("shows a screen whose code already arrived without the loading screen", async () => {
    const Screen = lazyScreen(() => Promise.resolve({ Home: () => <h1>행사 홈</h1> }), "Home");
    await Screen.preload();
    show(Screen);
    expect(screen.getByRole("heading", { name: "행사 홈" })).toBeInTheDocument();
    expect(screen.queryByText("불러오는 중이에요.")).toBeNull();
  });

  it("reloads once when a deploy removed the chunk, and keeps the loading screen meanwhile", async () => {
    show(lazyScreen(chunkGone, "Gone"));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByText("불러오는 중이에요.")).toBeInTheDocument();
  });

  it("does not reload again right after a reload: it says it could not load", async () => {
    show(lazyScreen(chunkGone, "Gone"));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The reloaded page fails the same way.
    show(lazyScreen(chunkGone, "Gone"));
    expect(await screen.findByText("불러오지 못했어요.")).toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never reloads for a preload (pointer, address), and fetches again on the next try", async () => {
    let calls = 0;
    const arrived: Module = { Gone: () => null, Home: () => <h1>행사 홈</h1> };
    const Screen = lazyScreen(() => (++calls === 1 ? chunkGone() : Promise.resolve(arrived)), "Home");
    await expect(Screen.preload()).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
    show(Screen);
    expect(await screen.findByRole("heading", { name: "행사 홈" })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("leaves other errors to go up as before", async () => {
    const Broken = () => {
      throw new Error("화면 오류");
    };
    const Screen = lazyScreen(() => Promise.resolve({ Broken }), "Broken");
    await Screen.preload();
    show(Screen);
    expect(screen.getByText("바깥에서 받음")).toBeInTheDocument();
    expect(screen.queryByText("불러오지 못했어요.")).toBeNull();
  });
});
