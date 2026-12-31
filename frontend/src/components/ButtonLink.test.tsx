import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { BackLink } from "./BackLink";
import { ButtonLink } from "./ButtonLink";

function Where() {
  const location = useLocation();
  return <p>{`${location.pathname}${JSON.stringify(location.state ?? null)}`}</p>;
}

function renderAt(node: ReactNode) {
  return render(
    <MemoryRouter initialEntries={["/here"]}>
      <Routes>
        <Route path="/here" element={node} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("navigation links (#559)", () => {
  it("draws a button-shaped link with a real address that carries state", () => {
    renderAt(
      <ButtonLink variant="secondary" size={40} to="/events/e1/settings" state={{ from: "home" }}>
        행사 설정
      </ButtonLink>,
    );
    const link = screen.getByRole("link", { name: "행사 설정" });
    expect(link).toHaveAttribute("href", "/events/e1/settings");
    expect(link).toHaveClass("scene-button", "scene-button--secondary", "scene-button--size-40");
    fireEvent.click(link);
    expect(screen.getByText('/events/e1/settings{"from":"home"}')).toBeInTheDocument();
  });

  it("has no address while disabled", () => {
    renderAt(
      <ButtonLink variant="secondary" disabled to="/events/e1/notices/n1/edit">
        수정하기
      </ButtonLink>,
    );
    const link = screen.getByRole("link", { name: "수정하기" });
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(link);
    expect(screen.getByRole("link", { name: "수정하기" })).toBeInTheDocument();
  });

  it("draws the back link as one arrow named by its label and runs its click before leaving", () => {
    let left = false;
    renderAt(
      <BackLink to="/events" label="행사 목록" onClick={() => (left = true)} />,
    );
    const link = screen.getByRole("link", { name: "행사 목록" });
    expect(link).toHaveAttribute("title", "행사 목록");
    expect(link).toHaveAttribute("href", "/events");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(link);
    expect(left).toBe(true);
    expect(screen.getByText("/eventsnull")).toBeInTheDocument();
  });
});
