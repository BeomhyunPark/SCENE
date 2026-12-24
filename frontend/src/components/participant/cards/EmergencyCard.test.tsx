import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../../App";
import { mapHref, parseEmergencyContacts, telHref } from "../../../api/emergencyContacts";
import { localEvent } from "../../../mocks/fixtures/seed";
import { participantCardHandlers, homeBody } from "../../../mocks/participantHomeTestHandlers";
import { server } from "../../../mocks/server";

const EVENT = localEvent.eventId;

function openHome(overrides: Parameters<typeof homeBody>[0]) {
  server.use(
    http.get("/api/v1/participant/home", () => HttpResponse.json(homeBody(overrides))),
    ...participantCardHandlers(),
    http.get("/api/v1/participant/me", () =>
      HttpResponse.json({ participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김" }),
    ),
  );
  render(
    <MemoryRouter initialEntries={[`/participate/${EVENT}`]}>
      <App />
    </MemoryRouter>,
  );
}

describe("비상 연락 card (DEC-160)", () => {
  it("is the last home card, with a call button per phone and a map button per address", async () => {
    openHome({
      emergencyContacts: [
        { name: "담당자 김은혜 전도사", phone: "010-2345-6789", address: null },
        { name: "가까운 병원", phone: "031-539-9114", address: "경기 포천시 포천로 1648" },
      ],
    });
    const card = await screen.findByRole("region", { name: "비상 연락" });
    const titles = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(titles.at(-1)).toBe("비상 연락");
    expect(within(card).getByRole("link", { name: "담당자 김은혜 전도사 전화" })).toHaveAttribute("href", "tel:01023456789");
    expect(within(card).getByRole("link", { name: "가까운 병원 지도" })).toHaveAttribute(
      "href",
      `https://map.naver.com/p/search/${encodeURIComponent("경기 포천시 포천로 1648")}`,
    );
    expect(within(card).queryByRole("link", { name: "담당자 김은혜 전도사 지도" })).not.toBeInTheDocument();
    expect(within(card).getByText("031-539-9114")).toBeInTheDocument();
  });

  it("has no card without a line, or from an older server", async () => {
    openHome({});
    expect(await screen.findByText("2027 청년부 겨울수련회")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "비상 연락" })).not.toBeInTheDocument();
  });

  it("opens Google 지도 abroad and keeps the + of a phone", async () => {
    openHome({
      event: { timeZone: "Asia/Bangkok" },
      emergencyContacts: [{ name: "숙소", phone: "+66 53 123 456", address: "123 Nimmanhaemin Rd" }],
    });
    const card = await screen.findByRole("region", { name: "비상 연락" });
    expect(within(card).getByRole("link", { name: "숙소 전화" })).toHaveAttribute("href", "tel:+6653123456");
    expect(within(card).getByRole("link", { name: "숙소 지도" }).getAttribute("href")).toContain("google.com/maps");
  });
});

describe("emergencyContacts helpers", () => {
  it("drops lines that are not lines", () => {
    expect(parseEmergencyContacts(null)).toBeNull();
    expect(
      parseEmergencyContacts([{ name: "a", phone: "1" }, { name: "", phone: "1" }, { name: "b" }, 3, { name: "c", address: "x" }]),
    ).toEqual([
      { name: "a", phone: "1", address: null },
      { name: "c", phone: null, address: "x" },
    ]);
  });

  it("builds tel and map addresses", () => {
    expect(telHref("(031) 534-5500")).toBe("tel:0315345500");
    expect(telHref(" +82-2-3210-0404")).toBe("tel:+82232100404");
    expect(mapHref("서울 중구", false)).toBe("https://map.naver.com/p/search/%EC%84%9C%EC%9A%B8%20%EC%A4%91%EA%B5%AC");
  });
});
