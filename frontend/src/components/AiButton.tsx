import { Button, type ButtonProps } from "./Button";
import { SparkleIcon } from "./Icon";
import "./AiButton.css";

export type AiButtonProps = ButtonProps & {
  /**
   * Holographic flowing border on a white body (the sheet's "AI에게 부탁하기" opener only). The label
   * already says "AI", so the hidden "AI" is left out of the accessible name.
   */
  holoBorder?: boolean;
};

/**
 * A Button that spends AI credits: a sparkle before the label. The icon is hidden from assistive
 * technology; the accessible name starts with a visually hidden "AI". The visible text is unchanged.
 */
export function AiButton({ children, className, holoBorder = false, ...rest }: AiButtonProps) {
  const classes = ["scene-ai-button", holoBorder ? "scene-ai-button--holo" : "", className];
  return (
    <Button {...rest} className={classes.filter(Boolean).join(" ")}>
      <SparkleIcon size={16} />
      {holoBorder ? null : (
        <>
          <span className="scene-ai-button__sr">AI</span>{" "}
        </>
      )}
      {children}
    </Button>
  );
}
