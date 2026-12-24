import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { PullToRefresh } from "./PullToRefresh";

function touch(type: "touchStart" | "touchMove" | "touchEnd", y: number) {
  const touches = type === "touchEnd" ? [] : [{ clientY: y, clientX: 10, identifier: 1, target: document.body }];
  fireEvent[type](window, { touches, changedTouches: touches });
}

function pull(to: number) {
  act(() => {
    touch("touchStart", 0);
    touch("touchMove", to);
    touch("touchEnd", to);
  });
}

function setUp(enabled = true, extra: React.ReactNode = null) {
  const reload = vi.fn();
  render(
    <MemoryRouter>
      {extra}
      <PullToRefresh enabled={enabled} reload={reload} />
    </MemoryRouter>,
  );
  return reload;
}

describe("PullToRefresh", () => {
  it("reloads after a long pull from the top", () => {
    const reload = setUp();
    pull(200);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a short pull", () => {
    const reload = setUp();
    pull(60);
    expect(reload).not.toHaveBeenCalled();
  });

  it("stays off in a browser tab, which has its own pull-to-refresh", () => {
    const reload = setUp(false);
    pull(200);
    expect(reload).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains("scene-pull-refresh")).toBe(false);
  });

  it("asks before throwing away something typed on the screen", () => {
    const reload = setUp(true, <input aria-label="이름" />);
    const field = screen.getByLabelText("이름");
    fireEvent.input(field, { target: { value: "홍길동" } });
    pull(200);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText("적던 내용은 사라져요.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(reload).not.toHaveBeenCalled();
    expect((field as HTMLInputElement).value).toBe("홍길동");
  });

  it("does not start while a field is being typed in", () => {
    const reload = setUp(true, <input aria-label="이름" />);
    screen.getByLabelText("이름").focus();
    pull(200);
    expect(reload).not.toHaveBeenCalled();
  });
});
