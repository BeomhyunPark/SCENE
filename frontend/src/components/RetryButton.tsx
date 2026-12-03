import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import "./RetryButton.css";

type RetryButtonProps = {
  /** Kept as written at each call site ("다시 시도", "새로 고침"). */
  children: ReactNode;
  /** A returned promise (such as `reloadQuery`) keeps the button busy until it settles. */
  onClick: () => unknown;
  /** Busy from outside, such as a query that is already fetching. */
  loading?: boolean;
  /** 40 by default; 32 only where the old button was 32 inside a line of text. */
  size?: 40 | 32;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onClick" | "type">;

/**
 * 불러오기 실패 뒤 "다시 시도"·"새로 고침" (#567).
 *
 * 화면의 본래 동작(primary·secondary 버튼)과 섞이지 않게 테두리·바탕 없는 글자형으로 두고, 새로 고침 아이콘으로
 * 복구 동작임을 보인다. 누르는 동안과 `loading`일 때는 아이콘이 돌고 다시 눌리지 않는다. 터치 영역은 기존 버튼과
 * 같은 높이(40, 줄 안에서는 32)를 유지한다.
 */
export function RetryButton({ children, onClick, loading = false, size = 40, disabled, className, ...rest }: RetryButtonProps) {
  const [pending, setPending] = useState(false);
  const busy = loading || pending;
  const classes = ["scene-retry", `scene-retry--size-${size}`, "scene-press", "scene-press--quiet", className]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...rest}
      type="button"
      className={classes}
      disabled={disabled}
      aria-busy={busy || undefined}
      onClick={() => {
        if (busy) return;
        const result = onClick();
        if (result instanceof Promise) {
          setPending(true);
          const done = () => setPending(false);
          result.then(done, done);
        }
      }}
    >
      <svg className="scene-retry__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M13.25 8A5.25 5.25 0 1 1 11.7 4.29"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M12.25 1.75v3h-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="scene-retry__label">{children}</span>
    </button>
  );
}
