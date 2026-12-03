import { Link, type LinkProps } from "react-router";
import "./BackLink.css";

/**
 * 뒤로·목록으로 가는 링크 (#559). 화면 머리의 제목 왼쪽(`OperatorShell`의 `leading`)에 둔다.
 *
 * 뒤로 가기는 모든 화면에서 이 화살표 하나로 그린다. 어디로 가는지는 `label`로 읽어 주고,
 * 마우스를 올리면 보인다. 링크라서 새 탭 열기·주소 미리 보기가 된다.
 * 다음 단계로 이끄는 이동은 `ButtonLink`를 쓴다.
 */
export function BackLink({ label, className, ...rest }: { label: string } & Omit<LinkProps, "children">) {
  return (
    <Link
      {...rest}
      className={["scene-back-link scene-press scene-press--text", className].filter(Boolean).join(" ")}
      aria-label={label}
      title={label}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
        <path
          d="M16.875 10H3.125M8.75 4.375L3.125 10L8.75 15.625"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </Link>
  );
}
