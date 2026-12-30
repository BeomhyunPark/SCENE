import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createOperatorNotice } from "../../mocks/noticeStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { readParticipantNotifications } from "../../mocks/participantNotificationStore";
import { checkInCandidates } from "../../mocks/participantStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function seed(title: string, audience: "ALL" | "STAFF", publish = true): string {
  const result = createOperatorNotice(EVENT, OWNER, { title, body: "본문", audience: [{ type: audience }], publish });
  if (!("notice" in result)) throw new Error("seed failed");
  return (result.notice as { noticeId: string }).noticeId;
}

async function open(path: string) {
  setLifecycle(EVENT, "ACTIVE", 4);
  await login({ userId: OWNER });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

// D6 (#552): one number, "읽음 M/N", on published notices participants see. No names.
describe("notice read counts", () => {
  it("shows 읽음 M/N on a published notice and nothing on staff notices or drafts", async () => {
    seedDemoRoster(5);
    const people = checkInCandidates(EVENT);
    expect(people).toHaveLength(5);
    const noticeId = seed("집합 장소 변경", "ALL");
    seed("운영진 모임", "STAFF");
    seed("쓰다 만 공지", "ALL", false);
    // One participant opens the notice (the detail marks its notifications read).
    readParticipantNotifications(people[0].participantId, { target: { type: "NOTICE", id: noticeId } });

    const { unmount } = await open(`/events/${EVENT}/notices`);
    const count = `읽음 1/${people.length}`;
    expect(await screen.findByText(new RegExp(count), {}, WAIT)).toBeInTheDocument();
    expect(screen.getAllByText(/읽음 \d+\/\d+/)).toHaveLength(1);
    unmount();

    await open(`/events/${EVENT}/notices/${noticeId}`);
    expect(await screen.findByText(new RegExp(count), {}, WAIT)).toBeInTheDocument();
    // How many have not read it is on the button that tells them again (DEC-178); still no names.
    expect(screen.getByRole("button", { name: `안 읽은 ${people.length - 1}명에게 다시 알리기` })).toBeInTheDocument();
  });
});
