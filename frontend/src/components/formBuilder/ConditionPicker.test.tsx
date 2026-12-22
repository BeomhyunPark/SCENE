import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { conditionHolds, type FormField } from "../../api/forms";
import { ConditionPicker } from "./ConditionPicker";
import { conditionSummary } from "./questionDraft";

const attendance: FormField = {
  fieldId: "att",
  kind: "CUSTOM",
  systemKey: null,
  label: "참석 방식",
  position: 3,
  answerType: "SINGLE_CHOICE",
  required: true,
  description: null,
  config: { options: [{ optionId: "opt_full", label: "전체 참석", group: null, hidden: false, showWhen: null }] },
  showWhen: null,
  hidden: false,
  presetKey: "ATTENDANCE",
  presetActive: true,
};

describe("ConditionPicker with anyOf (#328)", () => {
  it("shows the server's anyOf in words and offers no control", () => {
    render(
      <ConditionPicker
        id="c"
        label="보기 1 표시 조건"
        value={{ anyOf: [{ fieldId: "att", optionIds: ["opt_full"] }, { fieldId: "gone", optionIds: ["x"] }] }}
        targets={[attendance]}
        onChange={() => undefined}
      />,
    );
    expect(
      screen.getByText("'참석 방식'이 전체 참석일 때 또는 지운 질문의 답이 맞을 때 보여요. 이 조건은 여기서 바꿀 수 없어요."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

describe("ConditionPicker hide and more conditions (#1341)", () => {
  const role: FormField = {
    ...attendance,
    fieldId: "role",
    label: "구분",
    presetKey: "ROLE",
    config: {
      options: [
        { optionId: "opt_child", label: "참가자", group: null, hidden: false, showWhen: null },
        { optionId: "opt_teacher", label: "교사", group: null, hidden: false, showWhen: null },
      ],
    },
  };

  it("turns a choice condition into hiding", () => {
    const onChange = vi.fn();
    render(
      <ConditionPicker
        id="c"
        label="이 질문을 보여 줄 조건"
        value={{ fieldId: "role", optionIds: ["opt_teacher"] }}
        targets={[role, attendance]}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "보이기 또는 숨기기" }));
    fireEvent.click(screen.getByRole("option", { name: "숨기기" }));
    expect(onChange).toHaveBeenLastCalledWith({ fieldId: "role", optionIds: ["opt_teacher"], not: true });
  });

  it("adds a second condition as allOf and drops it back to one", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ConditionPicker id="c" label="조건" value={{ fieldId: "role", optionIds: ["opt_child"] }} targets={[role, attendance]} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "조건 더하기" }));
    fireEvent.click(screen.getByRole("combobox", { name: "그리고" }));
    fireEvent.click(screen.getByRole("option", { name: "참석 방식" }));
    const both = { allOf: [{ fieldId: "role", optionIds: ["opt_child"] }, { fieldId: "att", optionIds: [] }] };
    expect(onChange).toHaveBeenLastCalledWith(both);

    rerender(<ConditionPicker id="c" label="조건" value={both} targets={[role, attendance]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "조건 2 빼기" }));
    expect(onChange).toHaveBeenLastCalledWith({ fieldId: "role", optionIds: ["opt_child"] });
  });
});

describe("conditionHolds and conditionSummary (#1341)", () => {
  const answers: Record<string, Record<string, unknown>> = { role: { optionId: "opt_teacher" }, stay: { value: true } };
  const answerOf = (id: string) => answers[id];

  it("hides on the picked option and shows when unanswered", () => {
    expect(conditionHolds({ fieldId: "role", optionIds: ["opt_teacher"], not: true }, answerOf)).toBe(false);
    expect(conditionHolds({ fieldId: "role", optionIds: ["opt_teacher"], not: true }, () => undefined)).toBe(true);
  });

  it("needs every allOf clause", () => {
    const when = { allOf: [{ fieldId: "role", optionIds: ["opt_teacher"] }, { fieldId: "stay", equals: false }] };
    expect(conditionHolds(when, answerOf)).toBe(false);
    expect(conditionHolds({ allOf: [when.allOf[0], { fieldId: "stay", equals: true }] }, answerOf)).toBe(true);
  });

  it("reads in one sentence", () => {
    const role: FormField = {
      ...attendance,
      fieldId: "role",
      label: "구분",
      config: { options: [{ optionId: "opt_teacher", label: "교사", group: null, hidden: false, showWhen: null }] },
    };
    const stay: FormField = { ...attendance, fieldId: "stay", label: "숙박", answerType: "YES_NO", config: {} };
    expect(conditionSummary({ fieldId: "role", optionIds: ["opt_teacher"], not: true }, [role])).toBe("'구분'이 교사가 아닐 때");
    expect(
      conditionSummary({ allOf: [{ fieldId: "role", optionIds: ["opt_teacher"], not: true }, { fieldId: "stay", equals: true }] }, [role, stay]),
    ).toBe("'구분'이 교사가 아니고 '숙박'에 예일 때");
  });
});
