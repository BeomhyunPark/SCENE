import type { SpaceProfileValues } from "../api/spaces";
import { useState } from "react";
import { normalizeKoreanPhone } from "../api/koreanPhone";
import { PHONE_ERROR, SPACE_PROFILE_FIELDS as FIELDS } from "./spaceProfile";
import { sentenceLines } from "./sentenceLines";


/**
 * The four organization values with the same labels on registration and on organization settings
 * (DEC-097), so the two screens never word them differently. `classPrefix` picks each screen's look.
 */
export function SpaceProfileFields({
  idPrefix,
  classPrefix = "public-register",
  values,
  onChange,
  disabled = false,
  checkPhone = false,
  phoneRejected = false,
}: {
  idPrefix: string;
  classPrefix?: string;
  values: SpaceProfileValues;
  onChange: (values: SpaceProfileValues) => void;
  disabled?: boolean;
  /** Show the phone line now, e.g. after a submit, without waiting for the field to lose focus. */
  checkPhone?: boolean;
  /** The server refused the number. */
  phoneRejected?: boolean;
}) {
  const [phoneLeft, setPhoneLeft] = useState(false);
  const phoneWrong =
    phoneRejected ||
    ((phoneLeft || checkPhone) && values.contactPhone.trim() !== "" && normalizeKoreanPhone(values.contactPhone) === null);
  const field = (index: number) => {
    const item = FIELDS[index];
    const id = `${idPrefix}-${item.key}`;
    const phone = item.key === "contactPhone";
    const wrong = phone && phoneWrong;
    return (
      <div className={`${classPrefix}__field`}>
        <label className={`${classPrefix}__label`} htmlFor={id}>
          {item.label}
        </label>
        <span className={wrong ? `${classPrefix}__control ${classPrefix}__control--error` : `${classPrefix}__control`}>
          <input
            id={id}
            type={item.type}
            name={item.key}
            autoComplete={item.autoComplete}
            placeholder={item.placeholder}
            maxLength={item.maxLength}
            value={values[item.key]}
            disabled={disabled}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? `${id}-error` : undefined}
            onBlur={phone ? () => setPhoneLeft(true) : undefined}
            onChange={(event) => onChange({ ...values, [item.key]: event.target.value })}
          />
        </span>
        {wrong ? (
          <p id={`${id}-error`} className={`${classPrefix}__error`}>
            {sentenceLines(PHONE_ERROR)}
          </p>
        ) : null}
      </div>
    );
  };
  return (
    <>
      {field(0)}
      <div className={`${classPrefix}__pair`}>
        {field(1)}
        {field(2)}
      </div>
      {field(3)}
    </>
  );
}
