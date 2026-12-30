import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormDetail } from "../api/forms";
import { fillDateTime } from "../test/dateTime";
import { RegistrationPeriod } from "./RegistrationPeriod";

const HINT = "마감 시각이 없으면 행사 종료일까지 받아요";

function form(closesAt: string | null): FormDetail {
  return {
    formId: "form-1",
    acceptingApplications: true,
    acceptingEdits: true,
    opensAt: null,
    closesAt,
    registration: "OPEN",
    fields: [],
    locked: false,
    setup: null,
    startNotice: null,
    completionNotice: null,
  };
}

function show(closesAt: string | null, endDate: string | null) {
  render(<RegistrationPeriod form={form(closesAt)} endDate={endDate} canWrite pending={false} onSave={vi.fn()} />);
}

/** DEC-109: without a closing time the end date closes applications, and one line says so. */
describe("RegistrationPeriod end date line", () => {
  it("shows the line when there is no closing time", () => {
    show(null, "2027-01-24");
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it("drops it once a closing time is set", () => {
    show("2027-01-20T00:00:00+09:00", "2027-01-24");
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("does not show it for an event without an end date", () => {
    show(null, null);
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("follows the closing time being typed while editing", () => {
    show(null, "2027-01-24");
    fireEvent.click(screen.getByRole("button", { name: "기간 정하기" }));
    expect(screen.getByText(HINT)).toBeInTheDocument();
    fillDateTime(document.body, "닫는", "2027-01-20T18:00");
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
