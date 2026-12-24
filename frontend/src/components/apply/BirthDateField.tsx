import { birthDateInput } from "./signInRules";
import { sentenceLines } from "../sentenceLines";

/**
 * The one birth-date box of the exception path (DEC-121 §5): eight digits, a number keypad, no
 * second box. Used on the apply form without Kakao, the sign-in without Kakao, and the operator's
 * "생년월일로 들어오게 하기". The value is sent once and never shown back.
 */
export function BirthDateField({
  id,
  value,
  error,
  onChange,
  label = "생년월일",
  placeholder = "예: 20050315",
  required = true,
}: {
  id: string;
  value: string;
  error: string | null;
  onChange: (next: string) => void;
  label?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div className="participant-gate__field">
      <label className="participant-gate__label" htmlFor={id}>
        {label}
        {required ? " (필수)" : ""}
      </label>
      <input
        id={id}
        className="participant-gate__input"
        inputMode="numeric"
        autoComplete="bday"
        placeholder={placeholder}
        maxLength={10}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(birthDateInput(event.target.value))}
      />
      {error ? (
        <p id={`${id}-error`} className="participant-gate__error">
          {sentenceLines(error)}
        </p>
      ) : null}
    </div>
  );
}
