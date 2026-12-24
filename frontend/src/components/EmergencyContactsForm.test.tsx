import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { createEvent } from "../api/events";
import { login } from "../api/session";
import { emergencyContactsOf } from "../mocks/emergencyContactStore";
import { localSpace, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";

async function event(timeZone?: string): Promise<string> {
  await login({ userId: localUsers[0].userId });
  const created = await createEvent(localSpace.spaceId, {
    name: "겨울 수련회",
    startDate: "2027-01-22",
    endDate: "2027-01-24",
    ...(timeZone ? { timeZone } : {}),
  });
  return created.eventId;
}

function openSettings(eventId: string) {
  return render(
    <MemoryRouter initialEntries={[`/events/${eventId}/settings`]}>
      <App />
    </MemoryRouter>,
  );
}

async function section() {
  return within(await screen.findByRole("form", { name: "비상 연락" }, { timeout: 4000 }));
}

describe("event settings: 비상 연락 (DEC-160)", () => {
  it("adds lines from the starter buttons, hyphenates a Korean phone and saves them in order", async () => {
    const eventId = await event();
    openSettings(eventId);
    const form = await section();
    expect(form.queryByRole("button", { name: "+ 영사콜센터" })).not.toBeInTheDocument();
    expect(form.getByRole("button", { name: "비상 연락 저장" })).toBeDisabled();

    fireEvent.click(form.getByRole("button", { name: "+ 담당자" }));
    const name = form.getByLabelText("1번째 이름");
    expect(name).toHaveValue("담당자 ");
    fireEvent.change(name, { target: { value: "담당자 김은혜 전도사" } });
    const phone = form.getByLabelText("1번째 전화");
    fireEvent.change(phone, { target: { value: "01023456789" } });
    fireEvent.blur(phone);
    expect(phone).toHaveValue("010-2345-6789");

    fireEvent.click(form.getByRole("button", { name: "+ 가까운 병원" }));
    fireEvent.change(form.getByLabelText("2번째 이름"), { target: { value: "가까운 병원 포천의료원" } });
    fireEvent.change(form.getByLabelText("2번째 주소"), { target: { value: "경기 포천시 포천로 1648" } });

    fireEvent.click(form.getByRole("button", { name: "비상 연락 저장" }));
    await waitFor(() =>
      expect(emergencyContactsOf(eventId)).toEqual([
        { name: "담당자 김은혜 전도사", phone: "010-2345-6789", address: null },
        { name: "가까운 병원 포천의료원", phone: null, address: "경기 포천시 포천로 1648" },
      ]),
    );
    // The saved lines come back from the server: the editor starts again from them.
    const saved = await section();
    await waitFor(() => expect(saved.getByRole("button", { name: "비상 연락 저장" })).toBeDisabled());
    expect(saved.getByLabelText("2번째 주소")).toHaveValue("경기 포천시 포천로 1648");

    fireEvent.click(saved.getByRole("button", { name: "1번째 줄 빼기" }));
    fireEvent.click(saved.getByRole("button", { name: "비상 연락 저장" }));
    await waitFor(() => expect(emergencyContactsOf(eventId)).toHaveLength(1));
  });

  it("asks for a phone or an address before saving a line with only a name", async () => {
    const eventId = await event();
    openSettings(eventId);
    const form = await section();
    fireEvent.click(form.getByRole("button", { name: "+ 숙소" }));
    fireEvent.click(form.getByRole("button", { name: "비상 연락 저장" }));
    expect(await form.findByText("이름과 전화 또는 주소를 넣어 주세요.")).toBeInTheDocument();
    expect(emergencyContactsOf(eventId)).toEqual([]);
  });

  it("offers 영사콜센터 abroad, filled with the number, once", async () => {
    const eventId = await event("Asia/Bangkok");
    openSettings(eventId);
    const form = await section();
    fireEvent.click(form.getByRole("button", { name: "+ 영사콜센터" }));
    expect(form.getByLabelText("1번째 이름")).toHaveValue("영사콜센터 (24시간)");
    expect(form.getByLabelText("1번째 전화")).toHaveValue("+82-2-3210-0404");
    expect(form.queryByRole("button", { name: "+ 영사콜센터" })).not.toBeInTheDocument();
  });

  it("is gone from an archived event with no line", async () => {
    const eventId = await event();
    setLifecycle(eventId, "ARCHIVED", 9);
    openSettings(eventId);
    await screen.findByText("행사 정보", {}, { timeout: 4000 });
    expect(screen.queryByRole("form", { name: "비상 연락" })).not.toBeInTheDocument();
  });
});
