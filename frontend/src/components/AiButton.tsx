import { Button, type ButtonProps } from "./Button";
import { SparkleIcon } from "./Icon";
import "./AiButton.css";

/**
 * A Button that spends AI credits: a sparkle before the label and a flowing holographic border
 * (see AiButton.css). The icon is hidden from assistive technology; the label itself says "AI"
 * ("AI로 …"), so the accessible name is exactly the visible text.
 */
export function AiButton({ children, className, ...rest }: ButtonProps) {
  const classes = ["scene-ai-button", className];
  return (
    <Button {...rest} className={classes.filter(Boolean).join(" ")}>
      <SparkleIcon size={16} />
      {children}
    </Button>
  );
}
