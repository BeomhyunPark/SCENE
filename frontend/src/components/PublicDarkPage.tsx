import { Outlet } from "react-router";
import "./PublicDarkPage.css";

/** 계정 만들기·이메일 확인·비밀번호 찾기: the landing's dark tokens for the screens around the login (#1279). */
export function PublicDarkPage() {
  return (
    <div className="public-dark-page" data-theme="dark">
      <Outlet />
    </div>
  );
}
