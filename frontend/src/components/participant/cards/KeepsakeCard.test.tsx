import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../App";
import { localEvent } from "../../../mocks/fixtures/seed";
import { homeBody, participantCardHandlers } from "../../../mocks/participantHomeTestHandlers";
import { server } from "../../../mocks/server";
import { keepsakeImage } from "../keepsakeImage";
import { keepsakeFile, keepsakeSaving } from "../keepsakeSave";

// jsdom has no canvas: the drawing is looked at in the browser, the words it gets are checked here.
vi.mock("../keepsakeImage", () => ({ keepsakeImage: vi.fn() }));
const draw = vi.mocked(keepsakeImage);

const EVENT = localEvent.eventId;
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const FAMILY = [
  { participantId: FIRST, name: "김첫째" },
  { participantId: SECOND, name: "김둘째" },
];

function openHome(overrides: Parameters<typeof homeBody>[0]) {
  server.use(
    http.get("/api/v1/participant/home", () => HttpResponse.json(homeBody(overrides))),
    http.get("/api/v1/participant/group", async ({ request }) => {
      const second = new URL(request.url).searchParams.get("participantId") === SECOND;
      // Two cards ready in one tick import the drawing at once, and vi.mock then hands one of them the real module.
      if (second) await delay(50);
      return HttpResponse.json({
        status: "ASSIGNED",
        publishedAt: null,
        group: { name: second ? "2조" : "1조", leaders: [{ name: "이조장" }] },
        leader: false,
        members: null,
      });
    }),
    ...participantCardHandlers(),
    http.get("/api/v1/participant/me", () => HttpResponse.json({ participantId: FIRST, eventId: EVENT, spaceId: "space-1", name: "김첫째" })),
  );
  render(
    <MemoryRouter initialEntries={[`/participate/${EVENT}`]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  draw.mockReset();
  draw.mockResolvedValue(new Blob(["picture"], { type: "image/jpeg" }));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:keepsake"), revokeObjectURL: vi.fn() }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("간직할 추억 card (DEC-184)", () => {
  it("takes the QR's place once the event has ended, with the event and the group but no names", async () => {
    openHome({ event: { status: "ENDED" } });
    const card = await screen.findByRole("region", { name: "간직할 추억" });
    expect(await within(card).findByRole("img", { name: "2027 청년부 겨울수련회, 2027. 1. 22–24, 양평 수양관, 1조" })).toBeInTheDocument();
    expect(draw).toHaveBeenLastCalledWith({ name: "2027 청년부 겨울수련회", days: "2027. 1. 22–24", place: "양평 수양관", group: "1조" }, null);
    expect(screen.queryByRole("region", { name: "도착 QR" })).not.toBeInTheDocument();
  });

  it("keeps the QR while the event runs", async () => {
    openHome({ event: { status: "ACTIVE" } });
    expect(await screen.findByRole("region", { name: "도착 QR" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "간직할 추억" })).not.toBeInTheDocument();
  });

  it("downloads the picture under the event's name", async () => {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    openHome({ event: { status: "ENDED" } });
    const button = await screen.findByRole("button", { name: "이미지 저장" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(saved).toEqual(["2027 청년부 겨울수련회.jpg"]);
  });

  it("shows no card when the phone cannot draw", async () => {
    draw.mockRejectedValue(new Error("no canvas"));
    openHome({ event: { status: "ENDED" } });
    expect(await screen.findByText("행사가 끝났어요")).toBeInTheDocument();
    await waitFor(() => expect(draw).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("region", { name: "간직할 추억" })).not.toBeInTheDocument());
  });

  it("draws one per child with groups, one for the family without", async () => {
    openHome({ event: { status: "ENDED" }, family: FAMILY });
    await waitFor(() => expect(screen.getAllByRole("region", { name: "간직할 추억" })).toHaveLength(2));
    await waitFor(() => expect(draw.mock.calls.map(([text]) => text.group).sort()).toEqual(["1조", "2조"]));
  });

  it("draws one picture for a family when the event has no groups", async () => {
    openHome({ event: { status: "ENDED" }, family: FAMILY, features: { groups: false } });
    expect(await screen.findAllByRole("region", { name: "간직할 추억" })).toHaveLength(1);
    await waitFor(() => expect(draw).toHaveBeenCalledWith(expect.objectContaining({ group: null }), null));
  });
});

describe("keepsake saving", () => {
  const phone = (userAgent: string, share: boolean) =>
    ({ navigator: { userAgent, maxTouchPoints: 5, ...(share ? { share: () => Promise.resolve(), canShare: () => true } : {}) } }) as unknown as Window;
  const file = keepsakeFile(new Blob(["x"], { type: "image/jpeg" }), "봄 / 여름: 캠프");

  it("names the file without characters a phone refuses", () => {
    expect(file.name).toBe("봄   여름  캠프.jpg");
  });

  it("shares on an iPhone, downloads elsewhere, and leaves KakaoTalk when it cannot share", () => {
    expect(keepsakeSaving(file, phone("iPhone Safari", true))).toBe("share");
    expect(keepsakeSaving(file, phone("Android Chrome", true))).toBe("download");
    expect(keepsakeSaving(file, phone("Android KAKAOTALK 11", false))).toBe("outside");
    expect(keepsakeSaving(file, phone("iPhone KAKAOTALK 11", true))).toBe("share");
  });
});
