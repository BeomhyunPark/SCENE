import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";

const groupCss = readFileSync(join(process.cwd(), "src/components/ButtonGroup.css"), "utf8");

function Tool({ name }: { name: string }) {
  // Like 주소·QR or 엑셀로 내려받기: a button with a sibling (dialog, error) rendered next to it.
  return (
    <>
      <Button variant="secondary">{name}</Button>
      <p role="alert">오류</p>
    </>
  );
}

describe("ButtonGroup", () => {
  it("puts each tool in its own slot, fragments flattened, so only the ends are rounded", () => {
    render(
      <ButtonGroup label="명단 도구">
        <>
          <Button variant="secondary">신청서 설정</Button>
          <Tool name="주소·QR" />
        </>
        {null}
        <Tool name="엑셀로 내려받기" />
      </ButtonGroup>,
    );
    const group = screen.getByRole("group", { name: "명단 도구" });
    const items = group.querySelectorAll(":scope > .scene-button-group__item");
    expect(items).toHaveLength(3);
    expect(items[2]).toContainElement(screen.getByRole("button", { name: "엑셀로 내려받기" }));
    expect(groupCss).toMatch(/\.scene-button-group__item:first-child > :is\(\.scene-button, \.scene-icon-button\)\s*\{[^}]*border-start-start-radius:\s*8px;/);
    expect(groupCss).toMatch(/\.scene-button-group__item:last-child > :is\(\.scene-button, \.scene-icon-button\)\s*\{[^}]*border-end-end-radius:\s*8px;/);
  });

  it("renders nothing without tools and a single rounded slot with one", () => {
    const { container, rerender } = render(<ButtonGroup label="명단 도구">{null}</ButtonGroup>);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ButtonGroup label="명단 도구">
        <Button variant="secondary">신청서 설정</Button>
      </ButtonGroup>,
    );
    expect(screen.getByRole("group").querySelectorAll(".scene-button-group__item")).toHaveLength(1);
  });
});
