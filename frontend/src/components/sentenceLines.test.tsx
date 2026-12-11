import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sentenceLines } from "./sentenceLines";

describe("sentenceLines", () => {
  it("breaks after each sentence and keeps the text the same", () => {
    const { container } = render(<p>{sentenceLines("로그인해요. 처음이면 만들어져요. 괜찮나요? 좋아요!")}</p>);
    expect(container.querySelectorAll("br")).toHaveLength(3);
    expect(container.textContent).toBe("로그인해요. 처음이면 만들어져요. 괜찮나요? 좋아요!");
  });

  it("leaves one sentence and decimals alone", () => {
    const { container } = render(<p>{sentenceLines("1.5배 늘어요")}</p>);
    expect(container.querySelector("br")).toBeNull();
    expect(container.textContent).toBe("1.5배 늘어요");
  });
});
