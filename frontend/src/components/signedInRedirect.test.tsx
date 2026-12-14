import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { markSignedIn, seemsSignedIn } from "../api/signedInHint";
import { server } from "../mocks/server";

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
}

const me = { userId: "00000000-0000-4000-8000-000000000001", displayName: "운영자", email: null };

function sessionLive() {
  server.use(http.get("/api/v1/operator/me", () => HttpResponse.json(me)));
}

afterEach(() => localStorage.clear());

describe("a browser still signed in", () => {
  it("opens the event list from the landing", async () => {
    sessionLive();
    markSignedIn();
    renderAt("/");
    expect(screen.queryByRole("button", { name: "시작하기" })).toBeNull();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/events"));
  });

  it("opens the saved page from a direct /login visit", async () => {
    sessionLive();
    markSignedIn();
    renderAt(`/login?next=${encodeURIComponent("/organization")}`);
    expect(screen.queryByRole("heading", { name: "SCENE 시작하기" })).toBeNull();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/organization"));
  });

  it("shows the landing and forgets the mark once the session has ended", async () => {
    markSignedIn();
    renderAt("/");
    expect((await screen.findAllByRole("button", { name: "시작하기" })).length).toBe(2);
    expect(seemsSignedIn()).toBe(false);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("asks nothing of the server without the mark", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderAt("/");
    expect(screen.getAllByRole("button", { name: "시작하기" })).toHaveLength(2);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
