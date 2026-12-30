import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";

const buttonCss = readFileSync(join(process.cwd(), "src/components/Button.css"), "utf8");

describe("ConfirmDialog footer", () => {
  it("puts the quiet dismiss button first and sizes every footer button 40 on operator screens", () => {
    const onClose = vi.fn();
    render(
      <ConfirmDialog title="할 일을 삭제할까요?" dismiss="닫기" onClose={onClose} actions={<DialogAction variant="danger">삭제</DialogAction>}>
        삭제한 할 일은 목록에서 빠져요.
      </ConfirmDialog>,
    );
    const [dismiss, confirm] = screen.getAllByRole("button");
    expect(dismiss).toHaveTextContent("닫기");
    expect(dismiss).toHaveClass("scene-button--secondary", "scene-button--size-40");
    expect(confirm).toHaveClass("scene-button--danger", "scene-button--size-40");
    fireEvent.click(dismiss);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses 48 on touch screens and can disable the dismiss button while saving", () => {
    render(
      <ConfirmDialog title="체크인을 취소할까요?" dismiss="돌아가기" dismissDisabled touch onClose={() => {}} actions={<DialogAction variant="danger">취소하기</DialogAction>}>
        사유
      </ConfirmDialog>,
    );
    expect(screen.getByRole("button", { name: "돌아가기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "돌아가기" })).toHaveClass("scene-button--size-48");
    expect(screen.getByRole("button", { name: "취소하기" })).toHaveClass("scene-button--size-48");
  });

  it("draws the red text button with the danger tokens", () => {
    expect(buttonCss).toMatch(/\.scene-button--danger-text\s*\{[^}]*background:\s*transparent;[^}]*color:\s*var\(--color-danger-fg\);/);
  });

  it("gives the keys to the dialog on top alone, each named by its own title (DEC-175)", () => {
    const under = vi.fn();
    const over = vi.fn();
    const first = (
      <ConfirmDialog title="신청서 예시" dismiss="닫기" onClose={under}>
        예시
      </ConfirmDialog>
    );
    const view = render(first);
    view.rerender(
      <>
        {first}
        <ConfirmDialog title="캡처 1" dismiss="취소" onClose={over}>
          캡처
        </ConfirmDialog>
      </>,
    );
    expect(screen.getByRole("dialog", { name: "캡처 1" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(over).toHaveBeenCalledTimes(1);
    expect(under).not.toHaveBeenCalled();
    view.rerender(<>{first}</>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(under).toHaveBeenCalledTimes(1);
  });
});
