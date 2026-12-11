import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { QuestionEditor } from "./QuestionEditor";
import { draftFromField } from "./questionDraft";

function field(
  answerType: FormField["answerType"],
  config: FormField["config"],
): FormField {
  return {
    fieldId: "f1",
    kind: "CUSTOM",
    systemKey: null,
    label: "질문",
    position: 4,
    answerType,
    required: false,
    description: null,
    config,
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: true,
  };
}

function editor(saved: FormField, locked: boolean, isNew = false) {
  render(
    <QuestionEditor
      initial={draftFromField(saved)}
      isNew={isNew}
      locked={locked}
      period={{ startDate: "2027-01-22", endDate: "2027-01-24" }}
      targets={[]}
      pending={false}
      serverError=""
      onSave={() => undefined}
      onCancel={() => undefined}
    />,
  );
}

/** #1018: settings that stored answers depend on stay as they were once applications arrive. */
describe("QuestionEditor answer-shape settings", () => {
  it("locks the time of a saved date question after applications", () => {
    editor(field("DATE", { includeTime: false, min: null, max: null }), true);
    expect(
      screen.getByRole("checkbox", { name: "시간도 받기" }),
    ).toBeDisabled();
  });

  it("keeps 기타 on once applications arrived", () => {
    const options = [
      {
        optionId: "opt_a",
        label: "A",
        group: null,
        hidden: false,
        showWhen: null,
      },
    ];
    editor(
      field("SINGLE_CHOICE", { options, allowOther: true, display: "LIST" }),
      true,
    );
    expect(
      screen.getByRole("checkbox", { name: "기타(직접 입력) 받기" }),
    ).toBeDisabled();
  });

  it("still lets 기타 be turned on after applications", () => {
    const options = [
      {
        optionId: "opt_a",
        label: "A",
        group: null,
        hidden: false,
        showWhen: null,
      },
    ];
    editor(
      field("SINGLE_CHOICE", { options, allowOther: false, display: "LIST" }),
      true,
    );
    expect(
      screen.getByRole("checkbox", { name: "기타(직접 입력) 받기" }),
    ).toBeEnabled();
  });

  it("leaves the time open before applications and on a new question", () => {
    editor(field("DATE", { includeTime: false, min: null, max: null }), false);
    expect(screen.getByRole("checkbox", { name: "시간도 받기" })).toBeEnabled();
  });
});

const lockCopyField: FormField = {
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
      initial={draftFromField(lockCopyField)}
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
