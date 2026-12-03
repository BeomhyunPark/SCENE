import type { ReactNode } from "react";
import "./ChoiceChips.css";

export type ChoiceChipOption<T extends string> = { value: T; label: ReactNode };

/**
 * 여러 선택지 중 하나를 고르는 칩 묶음. 선택지가 많아 줄이 넘어가도 되는 곳에 쓴다.
 * 각 칩은 aria-pressed로 선택 상태를 알린다.
 */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  className,
  ...group
}: {
  options: ChoiceChipOption<T>[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <div className={["scene-chips", className].filter(Boolean).join(" ")} role="group" {...group}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="scene-chips__chip scene-press scene-press--chip"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
