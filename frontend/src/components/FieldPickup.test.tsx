import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RosterItem } from "../api/checkIns";
import { PickupDialog } from "./FieldPickup";

const ITEM: RosterItem = {
  participantId: "p1",
  applicationId: null,
  name: "박서준",
  cohort: null,
  room: null,
  lodging: null,
  phoneLast4: "1234",
  checkIn: null,
  arrival: null,
  departure: null,
  allergy: null,
  guardian: null,
};

describe("귀가 dialog (#1229)", () => {
  it("shows the guardian the form named, and nothing when there is none", () => {
    const { unmount } = render(<PickupDialog item={{ ...ITEM, guardian: "김영희" }} onClose={() => {}} onConfirm={() => {}} />);
    expect(within(screen.getByRole("dialog")).getByText("보호자 김영희")).toBeInTheDocument();
    unmount();
    render(<PickupDialog item={ITEM} onClose={() => {}} onConfirm={() => {}} />);
    expect(within(screen.getByRole("dialog")).queryByText(/^보호자 /)).not.toBeInTheDocument();
  });
});
