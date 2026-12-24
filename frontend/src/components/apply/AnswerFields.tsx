import type { ReactNode } from "react";
import type { FormField } from "../../api/forms";
import { AnswerInput } from "./AnswerInput";
import { RangePicker } from "./RangePicker";
import type { useAnswerDraft } from "./useAnswerDraft";

/** Shown questions in order on participant screens, 도착·출발 drawn as one picker and 선택 on optional ones. */
export function AnswerFields({
  fields,
  draft,
  render,
  consentNotes,
}: {
  /** Field id → what its consent adds (#1395). */
  consentNotes?: ReadonlyMap<string, string>;
  fields: FormField[];
  draft: ReturnType<typeof useAnswerDraft>;
  /** Draws one ordinary question; the default is `AnswerInput` with the draft's props. */
  render?: (field: FormField) => ReactNode;
}) {
  return (
    <>
      {fields.map((field) => {
        if (draft.covered(field)) return null;
        const range = draft.rangeFor(field);
        if (range) return <RangePicker key={field.fieldId} {...range} />;
        return render ? render(field) : (
          <AnswerInput
            key={field.fieldId}
            {...draft.inputProps(field)}
            markOptional
            consentNote={consentNotes?.get(field.fieldId) ?? null}
          />
        );
      })}
    </>
  );
}
