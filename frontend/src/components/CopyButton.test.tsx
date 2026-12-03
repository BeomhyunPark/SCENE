import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./CopyButton";

/** The label the button shows now (the others stay in the DOM only to hold the width). */
function shown(button: HTMLElement) {
  return button.querySelector(".scene-copy__labels > span:not(.scene-copy__spacer)")?.textContent;
}

function live() {
  return document.querySelector(".scene-copy__live");
}

describe("CopyButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    if (!navigator.clipboard) {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn() } });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("copies the text, shows 복사됨 on the button, reads it out, and returns after two seconds", async () => {
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    render(<CopyButton label="복사" aria-label="신청 주소 복사" copy="https://scene.example/apply/1" />);
    const button = screen.getByRole("button", { name: "신청 주소 복사" });
    expect(shown(button)).toBe("복사");
    expect(live()).toHaveAttribute("aria-live", "polite");
    expect(live()).toHaveTextContent("");

    await act(async () => fireEvent.click(button));
    expect(write).toHaveBeenCalledWith("https://scene.example/apply/1");
    expect(shown(button)).toBe("복사됨");
    expect(live()).toHaveTextContent("복사했어요.");
    // The name stays the same so a screen reader user still knows what the button is.
    expect(screen.getByRole("button", { name: "신청 주소 복사" })).toBe(button);

    act(() => vi.advanceTimersByTime(2000));
    expect(shown(button)).toBe("복사");
    expect(live()).toHaveTextContent("");
  });

  it("shows 복사 실패 when the clipboard refuses", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(<CopyButton label="공유 문구 복사" emphasis="primary" copy="text" />);
    const button = screen.getByRole("button", { name: "공유 문구 복사" });
    expect(button).toHaveClass("scene-button--primary", "scene-button--size-48");

    await act(async () => fireEvent.click(button));
    expect(shown(button)).toBe("복사 실패");
    expect(button).toHaveClass("scene-copy__button--failed");
    expect(live()).toHaveTextContent("복사하지 못했어요.");
  });

  it("lets a custom copy report another outcome (the QR saved as a file)", async () => {
    const copy = vi.fn().mockResolvedValue({ label: "파일로 받음", message: "QR을 파일로 받았어요." });
    render(<CopyButton label="QR 복사" copy={copy} />);
    const button = screen.getByRole("button", { name: "QR 복사" });
    expect(button).toHaveClass("scene-button--tertiary", "scene-button--size-32");

    await act(async () => fireEvent.click(button));
    expect(copy).toHaveBeenCalledOnce();
    expect(shown(button)).toBe("파일로 받음");
    expect(live()).toHaveTextContent("QR을 파일로 받았어요.");
  });
});
