import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listenForInstallPrompt, resetInstallPromptForTest } from "../../pwa/installPrompt";
import { InstallHint } from "./InstallHint";

function fakeMedia({ desktop, standalone = false }: { desktop: boolean; standalone?: boolean }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("standalone") ? standalone : query.includes("pointer: fine") ? desktop : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function offerInstall() {
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  act(() => {
    window.dispatchEvent(event);
  });
  return { prompt, event };
}

describe("PC install hint (#987)", () => {
  beforeEach(() => {
    resetInstallPromptForTest();
    window.localStorage.clear();
    listenForInstallPrompt();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows nothing until the browser offers install", () => {
    fakeMedia({ desktop: true });
    render(<InstallHint />);
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });

  it("shows one line and 설치 on a desktop browser; 설치 opens the browser's install dialog", () => {
    fakeMedia({ desktop: true });
    render(<InstallHint />);
    const { prompt, event } = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByText("SCENE을 앱으로 설치할 수 있어요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "설치" }));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });

  it("stays hidden on a phone", () => {
    fakeMedia({ desktop: false });
    render(<InstallHint />);
    offerInstall();
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });

  it("stays hidden inside the installed app", () => {
    fakeMedia({ desktop: true, standalone: true });
    render(<InstallHint />);
    offerInstall();
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });

  it("goes away once installed", () => {
    fakeMedia({ desktop: true });
    render(<InstallHint />);
    offerInstall();
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });

  it("닫기 hides it and is remembered on this browser", () => {
    fakeMedia({ desktop: true });
    const first = render(<InstallHint />);
    offerInstall();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
    first.unmount();

    resetInstallPromptForTest();
    listenForInstallPrompt();
    render(<InstallHint />);
    offerInstall();
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
  });
});
