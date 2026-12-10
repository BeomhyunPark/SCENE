import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { checkInCodeFor, seededParticipants, withdrawParticipant } from "../mocks/checkInStore";
import { publishDeskRooms } from "../mocks/deskRooms";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { publish, readBoard, seedAssignment } from "../mocks/groupStore";
import { createForm, setAccepting } from "../mocks/formStore";
import { setLifecycle } from "../mocks/operatorStore";
import { submitPublicApplication } from "../mocks/participantStore";
import { revokePermissions } from "../mocks/taskStore";
import { TAGS_PER_SHEET } from "./EventNameTags";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

function id(name: string): string {
  return seededParticipants().find((item) => item.name === name)!.participantId;
}

/** 1조: 이수아(94, 조장)·최예린. 2조: 김하늘(조장)·김하람·박서준. The rest are in no group. 김하늘 sleeps in 청년관 301. */
function seedPublished() {
  const one = { groupId: "00000000-0000-4000-8000-00000000a001", name: "1조" };
  const two = { groupId: "00000000-0000-4000-8000-00000000a002", name: "2조" };
  const suas = seededParticipants().filter((item) => item.name === "이수아");
  seedAssignment(EVENT, suas[0].participantId, { ...one, leader: true });
  seedAssignment(EVENT, id("최예린"), { ...one, leader: false });
  seedAssignment(EVENT, id("김하늘"), { ...two, leader: true });
  seedAssignment(EVENT, id("김하람"), { ...two, leader: false });
  seedAssignment(EVENT, id("박서준"), { ...two, leader: false });
  const board = readBoard(EVENT, OWNER) as { boardVersion: number };
  publish(EVENT, OWNER, { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
  publishDeskRooms(EVENT, {
    [id("김하늘")]: { roomId: "00000000-0000-4000-8000-00000000b001", name: "청년관 301", locationNote: null },
  });
}

function open() {
  return render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/participants/name-tags`]}>
      <App />
    </MemoryRouter>,
  );
}

function tagNames(): string[] {
  return screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent ?? "");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("명찰 인쇄 screen", () => {
  it("lists tags by group in published order then by name, each with 또래, 조, 방 and the participant's own QR", async () => {
    seedPublished();
    await login({ userId: OWNER });
    open();

    await screen.findByRole("article", { name: "김하늘 명찰" }, WAIT);
    const names = tagNames();
    // 1조 first (published order), then 2조 by name, then people in no group.
    expect(names.slice(0, 5)).toEqual(["이수아", "최예린", "김하늘", "김하람", "박서준"]);
    expect(names.length).toBeGreaterThan(5);

    const sky = within(screen.getByRole("article", { name: "김하늘 명찰" }));
    expect(sky.getByText("2조")).toBeInTheDocument();
    expect(sky.getByText("청년관 301")).toBeInTheDocument();
    expect(sky.getByRole("img", { name: "김하늘 도착 QR" })).toBeInTheDocument();
    // Someone without a room has no 방 line; labels are the table's words.
    const ye = within(screen.getByRole("article", { name: "최예린 명찰" }));
    expect(ye.queryByText("방")).not.toBeInTheDocument();
    expect(ye.getByText("1조")).toBeInTheDocument();
    // Nobody in no group carries a 조 line.
    const noGroup = within(screen.getByRole("article", { name: "정민호 명찰" }));
    expect(noGroup.queryByText("조")).not.toBeInTheDocument();
    expect(checkInCodeFor(EVENT, id("김하늘"))).toMatch(/^SCENE-CI1\./);
  });

  it("puts six tags on a sheet and prints only on the button", async () => {
    seedPublished();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await login({ userId: OWNER });
    open();

    await screen.findByRole("article", { name: "김하늘 명찰" }, WAIT);
    const sheet = screen.getByRole("region", { name: "1쪽" });
    expect(within(sheet).getAllByRole("article")).toHaveLength(TAGS_PER_SHEET);
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "인쇄" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("shows only one group when 조 하나만 is chosen, with the count", async () => {
    seedPublished();
    await login({ userId: OWNER });
    open();

    await screen.findByRole("article", { name: "김하늘 명찰" }, WAIT);
    const select = screen.getByRole("combobox", { name: "조" });
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "전체 조",
      "1조 2명",
      "2조 3명",
    ]);
    fireEvent.change(select, { target: { value: "00000000-0000-4000-8000-00000000a002" } });
    await waitFor(() => expect(tagNames()).toEqual(["김하늘", "김하람", "박서준"]));
    expect(screen.getByText("3장")).toBeInTheDocument();
  });

  it("leaves out withdrawn applications", async () => {
    seedPublished();
    withdrawParticipant(EVENT, id("박서준"));
    await login({ userId: OWNER });
    open();

    await screen.findByRole("article", { name: "김하늘 명찰" }, WAIT);
    expect(screen.queryByRole("article", { name: "박서준 명찰" })).not.toBeInTheDocument();
  });

  it("says so, with no retry, when the operator may not read participants", async () => {
    seedPublished();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_READ"]);
    await login({ userId: OWNER });
    open();

    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("명찰을 인쇄할 권한이 없어요");
    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});

describe("참가 현황의 명찰 인쇄 버튼", () => {
  function openTable() {
    return render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/participants`]}>
        <App />
      </MemoryRouter>,
    );
  }

  function oneApplicant() {
    const form = createForm(EVENT, OWNER, {});
    if ("code" in form) throw new Error(form.code);
    setLifecycle(EVENT, "ACTIVE", 1);
    const opened = setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
    if ("code" in opened) throw new Error(opened.code);
    const answers = form.fields
      .filter((field) => ["이름", "전화"].includes(field.label))
      .map((field) => ({ fieldId: field.fieldId, text: field.label === "이름" ? "김하나" : "010-1111-2222" }));
    const submitted = submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    if ("code" in submitted) throw new Error(submitted.code);
  }

  it("sits in the tool group and opens the print screen", async () => {
    oneApplicant();
    await login({ userId: OWNER });
    openTable();
    const group = await screen.findByRole("group", { name: "명단 도구" }, WAIT);
    const link = within(group).getByRole("link", { name: "명찰 인쇄" });
    expect(link).toHaveAttribute("href", `/events/${EVENT}/participants/name-tags`);
  });

  it("is not there without PARTICIPANT_READ", async () => {
    oneApplicant();
    revokePermissions(EVENT, OWNER, ["PARTICIPANT_READ"]);
    await login({ userId: OWNER });
    openTable();
    const group = await screen.findByRole("group", { name: "명단 도구" }, WAIT);
    expect(within(group).queryByRole("link", { name: "명찰 인쇄" })).not.toBeInTheDocument();
  });
});
