import { useState } from "react";
import type { Condition, FormField, ShowWhen } from "../../api/forms";
import { conditionClauses } from "../../api/forms";
import { conditionSummary } from "./questionDraft";
import { Button } from "../Button";
import { Select } from "../Select";
import { sentenceLines } from "../sentenceLines";

/** Most conditions on one question or option, as the server allows in one `allOf`. */
export const CONDITIONS_MAX = 5;

/**
 * "Show this when …", one row per condition, all of them must hold (#1341). A choice row can
 * hide instead: "교사일 때 숨기기". Targets are earlier choice or yes/no questions (DEC-068). The
 * server checks the same rule; this only offers what it would accept.
 */
export function ConditionPicker({
  id,
  label,
  value,
  targets,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: ShowWhen | null;
  targets: FormField[];
  disabled?: boolean;
  onChange: (next: ShowWhen | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  if (value && "anyOf" in value) {
    // The server makes `anyOf` on generated options only (#324). The editor cannot build one, so it
    // shows the condition in words and keeps it as it is.
    return (
      <fieldset className="question-editor__condition" disabled>
        <legend>{label}</legend>
        <p className="question-editor__hint">{sentenceLines(`${conditionSummary(value, targets)} 보여요. 이 조건은 여기서 바꿀 수 없어요.`)}</p>
      </fieldset>
    );
  }
  const rules = value ? conditionClauses(value) : [];

  function emit(next: Condition[]) {
    onChange(next.length === 0 ? null : next.length === 1 ? next[0] : { allOf: next });
  }

  function replace(index: number, rule: Condition | null) {
    if (index >= rules.length) {
      setAdding(false);
      return emit(rule ? [...rules, rule] : rules);
    }
    emit(rule ? rules.map((item, at) => (at === index ? rule : item)) : rules.filter((_, at) => at !== index));
  }

  function firstRule(fieldId: string): Condition | null {
    const next = targets.find((field) => field.fieldId === fieldId);
    if (!next) return null;
    if (next.answerType === "YES_NO") return { fieldId, equals: true };
    return { fieldId, optionIds: [] };
  }

  // A row with no question yet: the first row when there is no condition, or the one being added.
  const rows: (Condition | null)[] = rules.length === 0 ? [null] : adding ? [...rules, null] : rules;
  const removable = rows.length > 1;
  const canAdd = !adding && rules.length > 0 && rules.length < CONDITIONS_MAX && targets.some((field) => !rules.some((rule) => rule.fieldId === field.fieldId));

  return (
    <fieldset className="question-editor__condition" disabled={disabled}>
      <legend>{label}</legend>
      {rows.map((rule, index) => {
        const rowId = `${id}-${index}`;
        const target = rule ? targets.find((field) => field.fieldId === rule.fieldId) : undefined;
        const free = targets.filter((field) => field.fieldId === rule?.fieldId || !rules.some((other) => other.fieldId === field.fieldId));
        return (
          <div key={index} className="question-editor__condition-row">
            <label htmlFor={`${rowId}-target`} className="question-editor__sub">
              {index === 0 ? "조건 질문" : "그리고"}
            </label>
            <div className="question-editor__condition-line">
              <Select
                id={`${rowId}-target`}
                value={rule?.fieldId ?? ""}
                disabled={disabled}
                placeholder="질문 고르기"
                options={[
                  ...(removable ? [] : [{ value: "", label: "항상 보이기" }]),
                  ...free.map((field) => ({ value: field.fieldId, label: field.label })),
                ]}
                onChange={(fieldId) => replace(index, fieldId ? firstRule(fieldId) : null)}
              />
              {removable ? (
                <Button type="button" variant="tertiary" size={32} aria-label={`조건 ${index + 1} 빼기`} onClick={() => replace(index, null)}>
                  빼기
                </Button>
              ) : null}
            </div>
            {rule && target && "equals" in rule ? (
              <div className="question-editor__inline" role="radiogroup" aria-label="조건 답">
                {[true, false].map((answer) => (
                  <label key={String(answer)}>
                    <input
                      type="radio"
                      name={`${rowId}-equals`}
                      checked={rule.equals === answer}
                      onChange={() => replace(index, { fieldId: rule.fieldId, equals: answer })}
                    />
                    {answer ? "예" : "아니요"}일 때
                  </label>
                ))}
              </div>
            ) : null}
            {rule && target && "optionIds" in rule ? (
              <div className="question-editor__inline" role="group" aria-label="조건 보기">
                {(target.config.options ?? []).map((option) => (
                  <label key={option.optionId}>
                    <input
                      type="checkbox"
                      checked={rule.optionIds.includes(option.optionId)}
                      onChange={(change) =>
                        replace(index, {
                          ...rule,
                          optionIds: change.target.checked
                            ? [...rule.optionIds, option.optionId]
                            : rule.optionIds.filter((item) => item !== option.optionId),
                        })
                      }
                    />
                    {option.label}
                  </label>
                ))}
                <span className="question-editor__condition-mode">
                  일 때
                  <Select
                    id={`${rowId}-mode`}
                    aria-label="보이기 또는 숨기기"
                    value={rule.not ? "hide" : "show"}
                    disabled={disabled}
                    options={[
                      { value: "show", label: "보이기" },
                      { value: "hide", label: "숨기기" },
                    ]}
                    onChange={(mode) => {
                      const plain = { fieldId: rule.fieldId, optionIds: rule.optionIds };
                      replace(index, mode === "hide" ? { ...plain, not: true } : plain);
                    }}
                  />
                </span>
              </div>
            ) : null}
          </div>
        );
      })}
      {canAdd ? (
        <div>
          <Button type="button" variant="secondary" size={32} onClick={() => setAdding(true)}>
            조건 더하기
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
