import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { server } from "../../mocks/server";

const WAIT = { timeout: 4000 };

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("카카오로 들어가기 without an event (#1240)", () => {
  it("lists the account's events and enters the one picked", async () => {
    const entered: string[] = [];
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    server.use(
      http.get("/api/v1/public/kakao/events", () =>
        HttpResponse.json([
          { eventId: "ev-summer", name: "여름 성경학교", startDate: "2027-07-20", endDate: "2027-07-22" },
          { eventId: "ev-winter", name: "겨울 수련회", startDate: "2027-02-25", endDate: "2027-02-27" },
        ]),
      ),
      http.post("/api/v1/public/kakao/events/:eventId", ({ params }) => {
        entered.push(String(params.eventId));
        return HttpResponse.json({ location: `/participate/${String(params.eventId)}` });
      }),
    );
    openApp("/participate?kakao=pick");

    expect(await screen.findByRole("heading", { name: "내 행사" }, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /여름 성경학교/ }, WAIT)).toHaveTextContent("2027. 7. 20–22");
    fireEvent.click(screen.getByRole("button", { name: /겨울 수련회/ }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/participate/ev-winter"));
    expect(entered).toEqual(["ev-winter"]);
  });

  it("goes back to the start when the pick is gone", async () => {
    server.use(
      http.get("/api/v1/public/kakao/events", () =>
        HttpResponse.json({ code: "AUTHENTICATION_REQUIRED" }, { status: 401 }),
      ),
    );
    openApp("/participate?kakao=pick");
    expect(await screen.findByRole("alert", undefined, WAIT)).toHaveTextContent("카카오 로그인을 마치지 못했어요.");
    expect(screen.getByRole("link", { name: "카카오로 들어가기" })).toBeInTheDocument();
  });

  it("says when the account applied to nothing, with the event code beside it", () => {
    localStorage.setItem("scene.participant.lastEvent", "some-event");
    openApp("/participate?kakao=not_found");
    expect(screen.getByRole("alert")).toHaveTextContent("이 카카오로 신청한 행사가 없어요.");
    expect(screen.getByLabelText("행사 코드")).toBeInTheDocument();
  });
});
