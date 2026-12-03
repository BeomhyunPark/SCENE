import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import "./BackLink.css";

/**
 * 뒤로·목록으로 가는 글자 링크 (#559).
 *
 * 무언가를 "하는" 버튼과 구별되게 왼쪽 화살표를 붙인 링크로 그리고, 화면 본문 맨 위에 둔다.
 * 링크라서 새 탭 열기·주소 미리 보기가 된다. 다음 단계로 이끄는 이동은 `ButtonLink`를 쓴다.
 */
export function BackLink({ className, children, ...rest }: { children: ReactNode } & Omit<LinkProps, "children">) {
  return (
    <Link {...rest} className={["scene-back-link scene-press scene-press--text", className].filter(Boolean).join(" ")}>
      <svg className="scene-back-link__icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
        <path
          d="M16.875 10H3.125M8.75 4.375L3.125 10L8.75 15.625"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{children}</span>
    </Link>
  );
}
