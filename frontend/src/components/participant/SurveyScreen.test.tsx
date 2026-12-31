import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { localEvent } from "../../mocks/fixtures/seed";
import { participantCardHandlers } from "../../mocks/participantHomeTestHandlers";
import { server } from "../../mocks/server";
import { inboxHref } from "./inboxRoutes";

const EVENT = localEvent.eventId;
const OVERALL = "11111111-1111-4111-8111-111111111111";
const AGAIN = "22222222-2222-4222-8222-222222222222";

const QUESTIONS = [
  {
    fieldId: OVERALL,
    kind: "CUSTOM",
    systemKey: null,
    label: "전체 만족도",
    position: 0,
    answerType: "SINGLE_CHOICE",
    required: true,
    description: null,
    config: {
      options: [1, 2, 3, 4, 5].map((n) => ({ optionId: `opt_score${n}`, label: String(n), group: null, hidden: false, showWhen: null })),
      allowOther: false,
      display: "BUTTONS",
    },
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
  },
  {
    fieldId: AGAIN,
    kind: "CUSTOM",
    systemKey: null,
    label: "다음에도 참여하고 싶으신가요?",
    position: 1,
    answerType: "YES_NO",
    required: true,
    description: null,
    config: { style: "YES_NO", yesLabel: null, noLabel: null },
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
  },
];

function shell(survey: () => Response, onPut?: (body: unknown) => Response) {
  return [
    http.get("/api/v1/participant/me", () => HttpResponse.json({ participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김" })),
    ...participantCardHandlers(),
    http.get("/api/v1/participant/survey", survey),
    http.put("/api/v1/participant/survey/response", async ({ request }) => (onPut ? onPut(await request.json()) : HttpResponse.json({}))),
  ];
}

function openApp(path = `/participate/${EVENT}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("설문 card and screen (DEC-116)", () => {
  it("asks on the home card, answers with the form inputs and then offers 수정하기", async () => {
    let response: unknown = null;
    let sent: unknown = null;
    server.use(
      ...shell(
        () => HttpResponse.json({ open: true, questions: QUESTIONS, response }),
        (body) => {
          sent = body;
          response = { answers: (body as { answers: unknown[] }).answers, submittedAt: "2027-01-24T10:00:00Z", updatedAt: "2027-01-24T10:00:00Z" };
          return HttpResponse.json({ open: true, questions: QUESTIONS, response });
        },
      ),
    );
    openApp();
    const card = await screen.findByRole("region", { name: "설문" });
    fireEvent.click(within(card).getByRole("link", { name: "답하기" }));
    expect(await screen.findByRole("heading", { name: "설문", level: 1 })).toBeInTheDocument();

    // A required question left empty is caught before sending.
    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));
    expect(sent).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    fireEvent.click(screen.getByRole("radio", { name: "예" }));
    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));
    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toEqual({
      answers: [
        { fieldId: OVERALL, value: { optionId: "opt_score5" } },
        { fieldId: AGAIN, value: { value: true } },
      ],
    });
    const after = await screen.findByRole("region", { name: "설문" });
    expect(await within(after).findByRole("link", { name: "수정하기" })).toBeInTheDocument();
  });

  it("has no card when there is no open survey", async () => {
    server.use(...shell(() => HttpResponse.json({ code: "RESOURCE_NOT_FOUND" }, { status: 404, headers: { "Content-Type": "application/problem+json" } })));
    openApp();
    expect(await screen.findByRole("region", { name: "행사" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "설문" })).not.toBeInTheDocument();
  });

  it("shows a closed survey read-only", async () => {
    server.use(...shell(() => HttpResponse.json({ open: false, questions: QUESTIONS, response: null })));
    openApp(`/participate/${EVENT}/survey`);
    expect(await screen.findByRole("heading", { name: "설문", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "제출하기" })).not.toBeInTheDocument();
  });

  it("opens the survey from the inbox", () => {
    const item = {
      notificationId: "n1",
      seq: 1,
      kind: "SURVEY_OPENED",
      target: { type: "SURVEY", id: EVENT },
      title: "설문이 열렸어요",
      body: null,
      important: false,
      count: 1,
      createdAt: "2027-01-24T10:00:00Z",
      readAt: null,
    };
    expect(inboxHref(EVENT, item, null)).toBe(`/participate/${EVENT}/survey`);
  });
});
