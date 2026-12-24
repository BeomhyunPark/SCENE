import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { setFeature } from "../../api/eventFeatures";
import { login } from "../../api/session";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { createForm, setAccepting } from "../../mocks/formStore";
import { setLifecycle } from "../../mocks/operatorStore";
import { submitPublicApplication } from "../../mocks/participantStore";
import { addQuestion, putFaq, questionsOf } from "../../mocks/questionStore";
import { pageOf } from "../../mocks/notificationStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };

/** Applies people in order; the last one applied is the signed-in participant (mock session). */
function apply(names: string[]): string[] {
  const form = createForm(EVENT, OWNER, {});
  if ("code" in form) throw new Error(form.code);
  setLifecycle(EVENT, "ACTIVE", 1);
  setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  return names.map((name, index) => {
    const answers = form.fields.flatMap((field) => {
      if (field.systemKey === "NAME") return [{ fieldId: field.fieldId, text: name }];
      if (field.systemKey === "PHONE") return [{ fieldId: field.fieldId, text: `010-2222-33${String(index).padStart(2, "0")}` }];
      return [];
    });
    const issued = submitPublicApplication(EVENT, form.formId, { answers, birthDate: "20050315" });
    if ("code" in issued) throw new Error(issued.code);
    return issued.participantId;
  });
}

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("질문 (DEC-157)", () => {
  it("has no 질문 switch while the feature is off", async () => {
    apply(["김하늘"]);
    openApp(`/participate/${EVENT}/notices`);
    expect(await screen.findByRole("heading", { name: "공지" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "공지와 질문" })).not.toBeInTheDocument();
  });

  it("asks, shows only my questions, and reads 자주 묻는 질문", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "questions", true);
    const [other, me] = apply(["이바다", "김하늘"]);
    addQuestion(EVENT, other, "다른 사람 질문");
    putFaq(EVENT, null, "버스는 몇 시예요?", "8시에 출발해요.");
    openApp(`/participate/${EVENT}/notices`);
    const switcher = await screen.findByRole("group", { name: "공지와 질문" }, WAIT);
    fireEvent.click(within(switcher).getByRole("button", { name: "질문" }));

    expect(await screen.findByText("버스는 몇 시예요?", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("다른 사람 질문")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "질문하기" }));
    expect(screen.getByText("운영진에게만 보여요.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("질문"), { target: { value: " 수건 챙겨야 하나요? " } });
    fireEvent.click(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "보내기" })).not.toBeInTheDocument(), WAIT);
    expect(screen.getByText("수건 챙겨야 하나요?")).toBeInTheDocument();
    expect(screen.getByText("답 기다리는 중")).toBeInTheDocument();
    expect(questionsOf(EVENT, me).map((row) => row.body)).toEqual(["수건 챙겨야 하나요?"]);
    // The owner hears about it, without the text.
    const operatorRows = pageOf(EVENT, OWNER, null, 20).items;
    expect(operatorRows[0]).toMatchObject({ kind: "QUESTION_ASKED", body: null });
  });

  it("opens an answered question at its own address", async () => {
    await login({ userId: OWNER });
    await setFeature(EVENT, "questions", true);
    const [me] = apply(["김하늘"]);
    const row = addQuestion(EVENT, me, "둘째 날 먼저 가도 되나요?");
    row.answer = "네, 괜찮아요.";
    row.answeredAt = new Date().toISOString();
    openApp(`/participate/${EVENT}/notices/questions/${row.questionId}`);
    expect(await screen.findByText("네, 괜찮아요.", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByText("둘째 날 먼저 가도 되나요?")).toBeInTheDocument();
  });
});
