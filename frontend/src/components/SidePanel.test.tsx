import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { createForm, setAccepting } from "../mocks/formStore";
import { setLifecycle } from "../mocks/operatorStore";
import { submitPublicApplication } from "../mocks/participantStore";
import { SidePanel } from "./SidePanel";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

/** jsdom has no matchMedia: a desktop here, so the list pages open their 옆 창. */
function desktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("옆 창 (#1279)", () => {
  it("closes with Esc and the × and leaves the keys to a dialog opened on top", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <SidePanel label="김하나" onClose={onClose}>
        <h2>김하나</h2>
      </SidePanel>,
    );
    const panel = screen.getByRole("dialog", { name: "김하나" });
    expect(panel).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(within(panel).getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <SidePanel label="김하나" onClose={onClose}>
        <div role="dialog" aria-label="확인" />
      </SidePanel>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("opens an application over 참가 현황 on a desktop and goes back to the list when closed", async () => {
    desktop();
    const form = createForm(EVENT, OWNER, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    const answers = form.fields
      .filter((field) => field.label === "이름" || field.label === "전화")
      .map((field) => ({ fieldId: field.fieldId, text: field.label === "이름" ? "김하나" : "010-1111-2222" }));
    const submitted = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
    if ("code" in submitted) throw new Error(submitted.code);
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/participants/${submitted.applicationId}`]}>
        <App />
      </MemoryRouter>,
    );

    const panel = await screen.findByRole("dialog", { name: "김하나" }, WAIT);
    // The list is the screen behind it; the application brings its name and its state line.
    expect(screen.getByRole("heading", { level: 1, name: "참가 현황" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "김하나" })).toBeInTheDocument();
    expect(await within(panel).findByText("미도착", undefined, WAIT)).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "신청 내용" })).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "김하나" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "참가 현황" })).toBeInTheDocument();
  });
});
