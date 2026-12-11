import { StarIcon } from "./Icon";
import { IconButton } from "./IconButton";
import "./TaskStar.css";

/**
 * 업무 중요 표시(별표, #1138)를 켜고 끄는 버튼. 만들기 창·목록·상세가 모두 이 버튼 하나를 쓴다.
 * 이름은 늘 "중요 표시"이고 켜짐은 aria-pressed로 전한다. 목록처럼 여러 개가 한 화면에 있으면
 * `taskTitle`을 붙여 어느 업무의 별인지 알 수 있게 한다.
 */
export function TaskStarButton({
  starred,
  onToggle,
  taskTitle,
  disabled = false,
  size = 32,
  className,
}: {
  starred: boolean;
  onToggle: (next: boolean) => void;
  taskTitle?: string;
  disabled?: boolean;
  size?: 32 | 40;
  className?: string;
}) {
  return (
    <IconButton
      className={["task-star", starred ? "task-star--on" : "", className].filter(Boolean).join(" ")}
      variant="tertiary"
      size={size}
      label={taskTitle ? `${taskTitle} 중요 표시` : "중요 표시"}
      aria-pressed={starred}
      icon={<StarIcon filled={starred} />}
      disabled={disabled}
      onClick={() => onToggle(!starred)}
    />
  );
}

/** 바꿀 수 없는 사람에게 보이는 별(별표를 단 업무만). 달력 막대 앞의 작은 별도 이것이다. */
export function TaskStarMark({ size = 16, className }: { size?: 16 | 20; className?: string }) {
  return (
    <span className={["task-star-mark", className].filter(Boolean).join(" ")} role="img" aria-label="중요">
      <StarIcon size={size} filled />
    </span>
  );
}
