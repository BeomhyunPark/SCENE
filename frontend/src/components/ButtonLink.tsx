import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import type { ButtonSize, ButtonVariant } from "./Button";
import "./Button.css";
import "./ButtonLink.css";

/**
 * 버튼 모양이지만 실제로는 다른 화면으로 가는 링크(`<a>`) (#559).
 *
 * 완료·빈 화면의 다음 단계("행사 열기", "첫 행사 만들기")나 머리의 "행사 설정"처럼, 누르면 화면만 옮기는 주 동작에 쓴다.
 * `Button`과 같은 `scene-button` 모양을 쓰고, 링크라서 새 탭 열기·주소 미리 보기가 된다.
 * 뒤로·목록으로 가는 것은 `BackLink`를 쓴다.
 */
export function ButtonLink({
  variant = "primary",
  size = 40,
  disabled = false,
  className,
  children,
  ...rest
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** 링크는 비활성이 없어서, 주소를 빼고 aria-disabled로 그린다. */
  disabled?: boolean;
  children: ReactNode;
} & Omit<LinkProps, "children">) {
  const classes = ["scene-button", "scene-button-link", `scene-button--${variant}`, `scene-button--size-${size}`, className]
    .filter(Boolean)
    .join(" ");
  const label = <span className="scene-button__label">{children}</span>;
  if (disabled) {
    return (
      <a className={classes} role="link" aria-disabled="true">
        {label}
      </a>
    );
  }
  return (
    <Link {...rest} className={classes}>
      {label}
    </Link>
  );
}
