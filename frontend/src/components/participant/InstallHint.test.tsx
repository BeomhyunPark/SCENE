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
    vi.restoreAllMocks();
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

  it("offers 추가 on a phone whose browser has the dialog (#1243)", () => {
    fakeMedia({ desktop: false });
    render(<InstallHint />);
    const { prompt } = offerInstall();
    expect(screen.getByText("홈 화면에 추가하면 바로 들어올 수 있어요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "설치" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("shows the share-menu step on an iPhone, where there is no dialog (#1243)", () => {
    fakeMedia({ desktop: false });
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    );
    render(<InstallHint />);
    expect(screen.queryByText(/공유 → 홈 화면에 추가/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "추가" }));
    expect(screen.getByText(/공유 → 홈 화면에 추가/)).toBeInTheDocument();
  });

  it("hands the page to the phone's browser from KakaoTalk (#1243)", () => {
    fakeMedia({ desktop: false });
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36;KAKAOTALK 2410460",
    );
    render(<InstallHint />);
    expect(screen.getByRole("link", { name: "브라우저로 열기" }).getAttribute("href")).toBe(
      `kakaotalk://web/openExternal?url=${encodeURIComponent(window.location.href)}`,
    );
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
