import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlusIcon, ChevronRightIcon } from "./Icon";
import { IconButton, IconButtonGroup, LeadingIconButton } from "./IconButton";

describe("IconButton", () => {
  it("is named by its label, hides the icon and fires once per click", () => {
    const onClick = vi.fn();
    const { container } = render(<IconButton label="다음 달" icon={<ChevronRightIcon />} onClick={onClick} />);
    const button = screen.getByRole("button", { name: "다음 달" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveTextContent("");
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire while disabled", () => {
    const onClick = vi.fn();
    render(<IconButton label="이전 조" icon={<ChevronRightIcon />} disabled onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "이전 조" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("groups a pair under one name and keeps a text button's visible words", () => {
    render(
      <>
        <IconButtonGroup label="이름 순서">
          <IconButton label="이름 아래로" icon={<ChevronRightIcon />} />
        </IconButtonGroup>
        <LeadingIconButton icon={<PlusIcon />}>조 추가</LeadingIconButton>
      </>,
    );
    expect(screen.getByRole("group", { name: "이름 순서" })).toContainElement(screen.getByRole("button", { name: "이름 아래로" }));
    expect(screen.getByRole("button", { name: "조 추가" })).toBeInTheDocument();
  });
});
