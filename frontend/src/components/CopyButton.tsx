import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import "./CopyButton.css";

/** What a custom copy did when it did not simply copy (e.g. the QR saved as a file). */
export type CopyOutcome = { label: string; message: string };

type CopyButtonProps = {
  /** Visible label, and the accessible name unless `aria-label` is given. */
  label: string;
  /** Text to copy, or a custom copy (an image) that throws on failure. */
  copy: string | (() => Promise<CopyOutcome | void>);
  /**
   * `quiet`: small text button beside an address or link. `primary`: the one thing to do on the
   * screen (공유 문구 복사), same look as a primary 48 button.
   */
  emphasis?: "quiet" | "primary";
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
};

type State = { kind: "idle" } | { kind: "copied"; label: string; message: string } | { kind: "failed" };

const COPIED: CopyOutcome = { label: "복사됨", message: "복사했어요." };
const FAILED = { label: "복사 실패", message: "복사하지 못했어요. 브라우저가 클립보드를 막았을 수 있어요." };
const HOLD_MS = 2000;

/**
 * One copy button for addresses, links and share text. The result shows on the button itself
 * (복사됨 / 복사 실패) for two seconds and is read out through a polite live region, so screens do
 * not add their own "복사했어요" line. The button keeps its width while the label changes.
 */
export function CopyButton({ label, copy, emphasis = "quiet", "aria-label": ariaLabel, disabled, className }: CopyButtonProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function settle(next: State) {
    window.clearTimeout(timer.current);
    setState(next);
    timer.current = window.setTimeout(() => setState({ kind: "idle" }), HOLD_MS);
  }

  async function run() {
    try {
      const outcome = typeof copy === "string" ? await navigator.clipboard.writeText(copy) : await copy();
      settle({ kind: "copied", ...(outcome ?? COPIED) });
    } catch {
      settle({ kind: "failed" });
    }
  }

  const shown = state.kind === "copied" ? state.label : state.kind === "failed" ? FAILED.label : label;
  const announced = state.kind === "copied" ? state.message : state.kind === "failed" ? FAILED.message : "";
  const icon = state.kind === "copied" ? <CheckIcon /> : state.kind === "failed" ? <AlertIcon /> : <CopyIcon />;
  const labels = [label, COPIED.label, FAILED.label, ...(state.kind === "copied" ? [state.label] : [])];

  return (
    <span className={["scene-copy", className].filter(Boolean).join(" ")}>
      <Button
        type="button"
        variant={emphasis === "primary" ? "primary" : "tertiary"}
        size={emphasis === "primary" ? 48 : 32}
        className={`scene-copy__button scene-copy__button--${emphasis} scene-copy__button--${state.kind}`}
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        onClick={() => void run()}
      >
        {/*
          Every label, with its icon, sits in one grid cell so the button is as wide as the longest
          and does not jump. The shown one is centred, so a shorter result (복사됨) does not leave a
          gap on one side.
        */}
        <span className="scene-copy__labels" aria-hidden="true">
          {[...new Set(labels)].map((text) => (
            <span key={text} className={text === shown ? "scene-copy__label" : "scene-copy__label scene-copy__spacer"}>
              {text === shown ? icon : <CopyIcon />}
              {text}
            </span>
          ))}
        </span>
      </Button>
      <span className="scene-copy__live" aria-live="polite">
        {announced}
      </span>
    </span>
  );
}

function CopyIcon() {
  return (
    <svg className="scene-copy__icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="7" y="7" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M13 4.5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="scene-copy__icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 10.5 8 14.5 16 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg className="scene-copy__icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 6.5v4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="10" cy="13.75" r="1" fill="currentColor" />
    </svg>
  );
}
