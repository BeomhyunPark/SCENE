import { render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { seedDemoRoster } from "../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import {
  reviseApplication,
  tableApplications,
} from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";
import { FROM_NOTIFICATION } from "./notificationHref";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;

type Field = { fieldId: string; label: string };

function seed() {
  const { fields } = seedDemoRoster(3) as { fields: Field[] };
  const field = (label: string) => fields.find((item) => item.label === label)!;
  const person = tableApplications(EVENT)[0];
  return {
    age: field("나이"),
    prayer: field("기도 제목"),
    guardian: field("보호자 연락처"),
    person,
  };
}

/** The current application of the participant (each edit makes a new one). */
function current(participantId: string): string {
  return tableApplications(EVENT).find(
    (row) => row.participantId === participantId,
  )!.applicationId;
}

function openDetail(applicationId: string, fromNotification = false) {
  // StrictMode remounts at once, as in the app: the first read must still be the one that counts.
  return render(
    <StrictMode>
      <MemoryRouter
        initialEntries={[
          {
            pathname: `/events/${EVENT}/participants/${applicationId}`,
            state: fromNotification ? FROM_NOTIFICATION : null,
          },
        ]}
      >
        <App />
      </MemoryRouter>
    </StrictMode>,
  );
}

async function answers(): Promise<HTMLElement> {
  const section = (
    await screen.findByRole("heading", { name: "신청 내용", level: 2 })
  ).closest("section")!;
  return section;
}

/** The changed questions as `label: before → after`, once the highlight settles. */
function changedRows(section: HTMLElement): string[] {
  return [...section.querySelectorAll(".application-change")].map((row) => {
    const label = row.querySelector("dt")!.firstChild!.textContent;
    const before = row.querySelector(
      ".application-change__row--before .application-change__value",
    )!.textContent;
    const after = row.querySelector(
      ".application-change__row--after .application-change__value",
    )!.textContent;
    return `${label}: ${before} → ${after}`;
  });
}

describe("신청 상세 highlights what changed since the operator last looked (#859)", () => {
  const scroll = vi.fn();
  beforeEach(() => {
    Element.prototype.scrollIntoView = scroll;
  });
  afterEach(() => {
    scroll.mockReset();
  });

  it("shows before and after on the first look only, and only newer changes after the next edit", async () => {
    const { age, prayer, person } = seed();
    await login({ userId: OWNER });
    // Looked at the first application once: nothing to highlight (revision 1 is not an edit).
    let view = openDetail(person.applicationId);
    let section = await answers();
    await screen.findByRole("heading", { name: "운영 메모" });
    expect(section.querySelector(".application-change")).toBeNull();
    view.unmount();

    reviseApplication(EVENT, person.applicationId, {
      [age.fieldId]: { number: 70 },
      [prayer.fieldId]: { text: "새 기도 제목" },
    });
    reviseApplication(EVENT, current(person.participantId), {
      [age.fieldId]: { number: 71 },
    });

    // Edited twice since: one cumulative before → after per question, from the revision seen.
    view = openDetail(current(person.participantId), true);
    section = await answers();
    await waitFor(() =>
      expect(
        section.querySelectorAll(".application-change").length,
      ).toBeGreaterThan(0),
    );
    const rows = changedRows(section);
    expect(rows.find((row) => row.startsWith("나이:"))).toMatch(/→ 71/);
    expect(rows.find((row) => row.startsWith("나이:"))).not.toMatch(
      /^나이: 7[01]/,
    );
    expect(within(section).getAllByText("변경됨").length).toBe(rows.length);
    expect(rows).toContainEqual(
      expect.stringMatching(/^기도 제목: .* → 새 기도 제목$/),
    );
    expect(section.textContent).not.toMatch(/line-through/);
    // Opened from a notification: the first changed question is brought into view.
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    // The change history at the bottom stays as it was.
    expect(
      screen.getByRole("heading", { name: "변경 이력" }),
    ).toBeInTheDocument();
    view.unmount();

    // Seen: opening it again shows the usual answers.
    view = openDetail(current(person.participantId), true);
    section = await answers();
    await screen.findByRole("heading", { name: "변경 이력" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(section.querySelector(".application-change")).toBeNull();
    expect(within(section).queryByText("변경됨")).toBeNull();
    view.unmount();

    // Edited again: only what changed after the last look.
    reviseApplication(EVENT, current(person.participantId), {
      [age.fieldId]: { number: 72 },
    });
    openDetail(current(person.participantId));
    section = await answers();
    await waitFor(() =>
      expect(changedRows(section)).toEqual(["나이: 71 세 → 72 세"]),
    );
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("leaves a contact answer the operator may not see out of the highlight", async () => {
    const { age, guardian, person } = seed();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_CONTACT_READ"]);
    await login({ userId: OWNER });
    reviseApplication(EVENT, person.applicationId, {
      [age.fieldId]: { number: 66 },
      [guardian.fieldId]: { text: "010-9999-8888" },
    });

    openDetail(current(person.participantId));
    const section = await answers();
    await waitFor(() => expect(changedRows(section).length).toBe(1));
    expect(changedRows(section)[0]).toMatch(/^나이: .* → 66 세$/);
    expect(document.body.textContent).not.toContain("010-9999-8888");
  });
});
