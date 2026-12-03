import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./IconButton.css";

export type IconButtonVariant = "secondary" | "tertiary";
export type IconButtonSize = 40 | 32;

type IconButtonProps = {
  /** 화면 읽기 프로그램과 테스트가 부르는 이름. 아이콘만 있는 버튼은 이것이 유일한 이름이다. */
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label">;

/**
 * 넘기기·순서 바꾸기처럼 방향이 곧 뜻인 동작의 정사각형 버튼. 보이는 글자 없이 아이콘만 두고 이름은
 * `label`(aria-label)로 준다. 32px 버튼도 손가락으로 누르는 화면에서는 누르는 영역을 44px로 넓힌다.
 */
export function IconButton({ label, icon, variant = "secondary", size = 32, className, type = "button", ...rest }: IconButtonProps) {
  const classes = ["scene-icon-button", `scene-icon-button--${variant}`, `scene-icon-button--size-${size}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} type={type} className={classes} aria-label={label} title={label}>
      {icon}
    </button>
  );
}

/** 위·아래처럼 짝을 이루는 아이콘 버튼을 붙여 한 덩어리로 보이게 한다. */
export function IconButtonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="scene-icon-button-group" role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** 앞에 아이콘이 붙는 글자 버튼("조 추가"처럼 무엇을 만드는지 글자로 말해야 하는 동작). */
export function LeadingIconButton({
  icon,
  children,
  variant = "secondary",
  size = 32,
  className,
  type = "button",
  ...rest
}: { icon: ReactNode; children: ReactNode; variant?: IconButtonVariant; size?: IconButtonSize } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
>) {
  const classes = [
    "scene-icon-button",
    "scene-icon-button--with-text",
    `scene-icon-button--${variant}`,
    `scene-icon-button--size-${size}`,
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} type={type} className={classes}>
      {icon}
      <span className="scene-icon-button__text">{children}</span>
    </button>
  );
}
