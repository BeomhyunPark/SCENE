import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditableName } from "./EditableName";

afterEach(cleanup);

describe("EditableName", () => {
  it("saves the typed name on Enter and goes back to the name", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditableName name="박범현" label="이름" onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "이름: 박범현" }));
    const input = screen.getByRole("textbox", { name: "이름" });
    fireEvent.change(input, { target: { value: "총무_박범현" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("총무_박범현"));
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });

  it("leaves with Esc without saving", () => {
    const onSave = vi.fn();
    render(<EditableName name="박범현" label="이름" onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "이름: 박범현" }));
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("stays open and says so when saving failed", async () => {
    render(
      <EditableName
        name="박범현"
        label="이름"
        onSave={() => Promise.reject(new Error("x"))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "이름: 박범현" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "저장하지 못했어요.",
    );
    expect(screen.getByRole("textbox")).toBeTruthy();
  });
});
