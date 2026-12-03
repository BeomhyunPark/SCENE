import "./SegmentedControl.css";

export type SegmentedOption<T extends string> = { value: T; label: string };

/**
 * 둘·셋 중 하나를 고르는 보기 전환. 붙어 있는 한 덩어리로 그려 지금 고른 칸이 바로 보이게 하고,
 * 각 칸은 aria-pressed로 선택 상태를 알린다.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={["scene-segmented", className].filter(Boolean).join(" ")} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="scene-segmented__item"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
