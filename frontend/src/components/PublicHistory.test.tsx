import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicHistory } from "./PublicHistory";

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

function renderPage() {
  render(
    <MemoryRouter>
      <PublicHistory />
    </MemoryRouter>,
  );
}

describe("PublicHistory", () => {
  it("shows one scene per version from 0.1 to 0.9 and links the film strip to each", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "한 장면씩 쌓아 온, SCENE" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(9);
    const film = within(screen.getByRole("navigation", { name: "장면 고르기" })).getAllByRole("link");
    expect(film.map((link) => link.getAttribute("aria-label"))).toEqual(
      ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9"].map((version) => `${version} 장면`),
    );
    for (const link of film) {
      expect(document.getElementById(link.getAttribute("href")!.slice(1))).not.toBeNull();
    }
    expect(screen.getByRole("link", { name: "SCENE" })).toHaveAttribute("href", "/");
  });

  it("opens at the top although its link is at the foot of the landing", () => {
    renderPage();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });

  it("changes the words with the kind of event in the 0.9 scene", () => {
    renderPage();
    const scene = within(document.getElementById("v0-9")!);
    expect(scene.getByText("또래")).toBeInTheDocument();

    fireEvent.click(scene.getByRole("button", { name: "성경학교" }));

    expect(scene.getByRole("button", { name: "성경학교" })).toHaveAttribute("aria-pressed", "true");
    expect(scene.getByText("나이")).toBeInTheDocument();
    expect(scene.getByText("교사")).toBeInTheDocument();
    expect(scene.queryByText("또래")).toBeNull();
  });
});
