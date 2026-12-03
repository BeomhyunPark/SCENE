import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./Switch.css";

type SwitchProps = {
  /** The setting as it is saved now. The switch does not move until the save comes back. */
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Saving: the thumb spins and clicks are ignored, the switch keeps its place. */
  pending?: boolean;
  /** Optional visible text beside the track; the accessible name must still contain it. */
  label?: ReactNode;
  size?: "m" | "s";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "children" | "role" | "type">;

/**
 * An on/off setting that shows where it stands (`role="switch"`, `aria-checked`), instead of a
 * button naming the opposite action. Name it with `aria-labelledby` (the setting's heading) or
 * `aria-label`.
 */
export function Switch({ checked, onChange, pending = false, label, size = "m", disabled = false, className, ...rest }: SwitchProps) {
  const classes = ["scene-switch", `scene-switch--${size}`, checked ? "scene-switch--on" : "", pending ? "scene-switch--pending" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={pending ? true : undefined}
      className={classes}
      disabled={disabled}
      onClick={() => {
        if (!pending) onChange(!checked);
      }}
    >
      {label ? <span className="scene-switch__label">{label}</span> : null}
      <span className="scene-switch__track" aria-hidden="true">
        <span className="scene-switch__thumb">
          {pending ? (
            <svg className="scene-switch__spinner" viewBox="0 0 16 16" fill="none">
              <path d="M8 2.4A5.6 5.6 0 1 1 3.84 4.24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ) : null}
        </span>
      </span>
    </button>
  );
}
