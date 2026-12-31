import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { mark, operatorScope } from "../mocks/headcountStore";
import { seedBus } from "../mocks/fixtures/headcountBus";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { enterAs } from "../mocks/participantStore";
import { server } from "../mocks/server";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const list = "/api/v1/participant/headcounts/rides/:rideId";

let bus: ReturnType<typeof seedBus>;
let dialled: string[];

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const openAs = (participantId: string, path = "") => {
  enterAs(participantId);
  return open(`/participate/${EVENT}${path}`);
};

const boxes = () => screen.getAllByRole("checkbox");
const total = () => document.querySelector(".headcount__count")?.textContent;
const missing = () => screen.getByRole("button", { name: /^안 온 사람/ });

/** Someone else counting the same bus. */
function markElsewhere(participantId: string) {
  const scope = operatorScope(EVENT, OWNER, bus.busId, true);
  if ("status" in scope) throw new Error(scope.code);
  mark(scope, participantId, true);
}

beforeEach(() => {
  bus = seedBus();
  dialled = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    dialled.push(this.href);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("인원 확인 (DEC-176)", () => {
  it("opens from 내 차량 for the 담당, counts at once and shows the number on the way back", async () => {
    openAs(bus.leadId);
    fireEvent.click(await screen.findByRole("link", { name: "1호차 인원 확인, 40명 중 0명" }, WAIT));
    expect(await screen.findByRole("heading", { name: "1호차 인원 확인" }, WAIT)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((item) => item.textContent)).toEqual(["1조 0/10", "2조 0/10", "3조 0/10", "4조 0/10"]);
    expect(boxes()).toHaveLength(40);
    fireEvent.click(boxes()[0]);
    fireEvent.click(boxes()[1]);
    fireEvent.click(boxes()[2]);
    expect(total()).toBe("3/40명");
    fireEvent.click(boxes()[2]);
    expect(total()).toBe("2/40명");
    await waitFor(() => expect(screen.getByRole("heading", { name: "1조 2/10" })).toBeInTheDocument(), WAIT);
    fireEvent.click(screen.getByRole("link", { name: "홈으로" }));
    expect(await screen.findByRole("link", { name: "1호차 인원 확인, 40명 중 2명" }, WAIT)).toBeInTheDocument();
  });

  it("has no way in once the event has ended", async () => {
    setLifecycle(EVENT, "ENDED", 3);
    openAs(bus.leadId);
    const card = await screen.findByRole("region", { name: "내 차량" }, WAIT);
    expect(await within(card).findByText("1호차")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /인원 확인/ })).not.toBeInTheDocument();
  });

  it("has the last tap in the number when the list is closed before it was saved", async () => {
    openAs(bus.leadId, `/rides/${bus.busId}/headcount`);
    await waitFor(() => expect(boxes()).toHaveLength(40), WAIT);
    server.use(
      http.put(`${list}/members/:participantId`, async ({ params }) => {
        await delay(300);
        markElsewhere(String(params.participantId));
        return HttpResponse.json({});
      }),
    );
    fireEvent.click(boxes()[0]);
    fireEvent.click(screen.getByRole("link", { name: "홈으로" }));
    expect(await screen.findByRole("link", { name: "1호차 인원 확인, 40명 중 1명" }, WAIT)).toBeInTheDocument();
  });

  it("shows a 조장 only their own 조 in the vehicle, and nothing to other riders", async () => {
    const view = openAs(bus.leaderId, `/rides/${bus.busId}/headcount`);
    expect(await screen.findByRole("heading", { name: "1조 0/10" }, WAIT)).toBeInTheDocument();
    expect(boxes()).toHaveLength(10);
    view.unmount();
    const other = openAs(bus.memberId);
    expect(await screen.findByText("교회 앞 주차장", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /인원 확인/ })).not.toBeInTheDocument();
    other.unmount();
    openAs(bus.memberId, `/rides/${bus.busId}/headcount`);
    expect(await screen.findByText("이 차량의 인원 확인을 맡고 있지 않아요.", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("lists who is not here, keeps a tapped row in place and dials one person", async () => {
    bus.ids.slice(0, 38).forEach(markElsewhere);
    openAs(bus.leadId, `/rides/${bus.busId}/headcount`);
    await waitFor(() => expect(total()).toBe("38/40명"), WAIT);
    fireEvent.click(missing());
    expect(boxes()).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /전화$/ })[0]);
    await waitFor(() => expect(dialled).toHaveLength(1), WAIT);
    expect(dialled[0]).toMatch(/^tel:0\d+$/);
    expect(screen.getAllByRole("link", { name: /전화 0/ })).toHaveLength(1);
    fireEvent.click(boxes()[0]);
    expect(boxes()).toHaveLength(2);
    expect(boxes()[0]).toBeChecked();
    expect(missing()).toHaveTextContent("안 온 사람 1");
    expect(screen.getAllByRole("button", { name: /전화$/ })).toHaveLength(1);
  });

  it("puts a tap back and says so when it was not saved", async () => {
    openAs(bus.leadId, `/rides/${bus.busId}/headcount`);
    await waitFor(() => expect(boxes()).toHaveLength(40), WAIT);
    server.use(http.put(`${list}/members/:participantId`, () => HttpResponse.error()));
    fireEvent.click(boxes()[0]);
    expect(total()).toBe("1/40명");
    expect(await screen.findByRole("alert", undefined, WAIT)).toHaveTextContent("저장하지 못했어요. 다시 눌러 주세요.");
    expect(total()).toBe("0/40명");
  });

  it("다시 세기 asks first and clears the marks", async () => {
    bus.ids.slice(0, 3).forEach(markElsewhere);
    openAs(bus.leadId, `/rides/${bus.busId}/headcount`);
    await waitFor(() => expect(total()).toBe("3/40명"), WAIT);
    fireEvent.click(screen.getByRole("button", { name: "다시 세기" }));
    const dialog = screen.getByRole("dialog", { name: "처음부터 다시 셀까요?" });
    expect(total()).toBe("3/40명");
    fireEvent.click(within(dialog).getByRole("button", { name: "다시 세기" }));
    await waitFor(() => expect(total()).toBe("0/40명"), WAIT);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 세기" })).toBeDisabled();
  });

  it("counts the 조 from 내 조, apart from the vehicle", async () => {
    markElsewhere(bus.ids[1]);
    openAs(bus.leaderId, "/group");
    fireEvent.click(await screen.findByRole("link", { name: "1조 인원 확인, 10명 중 0명" }, WAIT));
    expect(await screen.findByRole("heading", { name: "1조 인원 확인" }, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(boxes()).toHaveLength(10), WAIT);
    fireEvent.click(boxes()[0]);
    expect(total()).toBe("1/10명");
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
  });

  it("lets an operator choose the 담당 on the vehicle card and open the list", async () => {
    await login({ userId: OWNER });
    markElsewhere(bus.ids[0]);
    open(`/events/${EVENT}/rides`);
    const card = await screen.findByRole("article", { name: "1호차" }, WAIT);
    const lead = within(card).getByRole("combobox", { name: "1호차 담당" });
    const before = lead.textContent;
    fireEvent.click(lead);
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(41);
    expect(options[0]).toHaveTextContent("담당 없음");
    fireEvent.click(options[1]);
    await waitFor(() => expect(within(card).getByRole("combobox", { name: "1호차 담당" })).not.toHaveTextContent(before!), WAIT);
    fireEvent.click(await within(card).findByRole("link", { name: "1호차 인원 확인, 40명 중 1명" }, WAIT));
    expect(await screen.findByRole("heading", { name: "1호차", level: 2 }, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(boxes()).toHaveLength(40), WAIT);
    fireEvent.click(boxes()[1]);
    expect(total()).toBe("2/40명");
    expect(screen.getByRole("link", { name: "차량으로" })).toHaveAttribute("href", `/events/${EVENT}/rides`);
  });
});
