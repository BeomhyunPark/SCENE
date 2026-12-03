import type { SpaceProfileValues } from "../api/spaces";
import { SPACE_PROFILE_FIELDS as FIELDS } from "./spaceProfile";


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
}: {
  idPrefix: string;
  classPrefix?: string;
  values: SpaceProfileValues;
  onChange: (values: SpaceProfileValues) => void;
  disabled?: boolean;
}) {
  const field = (index: number) => {
    const item = FIELDS[index];
    const id = `${idPrefix}-${item.key}`;
    return (
      <div className={`${classPrefix}__field`}>
        <label className={`${classPrefix}__label`} htmlFor={id}>
          {item.label}
        </label>
        <span className={`${classPrefix}__control`}>
          <input
            id={id}
            type={item.type}
            name={item.key}
            autoComplete={item.autoComplete}
            placeholder={item.placeholder}
            maxLength={item.maxLength}
            value={values[item.key]}
            disabled={disabled}
            onChange={(event) => onChange({ ...values, [item.key]: event.target.value })}
          />
        </span>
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
