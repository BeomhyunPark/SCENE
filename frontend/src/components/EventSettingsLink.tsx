import { Link } from "react-router";
import { SettingsIcon } from "./Icon";
import "./EventSettingsLink.css";

/**
 * 행사 안 머리의 "행사 설정" 링크(행사 홈·참가 현황·신청서 설정이 같이 쓴다).
 * 모든 폭에서 테두리 없는 톱니만 두고 누르는 칸은 44px이다(사용자 실기기 피드백·결정 2026-12-08, DEC-107).
 * 이름은 aria-label "행사 설정"이고, 마우스를 올리면 title로 같은 말이 보인다.
 */
export function EventSettingsLink({ eventId }: { eventId: string | undefined }) {
  return (
    <Link className="event-settings-link" to={`/events/${eventId}/settings`} aria-label="행사 설정" title="행사 설정">
      <SettingsIcon />
    </Link>
  );
}
