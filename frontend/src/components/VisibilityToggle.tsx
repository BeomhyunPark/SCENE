import type { ButtonHTMLAttributes } from "react";
import "./VisibilityToggle.css";

type VisibilityToggleProps = {
  /** True while the thing is hidden from participants. */
  hidden: boolean;
  onChange: (hidden: boolean) => void;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "children" | "type">;

/**
 * A small 숨기기 toggle for one row (`aria-pressed`): an open eye while shown, a crossed eye and
 * a pressed look while hidden. The visible word stays "숨기기" so the name does not flip meaning.
 */
export function VisibilityToggle({ hidden, onChange, className, ...rest }: VisibilityToggleProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-pressed={hidden}
      className={["scene-visibility", hidden ? "scene-visibility--hidden" : "", className].filter(Boolean).join(" ")}
      onClick={() => onChange(!hidden)}
    >
      <svg className="scene-visibility__icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M10 4.37C3.75 4.37 1.25 10 1.25 10S3.75 15.62 10 15.62 18.75 10 18.75 10 16.25 4.37 10 4.37Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="10" cy="10" r="3.12" stroke="currentColor" strokeWidth="1.5" />
        {hidden ? <path d="M3.75 16.25 16.25 3.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
      </svg>
      <span>숨기기</span>
    </button>
  );
}
