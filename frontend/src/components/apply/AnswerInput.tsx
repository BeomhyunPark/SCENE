import type { FieldOption, FormField } from "../../api/forms";
import type { ReactNode } from "react";
import type { RawAnswer } from "./answerModel";
import { formatPhoneInput, keepPhoneCharacters } from "./phoneText";
import { groupedByDay, isRangeField } from "./attendanceRange";
import { Select } from "../Select";
import { sentenceLines } from "../sentenceLines";

/**
 * One question on the public form. `options` are the options shown right now (hidden and
 * conditional ones already removed). Labels come from the operator's text.
 */
export function AnswerInput({
  field,
  options,
  value,
  error,
  onChange,
  extra,
  notice = null,
  markOptional = false,
  consentNote = null,
}: {
  /** Under a consent, what 제15조 2항 asks besides the purpose (#1395, consentNotes.ts). */
  consentNote?: string | null;
  /** Participant screens tag the questions that may stay empty (선택) instead of the required ones (필수). */
  markOptional?: boolean;
  field: FormField;
  options: FieldOption[];
  /** Why some choices are not offered right now (#324, #328). */
  notice?: string | null;
  value: RawAnswer | undefined;
  error: string | null;
  onChange: (next: RawAnswer) => void;
  /** Shown under the choices, above the error (the range summary under 출발). */
  extra?: ReactNode;
}) {
  const id = `field-${field.fieldId}`;
  // 숙박하지 않아요 says it all on participant screens; its "집에서 오가며…" line is left off (사용자 2026-12-15).
  const showHelp = Boolean(field.description) && !(markOptional && field.presetKey === "NO_LODGING");
  const describedBy = [showHelp ? `${id}-description` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  const answer = value ?? {};
  const config = field.config;
  const common = {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
    "aria-required": field.required || undefined,
  };
  const heading = (
    <>
      {field.label}
      {markOptional ? (
        field.required ? null : <span className="participant-gate__optional">선택</span>
      ) : field.required ? (
        <span className="participant-gate__required"> (필수)</span>
      ) : null}
    </>
  );
  const help = showHelp ? (
    <p id={`${id}-description`} className="participant-gate__help">
      {field.description}
    </p>
  ) : null;
  const errorLine = error ? (
    <p id={`${id}-error`} className="participant-gate__error">
      {sentenceLines(error)}
    </p>
  ) : null;

  if (field.answerType === "YES_NO" && config.style === "CONSENT") {
    return (
      <div className="participant-gate__field">
        <label className="participant-gate__choice">
          <input
            type="checkbox"
            checked={answer.bool === true}
            onChange={(change) => onChange({ bool: change.target.checked })}
            {...common}
          />
          <span>{heading}</span>
        </label>
        {help}
        {consentNote ? <p className="participant-gate__help participant-gate__consent-note">{consentNote}</p> : null}
        {errorLine}
      </div>
    );
  }

  const grouped = field.answerType === "SINGLE_CHOICE" || field.answerType === "MULTI_CHOICE" || field.answerType === "YES_NO";
  if (grouped) {
    return (
      <fieldset className="participant-gate__field participant-gate__group" {...common}>
        <legend className="participant-gate__label">{heading}</legend>
        {help}
        {isRangeField(field) ? (
          // Arrival and departure (DEC-074): one row of slot chips per day, so the order reads at a glance.
          <ChoiceList
            field={{ ...field, config: { ...config, display: "BUTTONS" } }}
            options={groupedByDay(options)}
            answer={answer}
            onChange={onChange}
            fullLabel={(option) => (option.group ? `${option.group} ${option.label}` : undefined)}
          />
        ) : (
          <ChoiceList field={field} options={options} answer={answer} onChange={onChange} />
        )}
        {notice ? (
          <p className="participant-gate__notice">{notice}</p>
        ) : null}
        {extra}
        {errorLine}
      </fieldset>
    );
  }

  return (
    <div className="participant-gate__field">
      <label className="participant-gate__label" htmlFor={id}>
        {heading}
      </label>
      {help}
      {field.answerType === "LONG_TEXT" ? (
        <textarea
          id={id}
          className="participant-gate__input participant-gate__textarea"
          value={answer.text ?? ""}
          maxLength={config.maxLength}
          placeholder={config.placeholder ?? undefined}
          onChange={(change) => onChange({ text: change.target.value })}
          {...common}
        />
      ) : null}
      {field.answerType === "SHORT_TEXT" ? (
        <input
          id={id}
          className="participant-gate__input"
          type={config.format === "PHONE" ? "tel" : "text"}
          inputMode={config.format === "PHONE" ? "tel" : config.format === "DIGITS" ? "numeric" : undefined}
          autoComplete={field.systemKey === "PHONE" ? "tel" : field.systemKey === "NAME" ? "name" : "off"}
          value={answer.text ?? ""}
          placeholder={config.placeholder ?? undefined}
          onChange={(change) => {
            const { value, selectionStart } = change.target;
            if (config.format !== "PHONE") return onChange({ text: value });
            // Re-hyphenating in the middle would throw the cursor to the end; that waits for blur.
            const atEnd = selectionStart === null || selectionStart === value.length;
            onChange({ text: atEnd ? formatPhoneInput(value) : keepPhoneCharacters(value) });
          }}
          onBlur={config.format === "PHONE" && answer.text ? () => onChange({ text: formatPhoneInput(answer.text ?? "") }) : undefined}
          {...common}
        />
      ) : null}
      {field.answerType === "DROPDOWN" ? (
        <Select
          id={id}
          className="participant-gate__input"
          value={answer.optionId ?? ""}
          options={[
            { value: "", label: "골라 주세요" },
            ...options.map((option) => ({
              value: option.optionId,
              label: option.group ? `${option.group} · ${option.label}` : option.label,
            })),
          ]}
          onChange={(value) => onChange({ optionId: value || undefined })}
          {...common}
        />
      ) : null}
      {field.answerType === "DATE" ? (
        <input
          id={id}
          className="participant-gate__input"
          type={config.includeTime ? "datetime-local" : "date"}
          min={config.min == null ? undefined : String(config.min)}
          max={config.max == null ? undefined : String(config.max)}
          value={answer.date ?? ""}
          onChange={(change) => onChange({ date: change.target.value })}
          {...common}
        />
      ) : null}
      {field.answerType === "DATE_RANGE" ? (
        <div className="participant-gate__dates">
          {(["start", "end"] as const).map((key) => (
            <label key={key} className="participant-gate__sublabel">
              {key === "start" ? "시작" : "끝"}
              <input
                id={key === "start" ? id : undefined}
                className="participant-gate__input"
                type={config.includeTime ? "datetime-local" : "date"}
                min={config.min == null ? undefined : String(config.min)}
                max={config.max == null ? undefined : String(config.max)}
                value={answer[key] ?? ""}
                onChange={(change) => onChange({ ...answer, [key]: change.target.value })}
                {...common}
              />
            </label>
          ))}
        </div>
      ) : null}
      {field.answerType === "NUMBER" ? (
        <div className="participant-gate__unit-row">
          <input
            id={id}
            className="participant-gate__input participant-gate__number"
            type="text"
            inputMode="numeric"
            value={answer.number ?? ""}
            onChange={(change) => onChange({ number: change.target.value })}
            {...common}
          />
          {config.unit ? <span className="participant-gate__body">{config.unit}</span> : null}
        </div>
      ) : null}
      {errorLine}
    </div>
  );
}

/** Radios or checkboxes, with options grouped under their `group` (for example a date). */
function ChoiceList({
  field,
  options,
  answer,
  onChange,
  fullLabel,
}: {
  field: FormField;
  options: FieldOption[];
  answer: RawAnswer;
  onChange: (next: RawAnswer) => void;
  /** An accessible name when the visible label leans on its group heading. */
  fullLabel?: (option: FieldOption) => string | undefined;
}) {
  const name = `field-${field.fieldId}`;
  const multi = field.answerType === "MULTI_CHOICE";
  // A 1–5 scale stands in one row whatever the form's display says.
  const scale = !multi && !field.config.allowOther && options.length >= 3 && options.length <= 7 && options.every((option) => !option.group && option.label.length <= 2);
  const buttons = scale || field.config.display === "BUTTONS" || field.answerType === "YES_NO";
  // Two or three short answers side by side read as one switch (성별, 참석 방식, 예·아니요).
  const segmented =
    buttons &&
    !multi &&
    !field.config.allowOther &&
    (scale ||
      field.answerType === "YES_NO" ||
      (options.length >= 2 && options.length <= 3 && options.every((option) => !option.group && option.label.length <= 8)));
  const className = buttons
    ? `participant-gate__choices participant-gate__choices--buttons${segmented ? " participant-gate__choices--segmented" : ""}`
    : "participant-gate__choices";

  if (field.answerType === "YES_NO") {
    return (
      <div className={className}>
        {[true, false].map((choice) => (
          <label key={String(choice)} className="participant-gate__choice">
            <input type="radio" name={name} checked={answer.bool === choice} onChange={() => onChange({ bool: choice })} />
            <span>{choice ? (field.config.yesLabel ?? "예") : (field.config.noLabel ?? "아니요")}</span>
          </label>
        ))}
      </div>
    );
  }

  const groups: { group: string | null; options: FieldOption[] }[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.group === option.group) last.options.push(option);
    else groups.push({ group: option.group, options: [option] });
  }
  const chosen = new Set(answer.optionIds ?? []);

  return (
    <>
      {groups.map((block, index) => (
        <div key={`${block.group ?? ""}-${index}`} className="participant-gate__choice-group">
          {block.group ? <p className="participant-gate__sublabel">{block.group}</p> : null}
          <div className={className}>
            {block.options.map((option) => (
              <label key={option.optionId} className="participant-gate__choice">
                {multi ? (
                  <input
                    type="checkbox"
                    checked={chosen.has(option.optionId)}
                    onChange={(change) => {
                      const next = new Set(chosen);
                      if (change.target.checked) next.add(option.optionId);
                      else next.delete(option.optionId);
                      onChange({ ...answer, optionIds: [...next] });
                    }}
                  />
                ) : (
                  <input
                    type="radio"
                    name={name}
                    checked={!answer.otherOn && answer.optionId === option.optionId}
                    aria-label={fullLabel?.(option)}
                    onChange={() => onChange({ optionId: option.optionId })}
                  />
                )}
                <OptionLabel label={option.label} />
              </label>
            ))}
          </div>
        </div>
      ))}
      {field.config.allowOther ? (
        <div className="participant-gate__other">
          <label className="participant-gate__choice">
            <input
              type={multi ? "checkbox" : "radio"}
              name={multi ? undefined : name}
              checked={answer.otherOn === true}
              onChange={(change) =>
                onChange(multi ? { ...answer, otherOn: change.target.checked } : { otherOn: true, other: answer.other })
              }
            />
            <span>기타</span>
          </label>
          {answer.otherOn ? (
            <input
              className="participant-gate__input"
              aria-label={`${field.label} 기타 내용`}
              value={answer.other ?? ""}
              onChange={(change) => onChange({ ...answer, other: change.target.value })}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** `카풀 (다른 사람 차를 타요)`: the words in brackets on a quieter second line. */
function OptionLabel({ label }: { label: string }) {
  const match = label.match(/^(.+?)\s*\((.+)\)$/);
  if (!match) return <span>{label}</span>;
  return (
    <span className="participant-gate__option">
      {match[1]}{" "}
      <span className="participant-gate__option-sub">
        <span className="apply-visually-hidden">(</span>
        {match[2]}
        <span className="apply-visually-hidden">)</span>
      </span>
    </span>
  );
}
