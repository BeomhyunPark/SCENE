import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { localEvent } from "../../mocks/fixtures/seed";
import { participantCardHandlers } from "../../mocks/participantHomeTestHandlers";
import { server } from "../../mocks/server";
import { lastEvent } from "./offlineSnapshot";

const OTHER = "other-event-id";
const MINE = localEvent.eventId;
const SNAPSHOT_KEY = "scene.participant.offline.v1";
const WAIT = { timeout: 4000 };

afterEach(() => localStorage.clear());

describe("ParticipantEnter with a session of another event (#1025)", () => {
  it("shows this event's sign-in, not the other event's home, and saves nothing for it", async () => {
    // The phone is signed in to OTHER; the person opens this event's address.
    server.use(
      http.get("/api/v1/participant/me", () =>
        HttpResponse.json({ participantId: "person-1", eventId: OTHER, spaceId: "space-1", name: "김" }),
      ),
      ...participantCardHandlers(),
    );
    render(
      <MemoryRouter initialEntries={[`/participate/${MINE}`]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "들어가기" }, WAIT)).toBeInTheDocument();
    expect(screen.getByText("카카오로 들어가기")).toBeInTheDocument();
    // No offline copy or last event is written under this event's key with the other event's data.
    expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
    expect(lastEvent()).toBeNull();
  });
});
