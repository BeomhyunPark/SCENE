import { Button, type ButtonProps } from "./Button";
import { SparkleIcon } from "./Icon";
import "./AiButton.css";

/**
 * A Button that spends AI credits: a sparkle before the label. The icon is hidden from assistive
 * technology; the accessible name starts with a visually hidden "AI". The visible text is unchanged.
 */
export function AiButton({ children, className, ...rest }: ButtonProps) {
  return (
    <Button {...rest} className={["scene-ai-button", className].filter(Boolean).join(" ")}>
      <SparkleIcon size={16} />
      <span className="scene-ai-button__sr">AI</span>
      {" "}
      {children}
    </Button>
  );
}
