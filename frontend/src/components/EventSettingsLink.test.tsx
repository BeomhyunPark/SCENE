import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { EventSettingsLink } from "./EventSettingsLink";

describe("EventSettingsLink", () => {
  it("is one 행사 설정 link as a gear only at every width (DEC-107)", () => {
    render(
      <MemoryRouter>
        <EventSettingsLink eventId="e1" />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "행사 설정" });
    expect(link).toHaveAttribute("href", "/events/e1/settings");
    expect(link).toHaveAttribute("title", "행사 설정");
    expect(link.querySelector("svg.scene-icon")).not.toBeNull();
    expect(link).toHaveClass("event-settings-link");
    expect(link).not.toHaveTextContent("행사 설정");
  });
});
