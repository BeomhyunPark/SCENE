import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { QuestionEditor } from "./QuestionEditor";
import { draftFromField } from "./questionDraft";

const field: FormField = {
  fieldId: "q1",
  kind: "CUSTOM",
  systemKey: null,
  label: "만족도",
  position: 1,
  answerType: "SINGLE_CHOICE",
  required: false,
  description: null,
  config: { options: [{ optionId: "o1", label: "좋음", group: null, hidden: false, showWhen: null }] },
  showWhen: null,
  hidden: false,
  presetKey: null,
  presetActive: true,
};

function renderEditor(incoming?: "응답") {
  render(
    <QuestionEditor
      initial={draftFromField(field)}
      isNew={false}
      locked
      incoming={incoming}
      period={{ startDate: "2026-12-10", endDate: "2026-12-12" }}
      targets={[]}
      pending={false}
      serverError=""
      onSave={() => undefined}
      onCancel={() => undefined}
    />,
  );
}

describe("QuestionEditor lock copy", () => {
  it("says 신청 on the registration form", () => {
    renderEditor();
    expect(screen.getByText("신청이 들어와서 유형은 바꿀 수 없어요.")).toBeInTheDocument();
  });

  it("says 응답 on the survey", () => {
    renderEditor("응답");
    expect(screen.getByText("응답이 들어와서 유형은 바꿀 수 없어요.")).toBeInTheDocument();
    expect(screen.getByText("응답이 들어와서 지울 수 없어요. 숨기기를 써 주세요.")).toBeInTheDocument();
    expect(screen.queryByText(/신청이 들어와서/)).not.toBeInTheDocument();
  });
});
