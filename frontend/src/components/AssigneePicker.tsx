import "./ChoiceChips.css";

export type AssigneeOption = { userId: string; displayName: string };

/**
 * 담당자 여러 명 고르기 (#834): 행사 운영자마다 칩 하나. 누르면 켜지고 다시 누르면 꺼진다.
 * 아무도 고르지 않으면 담당 없음이다. 업무 만들기 서랍과 업무 상세가 같이 쓴다.
 */
export function AssigneePicker({
  options,
  value,
  onChange,
  disabled,
  ...group
}: {
  options: readonly AssigneeOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  if (options.length === 0) return null;
  return (
    <div className="scene-chips" role="group" {...group}>
      {options.map((option) => {
        const picked = value.includes(option.userId);
        return (
          <button
            key={option.userId}
            type="button"
            className="scene-chips__chip scene-press scene-press--chip"
            aria-pressed={picked}
            disabled={disabled}
            onClick={() =>
              onChange(picked ? value.filter((id) => id !== option.userId) : [...value, option.userId])
            }
          >
            {option.displayName}
          </button>
        );
      })}
    </div>
  );
}
