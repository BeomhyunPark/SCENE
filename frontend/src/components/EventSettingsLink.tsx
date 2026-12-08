import { ButtonLink } from "./ButtonLink";
import { SettingsIcon } from "./Icon";
import "./EventSettingsLink.css";

/**
 * 행사 안 머리의 "행사 설정" 링크(행사 홈·참가 현황·신청서 설정이 같이 쓴다).
 * 넓은 화면은 톱니 + 글자, 1024px 미만은 톱니만 두고 누르는 칸을 44px로 둔다(사용자 실기기 피드백 2026-12-08).
 * 이름은 두 폭 모두 aria-label "행사 설정"이고, 마우스를 올리면 title로 같은 말이 보인다.
 */
export function EventSettingsLink({ eventId }: { eventId: string | undefined }) {
  return (
    <ButtonLink
      variant="secondary"
      size={40}
      className="event-settings-link"
      to={`/events/${eventId}/settings`}
      aria-label="행사 설정"
      title="행사 설정"
    >
      <SettingsIcon />
      <span className="event-settings-link__text">행사 설정</span>
    </ButtonLink>
  );
}
